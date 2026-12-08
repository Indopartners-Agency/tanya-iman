# Admin Tutorial Page (Panduan) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a static `/panduan` page to the editorial admin portal that explains the answer pipeline and how to use every admin screen, with demo-mode screenshots.

**Architecture:** Content is typed data in `web/admin/content/tutorial.ts`; `web/admin/pages/panduan.vue` renders it with a sticky table of contents and anchor sections, reusing `PageHeader` and `StatusChip` and the existing semantic colour tokens. Screenshots are PNGs in `web/admin/public/tutorial/`, captured from the admin running with `NUXT_PUBLIC_DEMO_MODE=1`.

**Tech Stack:** Nuxt 3 SPA, Vue 3 `<script setup>`, Tailwind (token classes only), TypeScript.

Spec: `docs/superpowers/specs/2026-12-08-admin-tutorial-design.md`

---

### Task 1: Sidebar entry

**Files:**
- Modify: `web/admin/locales/id.json` (`nav` block)
- Modify: `web/admin/layouts/default.vue` (`nav` computed)

- [ ] Add `"guide": "Panduan"` to `nav` in `id.json`.
- [ ] Append `{ to: '/panduan', label: t('nav.guide'), badge: 0 }` as the last nav item (after the settings spread), visible to all roles.
- [ ] Commit: `feat(admin): add Panduan to the sidebar`

### Task 2: Tutorial content

**Files:**
- Create: `web/admin/content/tutorial.ts`

- [ ] Define types `GuideRole = 'all' | 'edit' | 'administer'`, `GuideStep`, `GuideSection { id, title, roles, image?, imageAlt?, purpose, steps, notes }`, `PipelineStep { title, body, exit? }`, `GlossaryItem`.
- [ ] Export `roleLabel(role)` → "Semua peran" / "Editor & Admin Utama" / "Khusus Admin Utama".
- [ ] Export `intro`, `roles` table rows, `pipeline` steps (crisis → limit → classify → curated → retrieve → compose → validate+repair → answer, each exit mapped to the admin "Hasil" label), `menuSections` (beranda, pertanyaan, topik, editor, serupa, kekosongan, tinjauan, pengaturan), `routine`, `glossary`.
- [ ] Top-of-file comment documents how to regenerate screenshots.
- [ ] Facts must match the shipped code: 25–350 words, max 1 Quran reference in the first 25% with ≥2 Bible references, 1–2 citations from five approved sites, 30 questions/hour, one repair attempt, similarity threshold default 0.72.

### Task 3: Page

**Files:**
- Create: `web/admin/pages/panduan.vue`

- [ ] Render `PageHeader`, a TOC (`lg:sticky lg:top-6`, links `#id`), intro + roles table, pipeline step cards, one `<section :id>` per menu (`scroll-margin-top`), routine list, glossary `<dl>`.
- [ ] Role chips via `StatusChip` (`all` neutral, `edit` info, `administer` warning).
- [ ] Images: `<img loading="lazy" :alt width height>` inside a bordered frame.
- [ ] Run `npm run typecheck --workspace web/admin` → no errors.
- [ ] Commit: `feat(admin): add the Panduan tutorial page`

### Task 4: Screenshots

**Files:**
- Create: `web/admin/public/tutorial/{beranda,pertanyaan,pertanyaan-detail,topik,editor,serupa,kekosongan,tinjauan,pengaturan}.png`

- [ ] `NUXT_PUBLIC_DEMO_MODE=1 npm run dev:admin` (port 3001), sign in as **Admin Utama** in demo mode.
- [ ] Capture each route at 1280px wide in Chrome; save PNGs.
- [ ] Confirm every `image` path in `tutorial.ts` has a file.
- [ ] Commit: `feat(admin): add demo-mode screenshots for Panduan`

### Task 5: Verify and ship

- [ ] `npm run typecheck --workspace web/admin` and `npm run generate --workspace web/admin` pass.
- [ ] In Chrome (demo mode): `/panduan` loads, TOC links jump, images render, layout ok at 1280px and 820px.
- [ ] Push `feature/admin-tutorial`, open PR into `dev`.
