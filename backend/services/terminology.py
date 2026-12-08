"""Dynamic terminology management, caching, prompt formatting, and normalization (BL-ADMIN-012).

Applies strictly to AI-generated answers (composer prompt, deterministic
post-processing, and V2 compliance validation). Admin curated answers and corpus
ingestion remain independent.
"""

from __future__ import annotations

import re
import time
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime

from models import SystemConfig, TerminologyRule
from storage.base import Storage

SEED_MARKER_KEY = "terminology_seeded"
CACHE_TTL_SECONDS = 60.0

DEFAULT_SEED_SPECS: tuple[tuple[str, str, str], ...] = (
    (
        "Tuhan",
        "Allah",
        'Gunakan "Allah" untuk merujuk kepada Sang Pencipta.',
    ),
    (
        "Yesus",
        "Isa Al-Masih",
        'Gunakan "Isa Al-Masih" secara konsisten di seluruh jawaban.',
    ),
    (
        "Jesus",
        "Isa Al-Masih",
        'Gunakan bentuk bahasa Indonesia "Isa Al-Masih".',
    ),
    (
        "sorga",
        "surga",
        'Gunakan ejaan baku "surga".',
    ),
    (
        "kasih karunia",
        "rahmat",
        'Gunakan kata "rahmat" agar lebih akrab bagi pembaca Muslim.',
    ),
)

# Module-level TTL cache keyed by id(storage) so distinct Storage instances in
# tests never leak cached state across test cases.
_cache: dict[int, tuple[float, list[TerminologyRule]]] = {}


@dataclass(frozen=True)
class ReplacementMatch:
    avoid_term: str
    preferred_term: str
    count: int


@dataclass
class NormalizationResult:
    text: str
    replacements: list[ReplacementMatch] = field(default_factory=list)


def normalize_term_input(value: str) -> str:
    """Trim and collapse internal whitespace for terminology fields."""
    return " ".join((value or "").strip().split())


def default_terminology_rules(now: datetime | None = None) -> list[TerminologyRule]:
    """Build the 5 default seeded terminology rules."""
    ts = now or datetime.now(UTC)
    return [
        TerminologyRule(
            id=f"term_{uuid.uuid4().hex[:12]}",
            avoid_term=avoid,
            preferred_term=preferred,
            note=note,
            is_active=True,
            created_at=ts,
            updated_at=ts,
            updated_by="system",
        )
        for avoid, preferred, note in DEFAULT_SEED_SPECS
    ]


def invalidate_terminology_cache() -> None:
    """Immediately drop cached rules after any admin mutation."""
    _cache.clear()


async def ensure_default_terminology_seeded(storage: Storage) -> None:
    """Seed the 5 default terminology rules exactly once per storage backend.

    Guarded by ``system_config[terminology_seeded] = "true"`` so that if an
    admin intentionally deletes all rules later, defaults are never recreated.
    """
    marker = await storage.get_system_config(SEED_MARKER_KEY)
    if marker is not None and marker.value == "true":
        return

    now = datetime.now(UTC)
    existing = await storage.list_terminology_rules()
    if not existing:
        for rule in default_terminology_rules(now=now):
            await storage.save_terminology_rule(rule)

    await storage.set_system_config(
        SystemConfig(
            key=SEED_MARKER_KEY,
            value="true",
            updated_by="system",
            updated_at=now,
        )
    )
    invalidate_terminology_cache()


async def list_all_terminology_rules(storage: Storage) -> list[TerminologyRule]:
    """Ensure one-time seeding and return all rules (active and inactive)."""
    await ensure_default_terminology_seeded(storage)
    return await storage.list_terminology_rules()


async def get_active_terminology_rules(storage: Storage) -> list[TerminologyRule]:
    """Return active rules with a short in-memory TTL cache."""
    key = id(storage)
    now_mono = time.monotonic()
    cached = _cache.get(key)
    if cached is not None:
        expires_at, rules = cached
        if now_mono < expires_at:
            return rules

    all_rules = await list_all_terminology_rules(storage)
    active = [r for r in all_rules if r.is_active]
    _cache[key] = (now_mono + CACHE_TTL_SECONDS, active)
    return active


def format_rules_for_prompt(rules: Sequence[TerminologyRule] | None) -> str:
    """Render active terminology rules as concise Indonesian instructions."""
    effective = default_terminology_rules() if rules is None else [r for r in rules if r.is_active]
    if not effective:
        return "- (Tidak ada aturan terminologi tambahan)"

    lines: list[str] = []
    for r in effective:
        if r.note.strip():
            lines.append(
                f'- Hindari "{r.avoid_term}", gunakan "{r.preferred_term}" '
                f"(Catatan: {r.note.strip()})"
            )
        else:
            lines.append(f'- Hindari "{r.avoid_term}", gunakan "{r.preferred_term}"')
    return "\n".join(lines)


def _match_case(matched: str, replacement: str) -> str:
    """Preserve casing for lowercase common nouns while keeping proper nouns intact."""
    if not matched or not replacement:
        return replacement

    # If the preferred term explicitly uses uppercase (e.g. "Allah", "Isa Al-Masih"),
    # keep its canonical capitalization verbatim.
    if any(ch.isupper() for ch in replacement):
        return replacement

    if len(matched) > 1 and matched.isupper():
        return replacement.upper()
    if matched[0].isupper():
        return replacement[0].upper() + replacement[1:]
    return replacement


def normalize_terminology(
    text: str,
    rules: Sequence[TerminologyRule] | None = None,
) -> NormalizationResult:
    """Apply active terminology rules to text with case preservation and compound cleanup.

    When ``rules`` is ``None``, falls back to ``default_terminology_rules()`` for
    backwards compatibility with standalone callers. Passing an explicit list
    (including ``[]``) applies strictly the active entries in that list.
    """
    if not text:
        return NormalizationResult(text=text, replacements=[])

    effective = default_terminology_rules() if rules is None else [r for r in rules if r.is_active]
    if not effective:
        return NormalizationResult(text=text, replacements=[])

    counts: dict[tuple[str, str], int] = {}

    def _record(avoid: str, preferred: str) -> None:
        key = (avoid, preferred)
        counts[key] = counts.get(key, 0) + 1

    out = text
    avoid_map = {r.avoid_term.casefold(): r for r in effective}

    # --- 1. Compound cleanup pre-pass (prevents "Allah Isa Al-Masih" / "Allah Allah") ---
    yesus_rule = avoid_map.get("yesus") or avoid_map.get("jesus")
    tuhan_rule = avoid_map.get("tuhan")

    if yesus_rule is not None:
        # Handle compound phrases like "Tuhan Yesus Kristus", "Tuhan Yesus", "Yesus Kristus",
        # "Jesus Christ", "Yesus Al-Masih" before single-word substitution runs.
        name_alts = []
        if "yesus" in avoid_map:
            name_alts.append("Yesus")
        if "jesus" in avoid_map:
            name_alts.append("Jesus")
        names_re = "|".join(name_alts)

        if tuhan_rule is not None:
            compound_yesus_re = re.compile(
                rf"\b(?:(?:Tuhan|TUHAN)\s+(?:{names_re})(?:\s+(?:Kristus|Christ|Al-Masih))?"
                rf"|(?:{names_re})\s+(?:Kristus|Christ|Al-Masih))\b",
                re.IGNORECASE,
            )
        else:
            compound_yesus_re = re.compile(
                rf"\b(?:{names_re})\s+(?:Kristus|Christ|Al-Masih)\b",
                re.IGNORECASE,
            )

        def _replace_compound_yesus(match: re.Match[str]) -> str:
            matched_str = match.group(0)
            low = matched_str.casefold()
            target_rule = (
                avoid_map["jesus"] if "jesus" in low and "jesus" in avoid_map else yesus_rule
            )
            replacement = _match_case(matched_str, target_rule.preferred_term)
            _record(normalize_term_input(matched_str), target_rule.preferred_term)
            return replacement

        out = compound_yesus_re.sub(_replace_compound_yesus, out)

    if tuhan_rule is not None and tuhan_rule.preferred_term.casefold() == "allah":
        isa_preferred = yesus_rule.preferred_term if yesus_rule else "Isa Al-Masih"
        tuhan_isa_re = re.compile(r"\b(?:Tuhan|TUHAN)\s+Isa(?:\s+Al-Masih)?\b", re.IGNORECASE)

        def _replace_tuhan_isa(match: re.Match[str]) -> str:
            _record(normalize_term_input(match.group(0)), isa_preferred)
            return isa_preferred

        out = tuhan_isa_re.sub(_replace_tuhan_isa, out)

        tuhan_allah_re = re.compile(r"\b(?:Tuhan|TUHAN)\s+Allah\b", re.IGNORECASE)

        def _replace_tuhan_allah(match: re.Match[str]) -> str:
            _record(normalize_term_input(match.group(0)), tuhan_rule.preferred_term)
            return tuhan_rule.preferred_term

        out = tuhan_allah_re.sub(_replace_tuhan_allah, out)

    # --- 2. Single-pass, longest-phrase-first whole-word substitution ---
    sorted_rules = sorted(effective, key=lambda r: len(r.avoid_term), reverse=True)
    pattern = re.compile(
        r"\b(" + "|".join(re.escape(r.avoid_term) for r in sorted_rules) + r")\b",
        re.IGNORECASE,
    )

    def _replace_single(match: re.Match[str]) -> str:
        matched_str = match.group(0)
        rule = avoid_map.get(matched_str.casefold())
        if rule is None:
            return matched_str
        _record(rule.avoid_term, rule.preferred_term)
        return _match_case(matched_str, rule.preferred_term)

    out = pattern.sub(_replace_single, out)

    # --- 3. Post-pass deduplication ---
    out = re.sub(r"\bIsa\s+Al-Masih(?:\s+Al-Masih)+\b", "Isa Al-Masih", out, flags=re.IGNORECASE)

    replacements = [
        ReplacementMatch(avoid_term=avoid, preferred_term=pref, count=cnt)
        for (avoid, pref), cnt in counts.items()
    ]
    return NormalizationResult(text=out, replacements=replacements)
