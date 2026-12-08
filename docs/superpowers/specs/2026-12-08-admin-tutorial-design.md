# Admin Tutorial Page (Panduan) — Design

**Date:** 2026-12-08
**Status:** Approved (approach A)
**Branch:** `feature/admin-tutorial` → PR into `dev`

## Problem

The editorial portal has nine working screens and three roles, but nothing
inside it explains what each screen is for or why an answer ended up as
"Tanpa Sumber", "Ditolak" or "Kurasi". New editors and reviewers learn it from
an engineer, which contradicts Admin UX §1 ("do all of the above without asking
an engineer for anything").

## Goal

One page, `/panduan`, inside the admin portal that lets a non-technical member
of the editorial team:

1. understand how a seeker's question becomes an answer, in plain Indonesian;
2. know what every admin screen is for and how to use it;
3. know which role can do what;
4. follow a suggested weekly routine.

## Non-goals

- Contextual "?" links on each admin page (approach C) — possible follow-up.
- Any backend or API change. The page is static.
- Seeker-app help. This is for admin users only.

## Decisions

| Decision | Choice |
|---|---|
| Content scope | How to use each menu **and** a non-technical explanation of the answer pipeline |
| Images | Screenshots taken from the admin in demo mode (`NUXT_PUBLIC_DEMO_MODE=1`, fixture data — no real seeker data) |
| Role handling | Every section is visible to every role; sections carry a role chip (e.g. "Editor & Admin Utama", "Khusus Admin Utama") |
| Layout | Single long page with a sticky table of contents and anchor links (approach A) |
| Word limit stated | **25–350 words**, matching `web/shared/src/word-count.ts` and `backend/services/text.py` as shipped in Wave 9 (PRD/AGENTS.md still say 250; the tutorial follows the product's actual behaviour) |

## Placement and access

- Route: `web/admin/pages/panduan.vue`, using the default layout.
- Sidebar: new last item **Panduan**, shown to all roles, label in `locales/id.json` (`nav.guide`).
- Protected by the existing global auth middleware like every other admin page.

## Content structure

Sections, each with an anchor id:

1. `mulai` — **Mulai di sini**: what Tanya Iman is, what the portal is for, the three roles and their permissions (table).
2. `alur` — **Perjalanan sebuah pertanyaan**: numbered step cards (HTML/CSS, no image): crisis check → hourly limit → classification & topic → curated answer? → search the five approved sites → compose → five rule checks (one repair attempt) → answer. Each exit is mapped to the "Hasil" label seen in admin: Krisis, Emosional, Ditolak, Kurasi, Tanpa Sumber, Dijawab, Gagal.
3. One section per menu — `beranda`, `pertanyaan` (list + detail), `topik`, `editor`, `serupa`, `kekosongan`, `tinjauan`, `pengaturan`. Each has: role chip, screenshot, "Untuk apa", steps, and a "Perhatikan" callout. Key callouts:
   - Editor: publishing replaces the AI answer for that topic immediately; drafts are never shown to seekers; no free-text URLs.
   - Kekosongan: "Sudah ditulis" only clears after the next ingestion confirms the material exists.
   - Tinjauan: crisis and emotional records are sensitive and must not leave the portal.
   - Pengaturan: changing the similarity threshold changes what the assistant will answer; the emotional-support contact must be a real, approved number — never a placeholder.
4. `rutinitas` — **Rutinitas yang disarankan**: weekly flow Beranda → Kekosongan → Serupa → write curated answers → Tinjauan.
5. `istilah` — **Istilah**: short glossary (kurasi, kekosongan, kluster, ambang kemiripan, validator, materi/korpus).

## Implementation

- `web/admin/content/tutorial.ts` — typed, structured content (sections, steps, callouts, roles, screenshot path + alt). Text lives here, not in the template.
- `web/admin/pages/panduan.vue` — renders the content: `PageHeader`, sticky TOC (desktop `lg:`), sections with `scroll-margin-top`, existing `StatusChip` for role chips, existing semantic colour tokens only (Admin UX §4.2).
- `web/admin/public/tutorial/*.png` — screenshots, compressed, each with alt text; images lazy-loaded.
- `web/admin/scripts/capture-tutorial-screenshots.mjs` regenerates the screenshots: it drives headless Chrome over the DevTools protocol (no new dependency), signs in through the demo session as Admin Utama, and captures each route at 1280×800. Usage is documented at the top of the script and of `content/tutorial.ts`.

## Screenshots

Captured from demo mode at desktop width (1280px) for: Beranda, Pertanyaan, Detail Pertanyaan, Topik, Editor Jawaban, Pertanyaan Serupa, Kekosongan Materi, Antrean Tinjauan, Pengaturan. Demo fixtures only — no production data in the repository.

## Error handling

Static content; the only runtime risk is a missing image. Images have alt text and fixed aspect boxes so a missing file does not break layout.

## Testing

- `npm run typecheck --workspace web/admin` and `npm run generate --workspace web/admin` pass.
- Manual check in Chrome at desktop and tablet widths: TOC links jump to sections, images load, role chips correct.
- No unit-test framework is added to the admin app for a static content page.
