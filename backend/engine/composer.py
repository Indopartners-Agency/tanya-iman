"""Answer composer and repair loop (F-11 through F-15, F-28).

Generates empathetic Indonesian theological answers based exclusively on
retrieved article passages. Passages are supplied indexed and strictly
without URLs so the model can never emit or hallucinate links.

Specification: AI Spec section 7, section 9.2, section 9.3.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any

from config import get_settings
from config.loader import prompt
from engine.retriever import is_followup_question
from engine.validators import ValidatorFailure, format_failures_for_repair
from models.schemas import ArticleChunk, Question, TerminologyRule
from providers.llm import LLMProvider, get_llm
from services.terminology import format_rules_for_prompt, normalize_terminology

logger = logging.getLogger(__name__)


def normalize_answer_terminology(
    text: str,
    rules: Sequence[TerminologyRule] | None = None,
) -> str:
    """Apply terminology replacement rules to AI answers."""
    return normalize_terminology(text, rules).text


@dataclass
class ComposerResult:
    answer: str
    used_passages: list[int]
    quran_reference: str | None = None
    bible_references: list[str] = field(default_factory=list)
    confidence: str = "medium"
    model: str = ""
    prompt_version: str = ""


class AnswerComposer:
    """Composes theological answers from retrieved passages."""

    def __init__(
        self,
        primary_llm: LLMProvider | None = None,
        fallback_llm: LLMProvider | None = None,
        timeout: float = 15.0,
    ) -> None:
        self.primary_llm = primary_llm
        self.fallback_llm = fallback_llm
        self.timeout = timeout

    def _render_passages(self, chunks: list[ArticleChunk]) -> str:
        """Render passages indexed without raw URLs (AI Spec 7.1)."""
        rendered = []
        for i, c in enumerate(chunks, start=1):
            rendered.append(f"[{i}] {c.title}\n{c.text.strip()}")
        return "\n\n".join(rendered)

    def _render_recent_turns(
        self,
        context: list[Question] | None,
        question: str = "",
        topic_slug: str | None = None,
    ) -> str:
        if not context:
            return "(Tidak ada percakapan sebelumnya)"
        # If the user asks a standalone question (not a follow-up), only include
        # recent turns that share the same topic_slug so previous topics (e.g. fasting)
        # do not bleed into new topics (e.g. identity of Isa or Trinity).
        followup = is_followup_question(question) if question else True
        turns = []
        for q in context[-2:]:
            q_topic = getattr(q, "topic_slug", None)
            if not followup:
                if topic_slug and topic_slug != "lainnya" and q_topic and q_topic != topic_slug:
                    continue
                if not topic_slug or topic_slug == "lainnya":
                    continue
            turns.append(f"User: {q.question_text}")
            if q.answer_text:
                turns.append(f"Tanya Iman: {q.answer_text[:150]}...")
        return "\n".join(turns) if turns else "(Tidak ada percakapan sebelumnya pada topik ini)"

    def _render_composer_system(
        self,
        chunks: list[ArticleChunk],
        question: str,
        context: list[Question] | None,
        topic_slug: str | None = None,
        terminology_rules: Sequence[TerminologyRule] | None = None,
    ) -> str:
        base = prompt("composer")
        passages_text = self._render_passages(chunks)
        turns_text = self._render_recent_turns(context, question=question, topic_slug=topic_slug)
        rules_text = format_rules_for_prompt(terminology_rules)
        return (
            base.replace("{passages}", passages_text)
            .replace("{question}", question.strip())
            .replace("{recent_turns}", turns_text)
            .replace("{terminology_rules}", rules_text)
        )

    async def _call_llm(self, system: str, user: str) -> tuple[dict[str, Any], str]:
        primary = self.primary_llm or get_llm()

        try:
            raw = await asyncio.wait_for(
                primary.complete_json(system, user, max_tokens=1000, temperature=0.4),
                timeout=self.timeout,
            )
            return raw, primary.name
        except Exception as err:
            logger.warning(
                "Primary LLM (%s) failed or timed out (%s), trying fallback",
                primary.name,
                err,
            )
            fallback = self.fallback_llm or get_llm(fallback=True)
            raw = await asyncio.wait_for(
                fallback.complete_json(system, user, max_tokens=1000, temperature=0.4),
                timeout=self.timeout,
            )
            return raw, fallback.name

    async def compose(
        self,
        question: str,
        chunks: list[ArticleChunk],
        context: list[Question] | None = None,
        topic_slug: str | None = None,
        terminology_rules: Sequence[TerminologyRule] | None = None,
    ) -> ComposerResult:
        settings = get_settings()
        system = self._render_composer_system(
            chunks,
            question,
            context,
            topic_slug=topic_slug,
            terminology_rules=terminology_rules,
        )
        user = (
            f"Silakan jawab pertanyaan berikut berdasarkan kutipan yang diberikan: "
            f"'{question.strip()}'"
        )

        raw, model_name = await self._call_llm(system, user)
        return self._parse_result(
            raw,
            model_name,
            settings.prompt_version,
            terminology_rules=terminology_rules,
        )

    async def repair(
        self,
        previous_answer: str,
        failures: list[ValidatorFailure],
        chunks: list[ArticleChunk],
        question: str,
        previous_used_passages: list[int] | None = None,
        terminology_rules: Sequence[TerminologyRule] | None = None,
    ) -> ComposerResult:
        """Run single repair attempt on answer draft (AI Spec 8.6, 9.3)."""
        settings = get_settings()
        failure_list_str = format_failures_for_repair(failures)
        rules_text = format_rules_for_prompt(terminology_rules)

        repair_tmpl = prompt("repair")
        repair_system = (
            repair_tmpl.replace("{failure_list}", failure_list_str)
            .replace("{previous_answer}", previous_answer)
            .replace("{terminology_rules}", rules_text)
        )

        user_prompt = (
            f"Kutipan bahan yang tersedia:\n{self._render_passages(chunks)}\n\n"
            f"Pertanyaan pengguna: '{question.strip()}'\n\n"
            "Perbaiki jawaban sebelumnya agar lulus semua validator."
        )

        raw, model_name = await self._call_llm(repair_system, user_prompt)
        return self._parse_result(
            raw,
            model_name,
            settings.prompt_version,
            default_used_passages=previous_used_passages,
            terminology_rules=terminology_rules,
        )

    def _parse_result(
        self,
        raw: dict[str, Any],
        model_name: str,
        prompt_version: str,
        default_used_passages: list[int] | None = None,
        terminology_rules: Sequence[TerminologyRule] | None = None,
    ) -> ComposerResult:
        answer = str(
            raw.get("answer")
            or raw.get("jawaban")
            or raw.get("repaired_answer")
            or raw.get("text")
            or ""
        ).strip()
        if answer and not model_name.startswith("fake"):
            answer = normalize_answer_terminology(answer, rules=terminology_rules)
        used_raw = raw.get("used_passages") or raw.get("passages") or default_used_passages or [1]
        used_passages = [int(x) for x in used_raw if isinstance(x, (int, str)) and str(x).isdigit()]
        if not used_passages and default_used_passages:
            used_passages = default_used_passages
        quran_ref = raw.get("quran_reference") or raw.get("rujukan_quran")
        bible_refs = raw.get("bible_references") or raw.get("rujukan_alkitab") or []
        if isinstance(bible_refs, str):
            bible_refs = [bible_refs]

        return ComposerResult(
            answer=answer,
            used_passages=used_passages,
            quran_reference=str(quran_ref) if quran_ref else None,
            bible_references=[str(b) for b in bible_refs],
            confidence=str(raw.get("confidence", "medium")),
            model=model_name,
            prompt_version=prompt_version,
        )
