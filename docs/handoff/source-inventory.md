# Source-of-Truth Inventory

## 1. Authoritative Design & Branding
- `design/references/or-momentus-2026-12-11.html` — Or's authoritative HTML visual reference (sanitized; Gemini host scripts/tokens removed). Palette: `#F5F5F5` bg, `#222222` primary, `#DCE8F8` secondary, `#D8E95E` accent, `#1A1A1A` text; Heebo + Inter; RTL.
- `public/or/logo.png` — Original client logo (18,172 bytes).
- `public/or/hero-squat.jpg`, `public/or/hero-squat.webp` — Authorized photograph of Or.
- `public/temp-imagery/*` — Temporary imagery (must be documented in asset manifest; never generate fictional photos of Or).

## 2. Specifications & Traceability
- `docs/specification/original.md` — Extracted copy of Or's original Google Doc specification/review.
- `docs/specification/V1.md` — Canonical V1 specification (see §27 for `OR-P1-01`–`OR-P1-10`).
- `docs/specification/requirements-traceability.md` — Traceability matrix (extend in place for atomic source coverage).
- `docs/frontend/or-feedback-dec-2026.md` — Prior client feedback.

## 3. Eight Professional Content Files (Verbatim Hebrew)
All 7 text/markdown sources are in `docs/specification/client-source/`, and the 8th (logo) is at `public/or/logo.png`:
1. `docs/specification/client-source/plans-and-packages-v2.md` *(from `מסלולים וחבילות — אונליין ופרונטלי V2.docx`)*
2. `docs/specification/client-source/onboarding-questionnaire.md` *(from `שאלון פתיחה וקליטת מתאמן חדש.docx`)*
3. `docs/specification/client-source/welcome-messages-v2.md` *(from `הודעות פתיחה ולוגיקת קפיצה באפליקציה — V2.docx`)*
4. `docs/specification/client-source/updated-terms.md` *(from `תקנון אימון והתחייבות הדדית - מעודכן_.docx`)*
5. `docs/specification/client-source/measurement-guide.md` *(from `מדריך ומעקב לקיחת מדדים ותמונות התקדמות.docx`)*
6. `docs/specification/client-source/check-in-specification.md` *(from `מפרט שאלוני צ_ק-אין (חודשי ושבועי).md`)*
7. `docs/specification/client-source/feature-specification-part-3.md` *(from `מפרט פיצ_רים למערכת ולאפליקציה (חלק 3).md`)*
8. `public/or/logo.png` *(from `לוגו.png`)*

## 4. Infrastructure & Security
- `INFRASTRUCTURE.md`
- `docs/infrastructure/manifest.json`
- `docs/architecture/backend.md`
- `docs/architecture/verification.md`
- `docs/security/env-inventory.md`
- `docs/handoff/security-review.md`
