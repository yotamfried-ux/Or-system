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

## Follow-up visual pass (same day, after the first release)

Reported on desktop: in "למי זה מתאים" and the questionnaire, the side heading drifted down while scrolling. A full audit
of the landing for the same class of issue (layout symmetry, motion and transitions) followed.

| Finding | Cause | Fix |
|---------|-------|-----|
| Side heading of fit / quiz / FAQ moves down while scrolling (≥ 1024px) | `position: sticky; top: 130px` on the three heads | Removed; heads sit at the top of their row like every other section head. E2E asserts they are not sticky. |
| "הגישה שלי" section ~1008px tall at 1440 (taller than the screen), text floating in an empty column | The photo's intrinsic height set the row height | Photo is absolutely positioned inside its column; section height `clamp(480px, 66vh, 600px)` → 594px. |
| Closing section 864px tall at 1440 | Same | Same; `clamp(540px, 70vh, 640px)` → 630px. |
| ONLINE card ends with a floating underlined link while PRIVATE/SHARED end with two stacked buttons | Different action markup | The comparison is a secondary button, so all three cards end with the same two-button stack. |

Audit evidence (local preview, Chromium, real motion): sticky section heads at 1024/1440/1920: 3 → 0. Left/right gutters
equal for every section at 390/768/1024/1440/1920. No clipped text except screen-reader-only labels. Every header-nav
anchor lands with its H2 below the sticky header. CLS while scrolling the whole page: 0.001–0.009. States captured:
myth open, FAQ "more", mobile menu, comparison modal (390 and 1440), PRIVATE flip at 150/250/700ms (front until the
half-turn, back after, nothing mirrored).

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

## Round 3 — motion, hero blend, compact tracks, quiz accordion (2026-12-21, evening)

Requested by Yotam (reference site for motion: a Framer fitness template; screenshots from iPhone and Android).

| Request | Change |
|---|---|
| Upgrade animations, in the spirit of the reference | `motion.tsx` `<Words>` splits headings into words. Hero headline sharpens in word by word. Section headings reveal from blur when the section enters, and the about-highlight draws in. Lists and card rows stagger in. Photos open from an inset clip. Scroll-linked hero zoom, copy lift and photo parallax run where scroll timelines are supported. All of it is transform/opacity/filter/clip-path only, scoped to `.v5-armed` (JS on) and off under `prefers-reduced-motion`. |
| First photo should blend with its background | The desktop hero fade ran toward the card's outer edge and left a hard seam beside the headline. It now melts into the copy side, with a soft vignette on the other edges. |
| "10+" badge not symmetric | Explicit line break and `nowrap`: the pill hugs its two lines, with 14px/10px padding on each side. |
| Section title and track cards in one screen (phone and desktop) | Shorter media panels (2.35:1 on phones, 16:8.2 on desktop), a tighter text rhythm, 46px buttons, and a compact flip-card back (it sets the shared card height). On desktop the title and sub-line sit side by side. Measured at 412×800 and 1440×900: the title plus a whole card fit. |
| Panels touching on mobile | One vertical rhythm: every block in `<main>` is separated by `--lp-stack` (14px on phones, matching the side gutter, up to 32px on desktop). Measured equal at 360/390/768/1024/1440. |
| Questionnaire as an accordion | All 4 questions are listed and one shows its answers at a time. Answering opens the next unanswered question. A closed answered question shows its answer. `aria-expanded`/`aria-controls`, and closed panels are `inert`. The E2E opens each question before answering. |
| Closing section in one phone screen | The portrait becomes a band on phones. The headline starts below the chin. |
| Or's face never cut | Every photo of Or was checked at 360/390/430/768/1024/1440/1920. The closing band and the private-track panel were re-framed on her face (hair to chin). |

Not done yet: track images without people for the online and private tracks. Prompts were sent to Yotam, who will generate them; the shared-track photo stays as is.
Evidence (local preview, this revision):
- No horizontal overflow at 320–1920.
- axe: 0 violations at 390 and 1440.
- Colour-audit logic: 0 violations at 390/1440, closed and open.
- CLS: 0.0009 at 1440 and 0 at 390, with motion on.
- Checks: `npm test` 88 passed, `typecheck`, `test:review` 11/0, `check:inventory` and `build` all pass.
- The landing E2E runs in the deploy pipeline.

### Round 3b — track images (no people)
Yotam generated two images from the prompts. They are in the same dark-loft still-life series as the shared-track photo, with no people.
- `online.webp` replaces the SVG illustration.
- `private.webp` replaces Or's portrait.
- Both are cropped to 2:1 around the equipment and are 1200px wide.

Also fixed: the "הכי נבחר" pill stretched across the online image. One rule set `left` and a later one set the inline-start side, so the pill now hugs its text.
Checks: axe 0 at 390/1440, colour-audit logic 0, typecheck/test/build pass.

### Round 3c — deploy gate fix (scroll-linked motion)
The first deploy of round 3 (runs 50876503972 / 50877639906) did not reach production. The browser jobs hit their 15-minute limit:
- `a11y.spec.ts` and `scripts/verify/*` wait for `document.getAnimations()` with finite iterations to finish.
- A CSS scroll-timeline animation (`animation-timeline: view()`) never finishes, so the wait never returned.
- Production stayed on the previous revision.

Fix: the hero zoom/lift and the photo parallax are now driven by `chrome.tsx`.
- On a rAF-throttled scroll it writes `--v5-exit` / `--v5-cover`, which the CSS uses for the same visual effect.
- No scroll-timeline animations remain.
- The effect is skipped entirely under reduced motion.

Reproduced the tests' exact wait locally without reduced motion. It settles in about 2.3 s at 320/390/1024/1440, with 0 scroll-timeline animations, 0 overflow and axe 0.

## Round 3d — deploy smoke fix (2026-12-21)

- Deploy of PR #80 passed every verification job but the production smoke check (`/` must contain the contiguous headline text) failed because the hero `<h1>` was split into per-word spans. Traffic stayed on the previous revision (no user impact).
- Fix: the hero headline is a single continuous text run again and animates as one block (same easing/timing); section `<h2>` word reveals are unchanged. Verified locally: both smoke strings present in server HTML; animations settle in ~2.4s at 320/390/1024/1440; axe 0 violations; CLS 0.

## Round 3e — iPhone Safari engine in the deploy gate (2026-12-21)

- Added Playwright project `iphone-safari` (WebKit, iPhone 15 profile) to the deploy E2E jobs, scoped to the public landing specs (`landing-dec12`, `landing-motion`).
- New `landing-motion.spec.ts` runs with motion ON on all projects: hero headline settles opaque and stays contiguous, the PRIVATE card's back face is what is painted after the flip (hit-test), heading words finish revealing, no horizontal overflow.
- Local evidence (Chromium only; WebKit download is blocked in the agent sandbox): 14 device profiles from iPhone SE to Galaxy Tab S9 — no overflow, flip and quiz work by tap, 0 console errors. WebKit evidence comes from the deploy run.

## Round 4 — motion layer v2 (Yotam 2026-12-21: "a very, very high level")

Studied the reference (momentus) in a browser. Its techniques: scroll-scrubbed scale-in of images and card frames (0.9→1), spring pops of cards, word blur reveals, copy following headings, count-up numbers. Applied to OR:
- Sections settle into place while entering (scale .955→1 and a 34px lift, scrubbed by scroll). The transform exists only while a section is entering.
- Cards and list items pop on a sampled damped spring (`linear()`, ~8% overshoot); opacity stays on ease-out. Track cards don't blur, because a filter flattens 3D flips on iOS Safari.
- The kicker's lime dash draws in, and the lead and sub copy follow the heading.
- The "10+" badge pops onto the photo and counts 0→10. Digits are tabular and padded with a figure space, so the width is constant; server HTML stays "10+".
- Timeline steps land at the reading line: the number springs up with a lime ring, and a lime rule fills along the card's base.
- Pointer devices get a light sheen across the primary and accent buttons on hover.
- Reduced motion: none of the above. 0 running animations measured; badge reads "10+".

Evidence (local preview, Chromium):
- Settle in ~2.4–2.7s at 320/390/1024/1440, with no overflow.
- axe found 0 violations at 390 and 1440.
- CLS was 0.0000 at 1440 and 0.0001 at 390.
- The motion-on spec passes on Pixel 7, desktop and iPhone-sized profiles.
- Filmstrips were reviewed for about, timeline and tracks.

## Round 4b — WebKit gate caught two issues in motion v2 (2026-12-21)

The deploy of #83 was blocked by the new `iphone-safari` project (production stayed on the previous revision):
1. Motion-on spec: an element never became "stable" on WebKit. Cause: the section scrub read the transformed rect it was about to change, and WebKit scroll anchoring followed the moving box. Each anchoring adjustment scrolled the page, and the new scroll position moved the box again: a loop. Fix: the scrub measures the layout position (offsetTop chain), and `overflow-anchor: none` is set on the landing and on scrubbing sections.
2. Questionnaire (reduced motion): a tap landing just as the next question auto-opened toggled it closed again. Fix: a tap within 600 ms of an auto-open keeps the question open. This guards real visitors as well as the test.
Local (Chromium): both specs pass on three profiles; settle ~2.4–2.7s; axe 0; CLS 0.0000/0.0001.

## Round 5 — Or's photos as shot; hero hover hairline (Yotam 2026-12-21)

Yotam: Or's photos looked "played with", AI-like and slightly blurry; use the originals. Also: hovering the first photo showed a strange line.
- Cause, photos: the V5 images (extracted from the design preview's data URIs) were small (≤960 px) and heavily smoothed, so skin texture and freckles were gone. On top of that the page enlarged them: the depth effect held a permanent 1.1× upscale, the hero intro added blur and darkening, entry and hover zooms added more, and the motivation photo had an extra contrast filter.
- Fix, photos:
  - Hero, about, motivation, closing and the avatars are re-exported from `landing-2026-12-12/originals` (1365×2048 / 2048×1365). They are JPEG q88 with 4:4:4 chroma and responsive `srcset` sizes (720/1080/1365; about 800/1200/1800; avatar 320).
  - JPEG was chosen because WebP at comparable sizes still smoothed the skin.
  - There is no zoom, blur, brightness or contrast effect on Or's photos. They open with the clip-path reveal only.
  - Framing is unchanged (same full frames and object-position). Faces were checked at 360–1920.
- Cause, hairline: the hero stage is a `.v5-photo-reveal`, and its 1.03 hover zoom exposed the photo's edge against the dark card.
- Fix, hairline: there is no hover zoom, and the fade overlay overlaps the stage edge by 1 px. Measured: hover changes 9 of ~600k pixels in the hero and the image has no transform.
- Checks: motion spec passes on 3 profiles; settle ~2.6s; axe 0; CLS 0.0000; no element instability.
