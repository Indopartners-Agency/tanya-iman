# Admin Terminology Management — Technical Specification

**Project:** Tanya Iman  
**Version:** 1.0  
**Date:** December 2026  
**Status:** Ready for Implementation

---

## 1. Overview & Goal

Enable the editorial team to manage a dynamic list of terminology replacement rules (`Avoid → Use`, plus optional LLM context notes) directly from the Admin Portal (`Portal Editorial`), without code changes or redeployments.

### Key Requirements
- **Entry format:** Replacement pairs (`avoid_term` → `preferred_term`) with an optional `note` for the LLM and an `is_active` toggle.
- **Full manageability:** All rules — including the initial core rules (`Tuhan` → `Allah`, `Yesus` → `Isa Al-Masih`, `Jesus` → `Isa Al-Masih`, `sorga` → `surga`, `kasih karunia` → `rahmat`) — are fully editable, toggleable, and deletable from the Admin Portal.
- **3-layer enforcement (AI-generated answers only):**
  1. **Prompt injection** into `composer.txt` and `repair.txt` (including each rule's `note` so the LLM writes natural Indonesian sentences).
  2. **Deterministic auto-replace** post-processing (case-preserving, whole-word/phrase, longest-first) plus compound-duplicate cleanup (`Tuhan Yesus` → `Isa Al-Masih`, `Tuhan Allah` → `Allah`).
  3. **V2 Compliance Validator** safety net using the active terminology list, while keeping the existing required-term check (`Allah` or `Isa Al-Masih`).
- **Scope boundary:** Applies **only to AI-generated answers** (`RAGEngine` / `AnswerComposer` / `ComplianceValidator`). The Admin Curated Answer Editor (`web/admin/pages/editor/[slug].vue`, `PUT /admin/topics/{slug}/curated`) and Corpus Ingestion chunk flagging (`backend/ingestion/chunker.py` / `Antrean Tinjauan`) remain unchanged.
- **Admin UI & RBAC:** Dedicated **`Terminologi`** sidebar page (`/terminologi`). Editable by `editor` and `super_admin` (`session.canEdit` / `EditorDep`); read-only for `reviewer` (`AdminDep`).

---

## 2. Architecture Flow

```mermaid
flowchart TD
  AdminUI["Admin Portal (/terminologi)<br/>Add / Edit / Toggle / Delete / Uji Teks"] --> AdminAPI["FastAPI Admin Router<br/>/api/admin/terminology"]
  AdminAPI --> Audit["Audit Log (audit_logs)"]
  AdminAPI --> Store["Storage Layer<br/>(Firestore: terminology_rules / MemoryStorage)"]
  AdminAPI -.->|Invalidate cache immediately| Cache["Terminology Service<br/>(In-memory TTL Cache, e.g. 60s)"]
  Store --> Cache

  subgraph AI["AI Answer Pipeline (RAGEngine)"]
    Cache --> Prompt["1. Composer & Repair Prompt<br/>Inject active rules + notes"]
    Prompt --> Normalize["2. Deterministic Auto-Replace<br/>Longest-first, whole-word, case-preserving<br/>+ compound cleanup"]
    Normalize --> V2["3. Compliance Validator (V2)<br/>Check active avoid_terms + required terms"]
  end
```

---

## 3. Data Model & Seeding

### 3.1 Firestore Collection: `terminology_rules`

Add `TerminologyRule` in `backend/models/schemas.py` and export from `backend/models/__init__.py`:

```python
class TerminologyRule(BaseModel):
    id: str                         # e.g. f"term_{uuid.uuid4().hex[:12]}"
    avoid_term: str                 # Term/phrase to avoid (trimmed, 1..100 chars)
    preferred_term: str             # Preferred replacement term (trimmed, 1..100 chars)
    note: str = ""                  # Optional guidance for the LLM (0..300 chars)
    is_active: bool = True          # Toggle rule on/off without deleting
    created_at: datetime
    updated_at: datetime
    updated_by: str | None = None   # Admin email who created/last modified the rule
```

### 3.2 Initial One-Time Seed

In `backend/scripts/seed.py` (and lazily on first load if not yet seeded), seed the 5 default rules **once**, guarded by a `system_config` key `terminology_seeded = "true"` so that if an admin intentionally deletes all rules later, they are **never** silently recreated:

| `avoid_term` | `preferred_term` | `note` | `is_active` |
|---|---|---|---|
| `Tuhan` | `Allah` | Gunakan "Allah" untuk merujuk kepada Sang Pencipta. | `true` |
| `Yesus` | `Isa Al-Masih` | Gunakan "Isa Al-Masih" secara konsisten di seluruh jawaban. | `true` |
| `Jesus` | `Isa Al-Masih` | Gunakan bentuk bahasa Indonesia "Isa Al-Masih". | `true` |
| `sorga` | `surga` | Gunakan ejaan baku "surga". | `true` |
| `kasih karunia` | `rahmat` | Gunakan kata "rahmat" agar lebih akrab bagi pembaca Muslim. | `true` |

### 3.3 Validation Rules (on Create & Update)
- Trim whitespace and collapse internal runs of whitespace (`" ".join(val.strip().split())`).
- `avoid_term` and `preferred_term` must both be non-empty (`1..100` chars).
- Reject self-loops: `avoid_term.casefold() == preferred_term.casefold()` → `422 Unprocessable Entity`.
- Reject duplicate `avoid_term` (case-insensitive across existing rules, excluding the current rule on update) → `409 Conflict`.
- `note` max length: `300` chars.

---

## 4. Storage Layer (`backend/storage/`)

Extend `Storage` protocol in `backend/storage/base.py`, and implement in both `backend/storage/memory.py` and `backend/storage/firestore.py`:

```python
# --- terminology rules ---------------------------------------------------
async def list_terminology_rules(self) -> list[TerminologyRule]: ...
async def get_terminology_rule(self, rule_id: str) -> TerminologyRule | None: ...
async def save_terminology_rule(self, rule: TerminologyRule) -> None: ...
async def delete_terminology_rule(self, rule_id: str) -> None: ...
```

- **Ordering:** Return rules sorted deterministically (e.g. `created_at` ascending, then `avoid_term.lower()` ascending).
- **Firestore collection name:** `TERMINOLOGY_RULES = "terminology_rules"`.

---

## 5. Terminology Service (`backend/services/terminology.py`) [NEW]

Centralize rule loading, caching, prompt formatting, deterministic normalization, and preview testing in one dedicated service module.

### 5.1 Caching
- Maintain a lightweight module-level TTL cache (e.g., 60 seconds) of active rules fetched from `storage` so high-volume `/ask` traffic does not hit Firestore on every request.
- Expose `invalidate_terminology_cache()` and call it immediately after every admin `POST` / `PATCH` / `DELETE` mutation.
- On cold start (before `terminology_seeded` exists in `system_config`), automatically seed the 5 default rules once and mark `terminology_seeded = "true"`.

### 5.2 Prompt Formatting (`format_rules_for_prompt(rules)`)
Generate a concise Indonesian bullet list injected into `{terminology_rules}` in `composer.txt` and `repair.txt`:

```text
- Hindari "Tuhan", gunakan "Allah" (Catatan: Gunakan "Allah" untuk merujuk kepada Sang Pencipta.)
- Hindari "Yesus", gunakan "Isa Al-Masih" (Catatan: Gunakan "Isa Al-Masih" secara konsisten di seluruh jawaban.)
- Hindari "sorga", gunakan "surga" (Catatan: Gunakan ejaan baku "surga".)
- Hindari "kasih karunia", gunakan "rahmat" (Catatan: Gunakan kata "rahmat" agar lebih akrab bagi pembaca Muslim.)
```
If no active rules exist, render a neutral placeholder (e.g., `(Tidak ada aturan terminologi tambahan)`).

### 5.3 Deterministic Normalization (`normalize_terminology(text, rules)`)
Replaces the hardcoded `normalize_answer_terminology()` logic in `backend/engine/composer.py` with a rule-driven single-pass normalizer:

1. Filter to `active_rules = [r for r in rules if r.is_active]`. If empty, return `text` unchanged.
2. **Compound cleanup pre-pass** (only when the corresponding base rules are active):
   - Let `avoid_map = {r.avoid_term.casefold(): r.preferred_term for r in active_rules}`.
   - If `"yesus"` or `"jesus"` is mapped to a preferred term (e.g. `Isa Al-Masih`), and `"tuhan"` is also mapped:
     - Map `\b(?:Tuhan\s+)?(?:Yesus|Jesus)(?:\s+(?:Kristus|Christ|Al-Masih))?\b` → preferred term for `Yesus`/`Jesus` (prevents `"Tuhan Yesus"` turning into `"Allah Isa Al-Masih"`).
   - If `"tuhan"` is mapped to `"Allah"`:
     - Map `\bTuhan\s+Isa(?:\s+Al-Masih)?\b` → `"Isa Al-Masih"` (or preferred term for Isa).
     - Map `\bTuhan\s+Allah\b` → `"Allah"` (prevents `"Allah Allah"`).
3. **Single-pass longest-first whole-word regex replacement** across all active rules:
   - Sort `active_rules` by `len(r.avoid_term)` descending (so multi-word phrases like `kasih karunia` match before any shorter sub-word).
   - Build alternation pattern: `r"\b(" + "|".join(re.escape(r.avoid_term) for r in sorted_rules) + r")\b"` with `re.IGNORECASE`.
   - **Case preservation function `_match_case(matched: str, replacement: str) -> str`**:
     - If `replacement` already contains uppercase letters (proper nouns like `Allah`, `Isa Al-Masih`): preserve `replacement` as written (unless `matched.isupper()` and length > 1, optionally keep `replacement` as-is so `TUHAN` becomes `Allah`, not `ALLAH`).
     - If `replacement` is lowercase (common nouns like `surga`, `rahmat`):
       - If `matched.isupper()` and `len(matched) > 1`: return `replacement.upper()` (e.g. `SORGA` → `SURGA`).
       - If `matched[0].isupper()`: capitalize the first character (`replacement[0].upper() + replacement[1:]`, e.g. `Sorga` → `Surga`, `Kasih karunia` → `Rahmat`).
       - Otherwise: return `replacement` as-is (`sorga` → `surga`).
4. **Post-pass deduplication**:
   - Collapse accidental duplicate proper-noun suffixes if introduced, e.g., `Isa Al-Masih Al-Masih` → `Isa Al-Masih`.
5. Also return the list of applied replacements (`matches: list[{avoid_term, preferred_term, count}]`) for the Admin **`Uji Teks`** preview endpoint!

---

## 6. AI Answer Engine Integration (`backend/engine/`)

### 6.1 Prompt Templates
- **`backend/config/prompts/composer.txt`**:
  Replace the hardcoded `Tuhan`/`Yesus` rule block with:
  ```text
  - Aturan Terminologi (WAJIB DIPATUHI, bahkan jika kutipan artikel aslinya memakai kata yang dihindari — ganti atau parafrasekan):
  {terminology_rules}
  ```
- **`backend/config/prompts/repair.txt`**:
  Replace the hardcoded `Tuhan`/`Yesus` bullet with:
  ```text
  - Patuhi aturan terminologi berikut secara ketat:
  {terminology_rules}
  ```

### 6.2 Answer Composer (`backend/engine/composer.py`)
- Accept `terminology_rules: list[TerminologyRule] | None = None` in `compose()` and `repair()`.
- Inject `format_rules_for_prompt(terminology_rules)` into `{terminology_rules}`.
- In `_parse_result()`, run `normalize_terminology(answer, terminology_rules)` when `not model_name.startswith("fake")`.

### 6.3 Compliance Validator (`backend/engine/validators.py`)
- Extend `ComplianceValidator.validate(...)` with an optional parameter:
  `terminology_rules: list[TerminologyRule] | None = None`
- When `terminology_rules` is provided (AI answer path):
  - Check all active rules (`is_active == True`) using whole-word, case-insensitive regex matching against `avoid_term`.
  - On match, append `ValidatorFailure(ValidatorCode.v2_forbidden_term, f"Jawaban memuat istilah terlarang '{matched}'. Gunakan '{rule.preferred_term}'.")`.
  - Keep the existing `_REQUIRED_TERMS_RE` check (`Allah` or `Isa Al-Masih`).
- When `terminology_rules is None` (e.g. existing curated editor path `PUT /admin/topics/{slug}/curated` and existing unit tests):
  - Retain the exact existing fallback `_FORBIDDEN_TERMS_RE` behavior so the Admin Curated Answer Editor remains completely unchanged.

### 6.4 RAG Engine (`backend/engine/rag.py`)
- At Step 4/5 of `RAGEngine.answer()`, load active rules via `rules = await get_active_terminology_rules(self.storage)`.
- Pass `terminology_rules=rules` to `self.composer.compose(...)`, `self.composer.repair(...)`, and `self.validator.validate(...)`.

---

## 7. Admin API Endpoints (`backend/routers/admin_data.py`)

Mounted under both `/admin` and `/api/admin` (consistent with all existing admin routes).

| Method | Path | RBAC | Description |
|---|---|---|---|
| `GET` | `/admin/terminology` | `AdminDep` (`reviewer`, `editor`, `super_admin`) | List all terminology rules (active & inactive). |
| `POST` | `/admin/terminology` | `EditorDep` (`editor`, `super_admin`) | Create a new terminology rule. Logs to `audit_logs`, invalidates cache. |
| `PATCH` | `/admin/terminology/{rule_id}` | `EditorDep` (`editor`, `super_admin`) | Update `avoid_term`, `preferred_term`, `note`, or `is_active`. Logs to `audit_logs`, invalidates cache. |
| `DELETE` | `/admin/terminology/{rule_id}` | `EditorDep` (`editor`, `super_admin`) | Permanently delete a rule. Logs to `audit_logs`, invalidates cache. |
| `POST` | `/admin/terminology/preview` | `AdminDep` (`reviewer`, `editor`, `super_admin`) | Run `normalize_terminology()` on sample input text using currently active rules (plus optional unsaved draft rules) for the **`Uji Teks`** box. |

### Request / Response Payloads

**`GET /admin/terminology` → `200 OK`**
```json
[
  {
    "id": "term_01a2b3c4d5e6",
    "avoid_term": "sorga",
    "preferred_term": "surga",
    "note": "Gunakan ejaan baku \"surga\".",
    "is_active": true,
    "created_at": "2026-12-08T05:00:00Z",
    "updated_at": "2026-12-08T05:00:00Z",
    "updated_by": "editor@tanyaiman.id"
  }
]
```

**`POST /admin/terminology` → `201 Created`**
```json
{
  "avoid_term": "sorga",
  "preferred_term": "surga",
  "note": "Gunakan ejaan baku \"surga\".",
  "is_active": true
}
```

**`PATCH /admin/terminology/{rule_id}` → `200 OK`** (all fields optional)
```json
{
  "avoid_term": "kasih karunia",
  "preferred_term": "rahmat",
  "note": "Lebih akrab bagi pembaca Muslim.",
  "is_active": true
}
```

**`DELETE /admin/terminology/{rule_id}` → `204 No Content`**

**`POST /admin/terminology/preview` → `200 OK`**
```json
// Request
{
  "text": "Tuhan Yesus memberi kasih karunia agar manusia masuk sorga."
}

// Response
{
  "original_text": "Tuhan Yesus memberi kasih karunia agar manusia masuk sorga.",
  "normalized_text": "Isa Al-Masih memberi rahmat agar manusia masuk surga.",
  "replacements": [
    { "avoid_term": "Tuhan Yesus", "preferred_term": "Isa Al-Masih", "count": 1 },
    { "avoid_term": "kasih karunia", "preferred_term": "rahmat", "count": 1 },
    { "avoid_term": "sorga", "preferred_term": "surga", "count": 1 }
  ]
}
```

### Audit Log Entries
Write an `AdminAuditLog` entry on every mutation:
- `terminology_create`: `target_id=rule.id`, `detail="Added terminology rule '{avoid}' -> '{preferred}'"`
- `terminology_update`: `target_id=rule.id`, `detail="Updated terminology rule '{avoid}' -> '{preferred}' (active={is_active})"`
- `terminology_delete`: `target_id=rule_id`, `detail="Deleted terminology rule '{avoid}' -> '{preferred}'"`

---

## 8. Admin Portal Frontend (`web/admin/`)

### 8.1 Navigation & Locale
- **`web/admin/locales/id.json`**:
  - Under `nav`: add `"terminology": "Terminologi"`.
  - Add a `"terminology"` section with Indonesian labels for page title, subtitle, search placeholder, table headers (`Kata Dihindari`, `Kata Pengganti`, `Catatan untuk AI`, `Status`, `Aksi`), form modal/fields, delete confirmation, read-only banner for reviewers, and the `Uji Teks` preview panel.
- **`web/admin/layouts/default.vue`**:
  - Add `{ to: '/terminologi', label: t('nav.terminology'), badge: 0 }` to `nav` (visible to all authenticated roles, placed after `Antrean Tinjauan` and before `Pengaturan`).

### 8.2 API Composable (`web/admin/composables/useAdminApi.ts`)
Add typed methods:
- `listTerminology(): Promise<TerminologyRuleItem[]>`
- `createTerminology(payload): Promise<TerminologyRuleItem>`
- `updateTerminology(id, payload): Promise<TerminologyRuleItem>`
- `deleteTerminology(id): Promise<void>`
- `previewTerminology(text: string): Promise<TerminologyPreviewResponse>`

(Include matching demo-mode fallback data when `useDemoMode()` is enabled.)

### 8.3 Page UI (`web/admin/pages/terminologi.vue`) [NEW]

Match the existing Admin Portal visual language (`bg-surface`, `bg-raised`, `border-subtle`, `text-primary`, `text-secondary`, `bg-accent`, `rounded-xl`).

1. **Page Header**:
   - Title: **Terminologi**
   - Subtitle: *Kelola daftar kata yang dihindari dan penggantinya untuk seluruh jawaban AI. Perubahan langsung berlaku pada pertanyaan berikutnya.*
   - Primary CTA button (hidden when `!session.canEdit`): **`+ Tambah Terminologi`**

2. **Toolbar**:
   - Search input (`Cari kata dihindari, pengganti, atau catatan…`) filtering client-side across `avoid_term`, `preferred_term`, and `note`.
   - Active/total counter badge (e.g., `5 aktif dari 5 aturan`).

3. **Rules Table**:
   - Columns:
     - **Kata Dihindari** (monospaced/pill styling)
     - **Kata Pengganti** (accent/bold styling)
     - **Catatan untuk AI** (muted text, `—` if empty)
     - **Status** (toggle switch for `session.canEdit`, static badge `Aktif` / `Nonaktif` for `reviewer`)
     - **Aksi** (`Ubah` and `Hapus` buttons — hidden for `reviewer`)
   - **Add / Edit Modal**:
     - Inputs: `Kata yang dihindari *`, `Kata pengganti *`, `Catatan untuk AI (opsional)`, `Aktif` checkbox.
     - Inline validation errors (empty fields, duplicate avoid term, self-loop).
   - **Delete Confirmation Dialog**:
     - Simple confirm dialog before calling `DELETE /admin/terminology/{id}` (especially helpful since core rules like `Tuhan` / `Yesus` are deletable).

4. **Live Preview Card (`Uji Teks`)**:
   - Placed below the table (or in a collapsible/side card).
   - Textarea where any admin (including `reviewer`) can paste a sample paragraph (e.g., *"Tuhan Yesus memberi kasih karunia agar kita masuk sorga."*).
   - **`Uji Sekarang`** button (or debounced call to `POST /admin/terminology/preview`).
   - Displays:
     - **Hasil Normalisasi** (transformed text)
     - **Penggantian yang Diterapkan** (chips showing `Tuhan Yesus → Isa Al-Masih (1×)`, `kasih karunia → rahmat (1×)`, `sorga → surga (1×)`).

---

## 9. Acceptance Criteria & Test Plan

### Backend Unit & Integration Tests (`backend/tests/test_terminology.py` [NEW])
1. **Normalization logic**:
   - `sorga` → `surga`, `Sorga` → `Surga`, `SORGA` → `SURGA`.
   - `kasih karunia` → `rahmat`, `Kasih karunia` → `Rahmat`.
   - Whole-word boundary safety: `ketuhanan` is **not** altered by `Tuhan` → `Allah`.
   - Compound cleanup: `Tuhan Yesus Kristus` → `Isa Al-Masih`, `Tuhan Allah` → `Allah` (no `Allah Isa Al-Masih` or `Allah Allah`).
   - Longest-phrase-first matching when one avoid term is a substring of another.
   - Inactive rules (`is_active=False`) are ignored by prompt formatting, normalizer, and V2 validator.
2. **V2 Validator integration**:
   - Dynamic active rule triggers `V2_FORBIDDEN_TERM` when present in an un-normalized draft.
   - Required term check (`Allah` / `Isa Al-Masih`) continues to be enforced.
   - Curated answer endpoint (`PUT /admin/topics/{slug}/curated`) remains unaffected.
3. **Admin API & RBAC**:
   - `reviewer` can `GET /admin/terminology` and `POST /admin/terminology/preview`, but receives `403` on `POST` / `PATCH` / `DELETE`.
   - `editor` and `super_admin` can create, edit, toggle, and delete rules (including seeded rules).
   - Duplicate `avoid_term` (case-insensitive) returns `409`; self-loop returns `422`.
   - Deleting all rules does **not** re-seed defaults on subsequent reads.
   - Mutations create `audit_logs` records and invalidate the active rule cache.

### Frontend Verification
- `npm run typecheck --workspace web/admin` passes cleanly.
- Manual check as `editor` / `super_admin`: add a new rule, verify `Uji Teks` preview immediately reflects it, ask a seeker question on `/chat` and confirm the AI uses the preferred term without redeploying.
- Manual check as `reviewer`: `/terminologi` is visible, rules and `Uji Teks` work, and all Add/Edit/Toggle/Delete controls are hidden.

---

## 10. Files Affected Summary

| Layer | File | Change |
|---|---|---|
| Backend Models | `backend/models/schemas.py`, `backend/models/__init__.py` | Add `TerminologyRule` model |
| Backend Storage | `backend/storage/base.py`, `memory.py`, `firestore.py` | CRUD methods for `terminology_rules` |
| Backend Seed | `backend/scripts/seed.py` | One-time default 5-rule seeding |
| Backend Service | `backend/services/terminology.py` **[NEW]** | Cache, prompt formatter, normalizer, preview |
| Backend Engine | `backend/engine/composer.py`, `validators.py`, `rag.py` | Wire dynamic rules into prompt, normalizer, V2 |
| Backend Prompts | `backend/config/prompts/composer.txt`, `repair.txt` | Add `{terminology_rules}` placeholder |
| Backend Router | `backend/routers/admin_data.py` | 5 `/admin/terminology` endpoints + audit logging |
| Backend Tests | `backend/tests/test_terminology.py` **[NEW]** | Unit + API + RBAC + V2 tests |
| Admin Frontend | `web/admin/pages/terminologi.vue` **[NEW]** | Table, search, add/edit/delete, toggle, `Uji Teks` |
| Admin Frontend | `web/admin/layouts/default.vue`, `locales/id.json`, `composables/useAdminApi.ts` | Sidebar nav, copy, API client methods |
