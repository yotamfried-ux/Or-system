# Daybreak iteration 1: independent design review (2026-12-02)

The reviewer did not build Daybreak. This is expert critique with n=0 users. The evidence is 12 full-page Playwright PNGs (`{screen}-{390,1440}.png` in this folder) of the real app on synthetic data, plus `capture.json` (0px overflow on all 12). The frozen rubrics come from [frozen-plan.md](../../evaluation/frozen-plan.md). Fixed bars appearing mid-page and the "N" dev badge are capture artifacts and were ignored.

Motion, focus, axe, screen reader, contrast measurement and error/offline states cannot be judged from static PNGs. Those domains are scored on visible evidence only, are capped near 5/10 and marked **NOT TESTED**. They get no free points.

**Main caveat:** `3-program-builder-{390,1440}` show a default English Next.js 404 inside the coach shell, so the builder was **not reviewable**. Root cause, from reading `tests/tools/capture-core.mjs:38`: the capture clicks the first `a[href^='/coach/programs/']` that isn't "חדשה". That link is the in-app tab "מאגר תרגילים" (`/coach/programs/exercises`, from `programs/page.tsx:26`), which resolves to `[id]` and 404s. So this is a capture bug **and** a real broken navigation link in the product.

**Override:** a hard failure is open (§2: broken navigation, which violates the benchmark contract §3 gate "zero broken navigation"). Per the frozen plan it overrides every score, so all totals below are **diagnostic only** until the link is fixed and the builder is re-captured, as was done for Petal in the directions review. `/coach/programs/new` is handled by `[id]/page.tsx` (`isNew`), so program creation is unseen, not shown to be broken.

## 1. Scores: Daybreak set as a whole

### Rubric A: EOS product experience
| Domain (weight) | /10 | Pts | Evidence |
|---|---:|---:|---|
| Audience fit and differentiation (15) | 7 | 10.5 | Strengths: Hebrew-native, warm and bright. `4-trainee-home-390` week path labels rest days "מנוחה" with "ימים בלי אימון הם ימי מנוחה, והם חלק מהתוכנית" (safe adherence). Weakness: the coach screens (`1-coach-dashboard-1440`, `2-clients-1440`) read as competent generic SaaS, with little that is specific to Or. |
| Content clarity and trust (20) | 7 | 14.0 | Strengths: the queue in `1-coach-dashboard-1440` reads "1 · ⚠ דחוף · דיווח כאב: …" in red words. `5-active-workout` uses "בוצע?" and "אפשר לעצור באמצע. אימון חלקי נשמר ונספר כחלקי". `6-landing` says "המחיר נמסר בשיחת ההיכרות" (no fabricated price). Against: bracketed placeholder copy in the landing lede and about text. Every exercise is prefilled at 57.5 kg, and the drop set note "הורדה של 20% בכל סבב" sits next to 57.5/57.5/57.5 (`5-active-workout-1440`, לחיצת רגליים). "נשמר" + cloud doesn't say whether it is local or server-confirmed (the DS rule requires different words). Dates are inconsistent: "2026-12-01" on `4-trainee-home` vs "30.11.2026" on `2-clients`. |
| Task and information architecture (20) | 6 | 12.0 | Strengths: numbered priority queue with inline actions (`1-coach-dashboard-1440`). Filter chips with counts "הכול 6 / דורשות טיפול 2 / מסגרת מסתיימת 2 / לא פעילות 0" (`2-clients-1440`). Trainee top tabs at 1440, bottom bar at 390. Against: the builder is unseen, and the "מאגר תרגילים" link 404s. `6-landing-390` header has only the CTA: no menu and no "כניסה למתאמנות". The workout page at 1440 has no active nav tab. |
| Visual hierarchy and brand expression (10) | 7 | 7.0 | Strengths: serif greeting, then KPI tiles (urgent / schedule / progress tied one-to-one to the red / sky / lilac tokens), then queue (`1-coach-dashboard-1440`). Only the current set is sun-yellow (`5-active-workout`). Against: two dark filled primaries ("שיבוץ אימון" and "לצפייה בדיווח") break "one primary per screen". |
| Interaction and motion (10) | 5 | 5.0 | Static evidence only: docked timer "02:00 · מנוחה · מתוכנן 02:00" with הפעלה/reset, active-set highlight, progress "0/13 סטים". Motion, focus and press states **NOT TESTED**. |
| Accessibility and localization (15) | 7 | 10.5 | Strengths: 0 overflow at 390 on all screens (`capture.json`). Every chip has icon + words (`2-clients-390`). Set controls look ≥44px. RTL and bidi are correct in tables ("Premium ליווי", "1/3 אימונים"). Against: the 404 page is English with broken bidi (".This page could not be found"), and the 13px grey meta is small. Axe, keyboard and screen reader **NOT TESTED**. |
| Resilience and recovery (5) | 3.5 | 1.75 | Strengths: partial-finish copy and a save indicator. Against: no error, offline or conflict state captured, and the only failure state seen is an unbranded default 404 with no route back. |
| Lifecycle and measurement (5) | 3 | 1.5 | "איך מתחילות" 3-step onboarding and "מחכה לך: שאלון מעקב" (`4-trainee-home`). Analytics and consent **NOT TESTED**. |
| **Total A** | | **62.25** | Target 95: gap 32.75 |

### Rubric B: OR visual excellence
| Domain (weight) | /10 | Pts | Evidence |
|---|---:|---:|---|
| Fit to Or's taste (20) | 7 | 14.0 | Strengths: light canvas #F7F6F2, banana sun CTA, sky/lilac service cards, plum premium card, serif titles and a functional ring. These echo OR-R01/R02/R03 without copying. Against: no human photography anywhere (`6-landing` dashed "מקום לתמונה של אור"). The app screens are mostly beige and white, with colour confined to 4 KPI tiles. Less joyful than BM12's lime card and photo cards. |
| Composition (15) | 6 | 9.0 | Strength: the coach desktop is balanced at the top. Against: the left half under "היום" is empty (`1-coach-dashboard-1440`). `5-active-workout-1440` is a ~630px mobile column floating in 1440. `4-trainee-home-1440` leaves the column under the hero empty. The `6-landing-1440` hero arcs are hard-clipped at the bottom, and the sections below are hairline-separated blocks of equal weight (monotone rhythm, large dead gaps). |
| Originality and brand identity (15) | 7 | 10.5 | Strengths: the daybreak arc carries meaning (אור = light). Today's day is a rising sun on the week horizon (`4-trainee-home-390`), and the wordmark arc is original; the borrowed petal/pill/lime card is gone. Against: the execution is thin. The hero arcs are generic concentric circles. The `4-trainee-home` hero half-disc is cut by a hard horizontal edge that reads as a rendering bug, not a horizon. |
| Usability (15) | 7.5 | 11.25 | Strengths: the best workout controls so far (large kg/reps fields, worded done button, previous values per exercise, superset/drop set rails). The clients table is scannable. Against: the builder is unseen. Mobile client cards stack 4 meta rows each (`2-clients-390`, about 220px per client). |
| Typography (10) | 6.5 | 6.5 | Strengths: big Hebrew display H1 on `6-landing` with a clear scale step to the lede. Against: the Hebrew serif's low stroke contrast reads as a heavy sans, so the editorial contrast promised by OR-R03 is weak. Latin "Basic/Premium" is set in an obvious Latin serif inside Hebrew titles. The 13px grey meta is dense. |
| Interaction quality (10) | 5 | 5.0 | **NOT TESTED** (static). The visible states are coherent: current set, done, timer. |
| Responsiveness (5) | 7 | 3.5 | Strength: 0 overflow on 12/12. Against: the trainee desktop has real top tabs, but the workout at 1440 is not adapted, and the landing at 390 has no navigation. |
| Accessibility (5) | 6 | 3.0 | Words + icons everywhere, red + ⚠ + words for pain. The contrast table in the DS is computed, not measured on render. Axe **NOT TESTED**. |
| Visual consistency (5) | 7 | 3.5 | Strength: tokens, radii and pill language are consistent across app and landing. Against: the 404 is white and off-system. Two date formats. Yellow-amber also appears on "ציון נמוך בשאלון" (`2-clients`), diluting "sun = now". |
| **Total B** | | **66.25** | Target 95: gap 28.75 |

### Per-screen verdicts (single biggest weakness)
| Screen | Verdict | Biggest weakness |
|---|---|---|
| 1 coach dashboard | Clear, safe triage desk; best screen operationally | Empty lower-left half at 1440 and two competing dark primaries |
| 2 clients | Scannable table, honest worded chips, counted filters | No at-a-glance weekly adherence (BM01 shows per-day dots); "1/3 אימונים" is text only; long mobile cards |
| 3 program builder | **Not reviewable**: 404 | Broken "מאגר תרגילים" link, plus an English, unbranded 404 page |
| 4 trainee home | Warm, calm, signature used with meaning (sun = today, rest = word) | Hero arc is clipped by a hard edge that looks like a bug; 1440 right column under hero empty |
| 5 active workout | Strongest usability: one yellow current set, worded done, timer with start/reset | Desktop is a stretched phone column. Suspect data: all weights 57.5, drop set doesn't drop. "נשמר" is ambiguous |
| 6 landing | Original, on-palette, honest pricing stance | Placeholder photo and bracketed copy leave the hero unfinished; clipped arcs; flat section rhythm; no mobile nav |

## 2. Hard-fail check (screenshots plus source read; unverifiable = NOT TESTED, never PASS)
| Clause | Result |
|---|---|
| Critical task cannot be completed / zero broken navigation (contract §3) | **OPEN / FAIL (broken navigation)**: the "מאגר תרגילים" tab links to `/coach/programs/exercises` → 404 (`3-program-builder-*`). Builder completion itself is **NOT TESTED** (not captured). `/coach/programs/new` resolves in source (`isNew`), so the frozen "critical task" clause is not shown to fail. |
| Incorrect/lost/duplicate data | **RISK, NOT VERIFIED**: the drop set prescribes −20% per round but is prefilled 57.5/57.5/57.5. Squat, row, hip extension and leg press are all 57.5 kg, and the drop set's "previous" record shows no drop. Likely a seed/prefill defect. Must be checked against the oracle. |
| Unauthorized exposure | NOT TESTED |
| Axe critical/serious, keyboard trap | NOT TESTED |
| Safety: urgency by colour alone / yellow behind medical | Pain is visually OK: red + ⚠ + words, its own "דחוף לטיפול" tile, never inside a sun tile. **RISK**: "ציון נמוך בשאלון" sits on a yellow-amber chip (`2-clients-*`). If the follow-up questionnaire contains health or pain items, that is yellow behind medical content; make the chip neutral or urgent. |
| False claim / fabricated price, testimonial, credential | No price, testimonial or credential. Plan terms match V1 §46 (freeze for Premium only). **RISK at publication**: specific response times ("מענה באותו יום עבודה" / "תוך יומיים") are not specified in V1 ("לפי חבילה"), and the handle "@ortraining.review" and "תל אביב והסביבה" are unverified. The page footer labels them as sample content, which is acceptable in review, but they must not ship. |
| Simulated success without server confirmation | **NOT VERIFIED**: workout "נשמר" doesn't distinguish local from server. No form-success state captured. |
| Production-sensitive action without authorization | NOT TESTED |

## 3. Landing comparison: matched Rubric B dimensions (taste 20, composition 15, originality 15, typography 10, consistency 5 = 65)
| Page | Taste | Comp. | Orig. | Typo. | Cons. | /65 |
|---|---:|---:|---:|---:|---:|---:|
| BM12 Momentus (`BM12a/b-restyled-1440`, `-390`) | 9 | 7 | 5 | 6 | 8 | **46.0** |
| BM07 FORM (`BM07a-restyled-1440`, `-390`) | 6 | 7 | 7 | 8 | 7 | **44.5** |
| Daybreak landing (`6-landing-1440/390`) | 7 | 6 | 7 | 7 | 8 | **44.5** |

Notes on each score:
- **Momentus:** Inter, dark pill nav, photo cards and lime card. Composition held back by an empty hero at capture and the Temlis overlay. Originality 5 because it is a resold template.
- **FORM:** full-bleed photography and a condensed serif display with tracked caps (strongest typography). Black Friday bar and price clutter the hero. Athletic mood, not bright and calm.
- **Daybreak:** palette and arc on-brief; serif scale is good. Composition held back by the placeholder photo, clipped arcs and flat section rhythm.

Caveats:
- The previous review used responsiveness, not consistency, as the 5-point domain. On that older set, Daybreak = 44.0 (responsiveness 7), still below the old Momentus 46.5.
- Momentus's taste score is circular, because it is Or's own reference.
- The references were captured on the first viewport only, in promo states.
- Daybreak is judged with a dashed photo placeholder and synthetic bracketed copy. Or's real photography would plausibly add +1–2 taste and +1 composition (about +3.5–5.5 points), but that is a projection, not evidence.
- **Daybreak does not lead the best reference.** It trails Momentus by 1.5 and ties FORM. The ≥10-point lead target is not met.

## 4. Is Daybreak materially better than the three studies?
**Visually, modestly yes. As a product experience, no.** These numbers are provisional under the open hard-fail override.
- **Rubric B:** 66.25 vs Tempo 61.5, Petal 58.5, Daybook 58.5, so +4.75 over the best study. The gain comes from originality (petal copy removed), workout usability and consistency.
- **Rubric A:** 62.25 vs Tempo 64.0, Daybook 60.5, Petal 59.0, so −1.75 vs Tempo. The builder 404, unverified save state and suspect drop-set data cost more than the polish gained.
- **Landing:** 44.5 on the matched set, vs Petal 42.0 on the old set. A small gain, still below Momentus.

Both rubrics remain about 30 points from 95. This is a better-crafted base, not a step change.

## 5. Ten highest-impact changes toward 95 (ordered by expected gain)
`[ENG]` = engineering can do it now. `[OR]` = needs Or's real assets or decisions. #1 leads despite #3's larger point estimate, because the hard-fail override outranks points. Point gains overlap, so they are not additive.
1. **[ENG] Builder and navigation (≈ A +4, B +2; clears the open fail).**
   - Add the `/coach/programs/exercises` route, or fix the tab link.
   - Fix `capture-core.mjs:38` to select a program row.
   - Re-capture the builder at 390 and 1440.
   - Replace the default 404 with a Hebrew RTL on-system page with a route back.
2. **[OR] Real photography (≈ B +5, landing +4–5, A +1).** Rights-cleared photos of Or in the `6-landing` hero arc and the "נעים להכיר" section, with a smaller portrait in the trainee hero card. This is the single largest taste and composition lever, and engineering cannot substitute it.
3. **[ENG] Run and record the NOT TESTED evidence (≈ A +4, B +4).** Axe with 0 critical or serious, keyboard and focus script, reduced motion, the 320–1920 sweep, and a short video of the ring, timer and set-done transitions. Interaction (10+10) and accessibility (15+5) are capped until this exists.
4. **[ENG] `5-active-workout` at desktop and data truth (≈ A +3, B +3).**
   - At 1440, use two columns: the exercise list, plus a sticky side panel with the timer ring, set progress and Or's note.
   - Mark the active nav tab.
   - Compute drop-set prefill from the rule (57.5 → 46 → 37) and use realistic per-exercise weights in the seed.
   - Split "נשמר במכשיר" from "נשמר בשרת" per the DS rule.
5. **[OR] Approved copy (≈ A +3, B +1).** Replace every bracketed placeholder (lede, about, credentials), and confirm or remove the specific response times, location and handle on the plan and contact blocks.
6. **[ENG] `1-coach-dashboard` (≈ A +1.5, B +2).**
   - Keep one filled primary ("שיבוץ אימון"); make "לצפייה בדיווח" a strong secondary.
   - Fill the empty left column with a week horizon of sessions (the signature, sky = schedule).
   - Make the KPI tiles link to their filtered lists.
7. **[ENG] `6-landing` composition and mobile IA (≈ B +2, A +1).**
   - Stop clipping the hero arcs.
   - Alternate full-bleed bands (sky for services, plum for plans) instead of hairline-separated equal blocks.
   - Put the FAQ beside the form at 1440.
   - Add a 390 menu with "כניסה למתאמנות".
8. **[ENG] `2-clients` (≈ A +1, B +1.5).**
   - Add a 7-day adherence horizon per row (BM01 pattern, rest days as words or dashes).
   - Move "ציון נמוך בשאלון" off yellow-amber to neutral, or to urgent if it is medical.
   - Compact the 390 cards to name + chips + one meta line, with details on tap.
9. **[ENG] `4-trainee-home` (≈ B +1.5).**
   - Redraw the hero arc as a deliberate horizon (no hard cut).
   - Fill the 1440 column under the hero (next session, latest message from Or).
   - Unify dates to one Hebrew format ("1.12.2026" or "אתמול").
10. **[ENG] Typography and consistency polish (≈ B +1.5).**
    - Verify Noto Serif Hebrew actually renders on H1/H2, or choose a Hebrew display face with more contrast.
    - Set Latin plan names in the matching face.
    - Raise the 13px meta to 14px where it carries data.
    - Keep sun-yellow strictly for "now" and the single CTA.

Expected outcome if all ten land, after overlap: roughly A ≈ 82, B ≈ 85. That is still short of 95. Reaching 95 additionally needs observed users (task success, comprehension, trust), measured performance and an independent re-review. Those cannot be earned through design changes alone.
