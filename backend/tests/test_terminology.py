"""Unit and API tests for Admin Terminology Management (BL-ADMIN-012)."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from httpx import AsyncClient

from engine.composer import AnswerComposer
from engine.validators import ComplianceValidator
from models import AdminUser, ArticleChunk, TerminologyRule, Topic
from models.enums import AdminRole, ValidatorCode
from providers.llm import FakeLLM
from services.admin_auth import create_access_token, hash_password
from services.terminology import (
    default_terminology_rules,
    format_rules_for_prompt,
    get_active_terminology_rules,
    normalize_terminology,
)
from storage.memory import MemoryStorage


def _make_rule(
    avoid: str,
    preferred: str,
    *,
    note: str = "",
    is_active: bool = True,
    rule_id: str = "term_test",
) -> TerminologyRule:
    now = datetime.now(UTC)
    return TerminologyRule(
        id=rule_id,
        avoid_term=avoid,
        preferred_term=preferred,
        note=note,
        is_active=is_active,
        created_at=now,
        updated_at=now,
        updated_by="editor@tanyaiman.id",
    )


async def _create_admin(
    storage: MemoryStorage,
    role: AdminRole,
    user_id: str,
) -> str:
    user = AdminUser(
        id=user_id,
        email=f"{user_id}@tanyaiman.id",
        password_hash=hash_password("TestSecret123!"),
        role=role,
        created_at=datetime.now(UTC),
    )
    await storage.save_admin_user(user)
    return create_access_token(user)


# --- 1. Normalization & Prompt Formatting ------------------------------------


def test_normalize_case_preservation_and_phrases():
    rules = default_terminology_rules()
    raw = "Sorga yang kekal, masuk sorga, dan SORGA. Kasih karunia dan kasih karunia melimpah."
    res = normalize_terminology(raw, rules)
    assert res.text == ("Surga yang kekal, masuk surga, dan SURGA. Rahmat dan rahmat melimpah.")
    counts = {(m.avoid_term, m.preferred_term): m.count for m in res.replacements}
    assert counts[("sorga", "surga")] == 3
    assert counts[("kasih karunia", "rahmat")] == 2


def test_normalize_whole_word_boundary_safety():
    rules = default_terminology_rules()
    raw = "Konsep ketuhanan dan bertuhan tetap utuh, tetapi Tuhan diganti."
    res = normalize_terminology(raw, rules)
    assert "ketuhanan" in res.text
    assert "bertuhan" in res.text
    assert "tetapi Allah diganti." in res.text


def test_normalize_compound_cleanup():
    rules = default_terminology_rules()
    raw = (
        "Tuhan Yesus Kristus dan Tuhan Yesus membawa firman Tuhan Allah, "
        "serta kasih Tuhan Isa Al-Masih."
    )
    res = normalize_terminology(raw, rules)
    assert "Allah Isa Al-Masih" not in res.text
    assert "Allah Allah" not in res.text
    assert "Tuhan" not in res.text
    assert "Yesus" not in res.text
    assert res.text.count("Isa Al-Masih") == 3
    assert "firman Allah" in res.text


def test_normalize_longest_phrase_first_and_inactive_ignored():
    rules = [
        _make_rule("kasih", "cinta", rule_id="r1"),
        _make_rule("kasih karunia", "rahmat", rule_id="r2"),
        _make_rule("sorga", "surga", is_active=False, rule_id="r3"),
    ]
    res = normalize_terminology("Kasih karunia dan kasih di sorga.", rules)
    assert res.text == "Rahmat dan cinta di sorga."
    prompt_str = format_rules_for_prompt(rules)
    assert "kasih karunia" in prompt_str
    assert "sorga" not in prompt_str


# --- 2. V2 Validator & Composer Integration ----------------------------------


def test_v2_validator_dynamic_rules_and_required_term():
    validator = ComplianceValidator()
    rules = [
        _make_rule("sorga", "surga", rule_id="r1"),
        _make_rule("kasih karunia", "rahmat", is_active=False, rule_id="r2"),
    ]
    base_text = (
        "Dalam ajaran Kitab Suci, Allah memanggil setiap manusia untuk mengenal jalan "
        "keselamatan sejati melalui Isa Al-Masih yang penuh rahmat dan damai sejahtera "
        "bagi setiap orang yang percaya kepada-Nya dengan sepenuh hati menuju "
    )

    # Active avoid_term triggers V2_FORBIDDEN_TERM
    bad = validator.validate(base_text + "sorga.", terminology_rules=rules)
    assert ValidatorCode.v2_forbidden_term in bad.codes

    # Inactive avoid_term does NOT trigger V2_FORBIDDEN_TERM
    good = validator.validate(base_text + "surga dengan kasih karunia.", terminology_rules=rules)
    assert ValidatorCode.v2_forbidden_term not in good.codes
    assert ValidatorCode.v2_missing_required_term not in good.codes

    # Required term check ("Allah" / "Isa Al-Masih") remains enforced
    no_req = validator.validate(
        "Hidup yang penuh kedamaian dan ketenangan hati adalah dambaan setiap manusia "
        "yang mencari jalan kebenaran di dunia ini sepanjang masa hidupnya sekarang.",
        terminology_rules=rules,
    )
    assert ValidatorCode.v2_missing_required_term in no_req.codes


@pytest.mark.asyncio
async def test_composer_injects_dynamic_terminology_into_prompt():
    llm = FakeLLM()
    llm.next_response = {
        "answer": "Allah memberi rahmat bagi manusia menuju surga melalui Isa Al-Masih.",
        "used_passages": [1],
        "confidence": "high",
    }
    composer = AnswerComposer(primary_llm=llm)
    chunk = ArticleChunk(
        id="c1",
        article_id="a1",
        site="isadanislam.org",
        url="https://isadanislam.org/test",
        title="Judul",
        chunk_index=0,
        text="Kutipan sumber.",
        created_at=datetime.now(UTC),
    )
    rules = [
        _make_rule("sorga", "surga", note="Pakai ejaan baku surga", rule_id="r1"),
        _make_rule("kasih karunia", "rahmat", is_active=False, rule_id="r2"),
    ]
    await composer.compose("Bagaimana masuk surga?", [chunk], terminology_rules=rules)
    system_prompt, _ = llm.calls[0]
    assert 'Hindari "sorga", gunakan "surga"' in system_prompt
    assert "Pakai ejaan baku surga" in system_prompt
    assert "kasih karunia" not in system_prompt


# --- 3. Admin API, RBAC, Cache Invalidation, & Curated Isolation -------------


@pytest.mark.asyncio
async def test_admin_terminology_crud_rbac_and_audit(client: AsyncClient, storage: MemoryStorage):
    reviewer_tok = await _create_admin(storage, AdminRole.reviewer, "rev_term")
    editor_tok = await _create_admin(storage, AdminRole.editor, "ed_term")
    rev_h = {"Authorization": f"Bearer {reviewer_tok}"}
    ed_h = {"Authorization": f"Bearer {editor_tok}"}

    # Initial GET auto-seeds the 5 default rules
    resp = await client.get("/api/admin/terminology", headers=rev_h)
    assert resp.status_code == 200
    initial = resp.json()
    assert len(initial) == 5
    avoid_set = {r["avoid_term"].lower() for r in initial}
    assert avoid_set == {"tuhan", "yesus", "jesus", "sorga", "kasih karunia"}

    # Reviewer can preview, but cannot create/update/delete (403)
    prev = await client.post(
        "/api/admin/terminology/preview",
        json={"text": "Tuhan Yesus memberi kasih karunia menuju sorga."},
        headers=rev_h,
    )
    assert prev.status_code == 200
    assert prev.json()["normalized_text"] == "Isa Al-Masih memberi rahmat menuju surga."
    assert len(prev.json()["replacements"]) == 3

    for method, url, body in [
        (
            "POST",
            "/api/admin/terminology",
            {"avoid_term": "alkitab", "preferred_term": "Kitab Suci"},
        ),
        ("PATCH", f"/api/admin/terminology/{initial[0]['id']}", {"is_active": False}),
        ("DELETE", f"/api/admin/terminology/{initial[0]['id']}", None),
    ]:
        r = await client.request(method, url, json=body, headers=rev_h)
        assert r.status_code == 403

    # Validation errors: self-loop -> 422, duplicate -> 409
    self_loop = await client.post(
        "/api/admin/terminology",
        json={"avoid_term": "Rahmat", "preferred_term": "rahmat"},
        headers=ed_h,
    )
    assert self_loop.status_code == 422

    dup = await client.post(
        "/api/admin/terminology",
        json={"avoid_term": "SORGA", "preferred_term": "firdaus"},
        headers=ed_h,
    )
    assert dup.status_code == 409

    # Prime cache before editor creates a new rule
    cached_before = await get_active_terminology_rules(storage)
    assert len(cached_before) == 5

    # Editor creates a new rule -> cache invalidated immediately
    created = await client.post(
        "/api/admin/terminology",
        json={
            "avoid_term": "pertobatan",
            "preferred_term": "taubat",
            "note": "Lebih alami untuk pembaca Muslim.",
            "is_active": True,
        },
        headers=ed_h,
    )
    assert created.status_code == 201
    new_id = created.json()["id"]
    cached_after = await get_active_terminology_rules(storage)
    assert len(cached_after) == 6

    # Editor toggles rule inactive
    toggled = await client.patch(
        f"/api/admin/terminology/{new_id}",
        json={"is_active": False},
        headers=ed_h,
    )
    assert toggled.status_code == 200
    assert toggled.json()["is_active"] is False
    assert len(await get_active_terminology_rules(storage)) == 5

    # Editor deletes ALL rules -> subsequent GET must stay empty (never re-seed)
    all_rules = (await client.get("/api/admin/terminology", headers=ed_h)).json()
    for r in all_rules:
        del_resp = await client.delete(f"/api/admin/terminology/{r['id']}", headers=ed_h)
        assert del_resp.status_code == 204

    after_empty = await client.get("/api/admin/terminology", headers=ed_h)
    assert after_empty.status_code == 200
    assert after_empty.json() == []

    # Verify audit logs recorded create, update, and delete
    logs = await storage.list_audit_logs(limit=50)
    actions = {entry.action for entry in logs}
    assert "terminology_create" in actions
    assert "terminology_update" in actions
    assert "terminology_delete" in actions


@pytest.mark.asyncio
async def test_curated_answer_editor_unaffected_by_custom_terminology(
    client: AsyncClient, storage: MemoryStorage
):
    """Curated answers keep existing core V2 checks and are not blocked by 'sorga'."""
    editor_tok = await _create_admin(storage, AdminRole.editor, "ed_curated")
    ed_h = {"Authorization": f"Bearer {editor_tok}"}

    await storage.save_topic(
        Topic(slug="jalan-keselamatan", name_id="Jalan Keselamatan", name_en="Path of Salvation")
    )
    # Trigger terminology seeding (includes 'sorga' -> 'surga')
    await client.get("/api/admin/terminology", headers=ed_h)

    answer_with_sorga = (
        "Dalam terang Kitab Suci, Allah mengasihi setiap manusia dan menyediakan jalan menuju "
        "sorga melalui Isa Al-Masih yang menyerahkan diri-Nya sebagai tebusan dosa bagi semua "
        "orang yang percaya kepada-Nya dengan hati yang tulus dan penuh pengharapan sejati."
    )
    resp = await client.put(
        "/api/admin/topics/jalan-keselamatan/answer",
        json={"answer_text": answer_with_sorga, "status": "draft", "citations": []},
        headers=ed_h,
    )
    assert resp.status_code == 200
