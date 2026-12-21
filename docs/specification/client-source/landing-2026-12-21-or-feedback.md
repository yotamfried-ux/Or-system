# Landing V5 — Or's mobile review (2026-12-21)

Source: Or's written summary after reviewing the live landing on a phone, plus 9 annotated screenshots and a screen
recording of the PRIVATE/SHARED flip. Goal: apply the fixes while keeping the existing V5 quality baseline (V1 §29).

| # | Or's note | Change | Where |
|---|-----------|--------|-------|
| 1 | Hero photo fills the whole first screen | Mobile photo 4/5.1 → 4/3.7; desktop stage capped at `clamp(520px, 72vh, 680px)`. Primary CTA bottom is 568–648px at 320–1920 widths (measured). | `landing-v5.css` |
| 2 | Long confusing paragraph under the headline | Removed; first screen is headline + two actions. Headline kept ("זה לא בגללך", which Or wants to keep). | `sections.tsx` |
| 3 | Gender-neutral voice, "לבדיקת התאמה" instead of "בואי נדבר" | Hero and fit CTAs, myths, quiz heading/options, FAQ filter, app-peek sample message and a SHARED bullet rewritten in plural/infinitive. | `sections.tsx`, `quiz.tsx`, `data.ts`, `faq.tsx`, `app-peek.tsx`, `tracks.tsx` |
| 4 | Myths: show only the myth, reveal the truth on tap | Native `<details>` accordion (keyboard + screen-reader accessible), "האמת" tag, short reveal animation (off with reduced motion). | `sections.tsx` |
| 5 | "אני מבוגרת מדי" | → "אני כבר לא בגיל להתחיל."; myth 1 → "משקולות זה רק בשביל להתנפח." | `sections.tsx` |
| 6 | Strike-through on the myths reads as a rendering glitch | Removed; an opened myth is dimmed next to its truth. | `landing-v5.css` |
| 7 | "+10 שנות ניסיון / 1:1" boxes don't work | Replaced by a dark three-principle strip (מתחילים מהבסיס / טכניקה לפני משקל / ליווי צמוד). "10+" stays on the photo badge. | `sections.tsx`, `landing-v5.css` |
| 8 | ONLINE card panel too big; prefer a generated image, not Or's photo | Card media 4/3.45 → 16/10 on all cards; ONLINE uses an inline SVG illustration in the page palette (phone with workout rows, video, dumbbell). Only the exact brand lime `#d8e95e` is used — a pale lime tint failed the palette gate (`tests/tools/color-audit.mjs`) in the first deploy and was replaced with the blue-grey canvas tones. | `tracks.tsx` |
| 9 | Remove the grey paragraph in the cards | Removed on all three cards; bullets only. | `tracks.tsx` |
| 10 | Flip glitch (mirrored, narrow text mid-turn) and a large empty band on the back | Each face's `visibility` switches exactly at the half-turn, so a browser that ignores `backface-visibility` for composited children (iOS WebKit) cannot paint the mirrored side. Back content is grouped in the centre, with larger bullets and a short "starts with a fit chat" note. | `landing-v5.css`, `tracks.tsx` |
| 11 | Fit list: checks and text run off the card edge | Root cause: `.v5-lp-fit ul { padding: 0 }` overrode the card padding (higher specificity). Fixed with `.v5-lp-fit .v5-lp-fit__yes`. | `landing-v5.css` |
| 12 | Quiz too tall | Chips 44→40px high (still above the 24px target-size minimum), smaller legend/gaps/padding. | `landing-v5.css` |
| 13 | Remove FAQ quick-question chips; show 3 questions + "עוד שאלות" | Chips removed (empty text box with placeholder + send). First 3 questions shown; `עוד שאלות (6)` toggles the rest (`aria-expanded`/`aria-controls`). A category filter shows its whole group. | `faq.tsx`, `data.ts` |
| 14 | Sticky header is semi-transparent | Opaque white, no backdrop blur. | `landing-v5.css` |

## Not done — needs Or's input (nothing invented)

- **Testimonials**: repo rule forbids invented quotes; the drafted section stays off (`TESTIMONIALS_APPROVED = false`) until Or supplies 2–3 real quotes with name (or initials), result and permission.
- **Location of the frontal training** (city / gym): not in any client material.
- **Price anchor ("החל מ־₪X")**: no approved price; the E2E still asserts no `₪` on the page until Or provides one.

## Evidence (this change, local Next dev server, Chromium)

- Before/after screenshots at 390 and 1440 for hero, myths, about, tracks (front, mid-flip, back), fit, quiz, FAQ.
- No horizontal overflow at 320/375/390/430/768/1024/1440/1920.
- axe (wcag2a/aa, 21aa, 22aa) on `main`, myth and FAQ expanded: 0 violations at 390 and 1440.
- `npm test` (88 passed), `npm run typecheck`, `npm run check:inventory`, `npm run test:review` (11 passed), `npm run build`: PASS.
- `tests/e2e/landing-dec12.spec.ts` updated (myth accordion, neutral wording, opaque header, 3+more FAQ, face visibility after flip). It needs the DB-backed stack and runs in the Cloud Build FULL tier before deploy; not run locally (NOT TESTED here).
- Real-device iOS check of the flip: NOT TESTED here (no device); to be confirmed on Or's phone after deploy.
