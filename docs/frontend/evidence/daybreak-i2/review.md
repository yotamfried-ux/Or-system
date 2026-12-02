# Daybreak I2 — independent design review

Reviewer: independent agent, 2026-12-02. Expert critique only; no user panel (n=0).
Method: the frozen [Rubric A/B](../../evaluation/frozen-plan.md) and the [contract](../../../specification/frontend-benchmark-qualification.md). I did not open the earlier reviews, the iteration log or the directions review.
Evidence used:
- The 12 captures in this folder, the `sweep/` captures, `axe.json`, `axe-after.json`, `qual.json`, `capture.json` and `sweep/capture.json`.
- `raw/ux-measurements.jsonl`, and the source under `src/`.
- Benchmark shots in `benchmark/shots/`.

Anything not verifiable is marked NOT TESTED and scores no points.

## 1. Hard-fail check

| # | Check | Result | Evidence |
|---|---|---|---|
| H1 | Critical task cannot be completed / fake or dead-end actions (contract §3: "zero broken navigation, fake actions") | **OPEN — FAIL** | Several CTAs on the six core screens open `NotBuilt` placeholder pages (`src/components/ui/not-built.tsx`): <br>• The dashboard's dominant dark CTA "שיבוץ אימון" → `/coach/calendar?new=1`. <br>• The urgent queue action "לצפייה בדיווח" (pain report) → `/coach/clients/[id]`, which is a stub. As a result, the coach cannot open the detail of a pain report (`src/lib/coach.ts:36`). <br>• Every client name, and "ייצוא לאקסל" → `/coach/reports`. <br>• On trainee home, "למילוי" (check-in) and "להתקדמות" are stubs. <br>• Four of the six coach rail destinations (calendar, messages, reports, settings) and four of the five trainee tabs are stubs. <br>The stubs are honestly labelled ("אין כאן נתונים או פעולות מדומים"), so this is **not** a simulated success. Still, the primary CTA and the safety follow-up dead-end. |
| H2 | Broken link | **OPEN — FAIL** | `src/app/(trainee)/app/page.tsx:51`: when the health declaration has expired, the urgent banner links to `/app/account/health`. That route does not exist: there is only `app/account/page.tsx`, itself a stub, and no rewrite. The result is a 404 on a health/safety path. This state was not captured. |
| H3 | Overflow / hidden content (contract §3 "no overflow/overlap, no hidden content") | **OPEN — FAIL (320px)** | `sweep/3-program-builder-320.png`: the rest field (מנוחה) shows **"0"** where the stored value is 120, because the value is clipped inside a too-narrow input. The coach therefore sees a wrong number. `sweep/capture.json` reports 0 overflow only because it probes page-level scroll, not text clipped inside inputs. At 390 (`3-program-builder-390.png`) the value fits. |
| — | Horizontal overflow, 6 screens × 6 widths | PASS | `capture.json` and `sweep/capture.json`: scroll 0, 0 elements (320/390/768/1024/1440/1920). Widths 360/412/430 were NOT TESTED. |
| — | Fixed chrome covering content | NOT TESTED | In every 390 full-page capture, the fixed bottom nav (and the workout timer) is painted mid-page. This is a capture artifact, so whether the chrome hides the last content after scrolling cannot be judged. |
| — | Axe critical/serious | PASS (after fix) | `axe.json`: 1 serious `color-contrast` on `.is-current > .wk-set__hint` (workout, both widths). `axe-after.json`: 0 on 22 route/width pairs. The fix is in source: `workout.css:51`. |
| — | Keyboard trap / focus | PASS (scripted) | `qual.json`: 6 routes, `trap:false`, no stops without an indicator, a name, or that are offscreen. A screen reader was NOT TESTED. |
| — | Medical urgency by colour alone / yellow behind medical content | PASS | The urgent items use the word "דחוף", a ⚠ icon and red text on a pale-red tile (`1-coach-dashboard-*`). The pain-report button is red-outlined with an icon and words (`5-active-workout-*`). Yellow is used only for nav, today and the current set, never behind medical content. |
| — | Fabricated price/testimonial/credential | PASS, with caveat | Plan cards show "המחיר נמסר בשיחת היכרות" and no price. There are no testimonials. Placeholder copy is bracketed. <br>Caveat: the contract months, monthly renewal and freeze rules are rendered from synthetic seeded `plans` rows with no bracket or approval marker, unlike the rest of the copy. The footer labels the page "סביבת בדיקה, תוכן לדוגמה". This is not a hard fail (it is not a price, proof or credential), but it is penalised under trust. |
| — | Data integrity / simulated success | PASS (per supplied result) | 16/16 Playwright tests, including the cross-role numeric oracle. All `ux-measurements.jsonl` rows read `verified_in_db`, with "נשמר בשרת" shown in the UI. |

**Verdict: three open hard fails (H1–H3), so every total below is diagnostic only.**

## 2. Rubric scores (diagnostic)

### Rubric A — EOS product experience

| Domain | Wt | Score /10 | Pts | Evidence |
|---|---:|---:|---:|---|
| Audience fit and differentiation | 15 | 7.0 | 10.5 | Hebrew-first RTL throughout. The coach "today" page shows a ranked queue, and the trainee gets one "today" card with a note from Or (`1-*`, `4-*`). However, Or herself, the person the brand sells, is absent (photo slot, bracketed About text in `6-landing-*`). |
| Content clarity and trust | 20 | 6.0 | 12.0 | Strengths: plain labels, no fake prices, and honest stubs. Weaknesses: <br>• Visible "[נוסח סינתטי לבדיקה…]" in the hero subtitle and About block. <br>• "מקום לתמונה של אור" as the hero visual. <br>• Unmarked seeded plan terms. <br>• The "בוצע?" button label reads as a question (`5-*`). |
| Task and information architecture | 20 | 5.5 | 11.0 | The measured tasks are efficient: U01 1 click, U05 6, U18 4, U17 2, T32 2 (automated). But H1 means most onward paths from the core screens dead-end. <br>• At 390, the pain-report button sits at the very end of the workout, after every exercise (`5-active-workout-390.png`). <br>• The builder's exercise library sits below the whole program at 390 (`3-program-builder-390.png`). <br>• Clients at 390 drops plan, last workout and end date (`2-clients-390.png`). |
| Visual hierarchy and brand expression | 10 | 6.0 | 6.0 | Clear H1/section hierarchy, with the sun/horizon mark repeated in the logo, the trainee hero, the today marker and the landing hero. Weaknesses: <br>• The landing reads as a series of evenly weighted bands. <br>• The program builder is an undifferentiated wall of inputs (`3-*-1440`). |
| Interaction and motion | 10 | 5.0 | 5.0 | Verified: focus traversal, reduced motion (0 running animations), visible current-set, saved-to-server, progress ring and rest-timer states. Motion quality, the timer in use, transitions and feedback timing are NOT TESTED (static evidence only). |
| Accessibility and localization | 15 | 7.0 | 10.5 | Verified: axe-after 0, keyboard script clean, Noto Serif/Sans Hebrew loaded, `bdi` numerics. This revision's first run shipped a serious contrast failure. NOT TESTED: screen reader, 200% zoom, 360/412/430 widths, measured 44px targets. Plus H3 clipping at 320. |
| Resilience and recovery | 5 | 7.0 | 3.5 | Offline sync e2e passes, "נשמר בשרת" is shown, and a partial workout is saved ("אימון חלקי נשמר"). The 404 page is axe-checked. The broken health link (H2) offsets this. |
| Lifecycle and measurement | 5 | 4.0 | 2.0 | Automated interaction counts exist. There are no human timings, no analytics, and onboarding/lifecycle surfaces are stubs (`onboarding/page.tsx`). |
| **Total** | 100 | | **60.5** | |

### Rubric B — OR visual excellence

| Domain | Wt | Score /10 | Pts | Evidence |
|---|---:|---:|---:|---|
| Fit to Or's taste | 20 | 5.5 | 11.0 | Matches: light canvas, sky blue, the banana accent used as an accent, burgundy and lilac (R02-like), and serif titles (R03). Misses: no human photography (R01's core), no rich functional visuals of the R03 kind, and the hero is a placeholder (`6-landing-*`). |
| Composition | 15 | 5.5 | 8.25 | Strong points: the coach dashboard's tiles plus a queue/agenda split (`1-*-1440`) and the trainee hero card. Weak points: <br>• The landing has large dead areas: the hero's left half is a slot, and the About band is sparse. <br>• Services are a generic 3-up card row. <br>• Clients at 1440 leaves the bottom 20% of the page empty. <br>• The builder is dense and flat. |
| Originality and brand identity | 15 | 5.5 | 8.25 | The sun-on-horizon motif is ownable and used consistently. Everything else (pill buttons, rounded white cards, status chips) is stock SaaS. |
| Usability | 15 | 6.5 | 9.75 | Big numeric inputs, a highlighted current set, previous values ("בפעם הקודמת") and a clear queue ordering. Against that: <br>• Stubbed onward paths (H1). <br>• The rest value clipped at 320 (H3). <br>• The pain report is far away at 390. <br>• The timer bar plus bottom nav take roughly 160px of the 390 viewport (`5-*-390`). |
| Typography | 10 | 6.5 | 6.5 | Noto Serif Hebrew display with Noto Sans body is a legible, correct pairing (`qual.json`), with good numeral sizing in the workout. But the faces are default Google Noto with no distinctive voice. The meta grey is small and the H1 scale is only moderately dramatic. |
| Interaction quality | 10 | 5.0 | 5.0 | States are visible (current, done, saved, urgent, selected filter) and focus indicators are present. Hover, transitions and the timer running are NOT TESTED. |
| Responsiveness | 5 | 6.0 | 3.0 | No page overflow on the sweep, and the coach rail correctly becomes a bottom nav. But 320 clips builder values (H3), and trainee home at 768 is a stretched phone column with no wordmark (`sweep/4-trainee-home-768.png`). |
| Accessibility | 5 | 7.0 | 3.5 | Same verified and NOT TESTED set as Rubric A. |
| Visual consistency | 5 | 8.0 | 4.0 | Tokens, radii, chips and buttons are consistent across all six screens and both roles. |
| **Total** | 100 | | **59.25** | |

## 3. Per-screen verdict

| Screen | Width | Strongest point | Biggest weakness |
|---|---|---|---|
| 1 Coach dashboard | 390 | Urgent tile and queue item with word, icon and red; the queue comes first after the tiles | The queue's main action ("לצפייה בדיווח") dead-ends in a stub (H1) |
| | 1440 | Balanced tile row and queue/agenda split; the week strip highlights today | Primary CTA "שיבוץ אימון" leads to a stub |
| 2 Clients | 390 | Filter chips with counts; status chips with icon and text | Drops plan, last workout and end date; rows open a stub profile |
| | 1440 | Dense, scannable table with a weekly dot strip and status chips | Large empty area below; tiny dot glyphs carry the weekly data |
| 3 Program builder | 390 | Super-set and drop-set grouping shown with a lilac rail and labels | 6-column input grid is cramped; library sits below the program; at 320 it shows "0" for 120 (H3) |
| | 1440 | Library beside the editor, with clear set/rep/rest/RPE columns | Uniform wall of identical inputs with no visual hierarchy between exercises and sets |
| 4 Trainee home | 390 | Sun-horizon hero card with one CTA and Or's note: the best brand moment in the app | "למילוי" and "להתקדמות" go to stubs; no brand header |
| | 1440 | Calm two-column layout; the week ring separates rest days from missed days | Content sits in a narrow column with an empty lower page; feels unfinished |
| 5 Active workout | 390 | Banana current-set row, large inputs, previous values, "נשמר בשרת" | Pain report sits at the very bottom; fixed timer plus nav eat the viewport |
| | 1440 | Sticky side panel with progress, timer, finish and pain report together | "בוצע?" question label; long scroll of identical set rows |
| 6 Landing | 390 | Clear headline, yellow primary CTA, checkmark reassurances above the fold | The visual is a dashed placeholder box; bracketed copy appears in the first viewport |
| | 1440 | Burgundy plans band and inquiry form with FAQ beside it: a complete, honest journey | Hero has no person; About is two lines of bracket text; the services row is generic |

## 4. Visual comparison vs Momentus (BM12) and FORM (BM07)

### (a) Landing — matched dimensions /65

| Dimension (wt) | Daybreak | Momentus | FORM |
|---|---:|---:|---:|
| Taste fit (20) | 5.0 → 10.0 | 8.5 → 17.0 | 6.0 → 12.0 |
| Composition (15) | 5.5 → 8.25 | 7.5 → 11.25 | 7.5 → 11.25 |
| Originality (15) | 6.0 → 9.0 | 5.0 → 7.5 | 7.5 → 11.25 |
| Typography (10) | 6.5 → 6.5 | 7.0 → 7.0 | 8.0 → 8.0 |
| Consistency (5) | 8.0 → 4.0 | 8.0 → 4.0 | 7.0 → 3.5 |
| **Total /65** | **37.75** | **46.75** | **46.0** |
| Confidence | High (full page at 6 widths) | Medium-low. `BM12a/b-restyled` are single 900px viewports with an empty animated hero; composition rests partly on the Temlis preview `BM12c` (a mockup in a frame) | Medium-low. `BM07a-restyled` is the hero only; `BM07b` is blank below the fold; `BM07c` is unstyled and unusable |

Why:
- **Momentus** wins on taste because it *is* Or's reference: pale canvas, human photography, a pale-blue and lime accent card, a dark pill nav and plan cards.
- **FORM** wins on photography-led composition and its custom condensed serif. It loses on taste: a saturated promo-heavy palette and a Black-Friday price hero.
- **Daybreak** beats Momentus on originality (the ownable sun motif against a template), and both on honesty (no fake prices or proof) and RTL. It loses decisively on photography and hero composition.
- **+10 target on the landing:** the best reference scores 46.75, so the target is ≥56.75/65. Daybreak scores 37.75, which is **9 behind** the best reference, not 10 ahead. **Not met.**

### (b) App screens — qualitative

No reference app screens were scored; app-internal flows are NOT MEASURED per the frozen plan. The only evidence is marketing thumbnails (`BM01a/b/c`, low confidence), so **no superiority claim is computable** for app screens.

| Daybreak screen | Comparable surface | Position | Why |
|---|---|---|---|
| Coach dashboard | Hevy Coach clients thumbnail (`BM01a`) | Ahead on prioritisation, behind on completeness | Daybreak ranks urgent work and shows today's agenda; Hevy's thumbnail is a flat list. But Daybreak's onward actions are stubs. |
| Clients | Hevy Coach client list (`BM01a`) | Equal | Both use a table with a 7-day activity dot strip. Daybreak adds a "what matters now" status column and RTL. Hevy has avatars and a more mature density. |
| Program builder | Hevy Coach builder (`BM01b`) | Behind | Hevy shows drag-and-drop, exercise thumbnails, a superset tag and a muscle summary. Daybreak has no exercise imagery and no summary, and its library is a stub page (`programs/exercises`). Its explicit super-set/drop-set grouping and keyboard-reachable reorder are comparable. |
| Trainee home | FORM programs (`BM07b`), Momentus feel | Behind on emotion, ahead on clarity | FORM and Momentus carry warmth through people. Daybreak's illustrated sun card is calm and clear with one next step, but has no human imagery. |
| Active workout | Hevy client app thumbnail (`BM01c`) | Roughly equal (low confidence) | Both have previous values, set confirmation and a rest timer. Daybreak's large inputs and banana current row are clearer; Hevy's compact layout is faster to scan. |

## 5. Fit to Or's taste references

| Ref | Matches | Does not match |
|---|---|---|
| **R01** Momentus | Very light canvas (#f7f6f3-like), sky-blue band, dark primary buttons, a distinct plan-card section, a repeated graphic motif, and a purposeful inquiry CTA | No human photography (the core of R01); headings are serif rather than R01's large light modern sans; no lime/yellow *content card*; less generous hero scale and air |
| **R02** innaura | Cream canvas, sky and periwinkle/lilac tiles, a burgundy plans band, juxtaposition of soft and dark | The organic four-petal playfulness is replaced by geometric arcs; burgundy appears only once; the palette is used in tiles rather than as composition |
| **R03** DAY | Large serif titles with clear body text, a circular functional ring and timer, blue/yellow accents, today highlighted in banana | No editorial hero imagery (sky/flowers); little variation in scale; the builder and clients screens lack R03's asymmetric "functional richness" |

## 6. Ten highest-impact changes toward 95

| # | Change | Tag | Expected gain (A / B) |
|---|---|---|---|
| 1 | Finish, or hide until built, every CTA that leads to a stub from the core screens: client profile with the pain-report detail, scheduling, check-in, export. Add `/app/account/health` or point the banner at an existing route. This clears H1/H2. | [ENG] | Removes hard fails; +4 / +2 |
| 2 | Fix input clipping at 320 (rest/RPE fields, `min-width` or stacked row) and add an in-input clipping probe to the sweep. This clears H3. | [ENG] | Removes a hard fail; +1 / +1.5 |
| 3 | Move "דיווח על כאב" into the fixed timer bar, or pin it near the top of the workout at 390. | [ENG] | +1.5 / +1 |
| 4 | Add Or's real, rights-cleared photography in the hero arch, the About section and the trainee home header. | [OR] | +2 / +6 (taste, composition) |
| 5 | Approve and replace all bracketed copy (hero subtitle, About, response time, activity area) and the seeded plan terms. | [OR] | +2.5 / +1 |
| 6 | Recompose the landing: a larger asymmetric hero with the photo, an R01-style lime/banana content card next to it, the services row as differentiated cards, and a tighter About. | [ENG] (+ [OR] for the photo) | +1 / +4 |
| 7 | Give the builder hierarchy: an exercise header row with thumbnail and muscle tag, collapsible sets, a sticky library on desktop and a bottom-sheet library on mobile, plus a session volume summary. | [ENG] | +1.5 / +2.5 |
| 8 | Commission or select a more distinctive Hebrew display face (or tune the Noto Serif scale and weight contrast). Raise the H1 scale on the landing and trainee home. | [ENG] / [OR] approval | +0.5 / +2 |
| 9 | Run and record the NOT TESTED checks: 360/412/430, 200% zoom, measured 44px targets, a screen-reader pass, and a timer/transition video. | [ENG] | +2 / +2 (evidence-gated points) |
| 10 | Design a real tablet layout at 768–1024 (two-column trainee home, wordmark header). Relabel "בוצע?" as "סימון כבוצע", and keep the clients mobile row showing plan and end date. | [ENG] | +1 / +1.5 |

## 7. Summary

Daybreak I2 scores **60.5/100 on Rubric A** and **59.25/100 on Rubric B**. Both are **diagnostic only**, because three hard fails are open:
1. Core-screen CTAs, including the urgent pain-report action and the dashboard's primary "שיבוץ אימון", dead-end in honestly labelled NOT BUILT stubs.
2. The expired-health banner links to a non-existent route.
3. The builder shows "0" for a stored rest of 120 at 320px.

On the matched landing dimensions it scores **37.75/65, against Momentus 46.75 and FORM 46.0**. It is about 9 points *behind* the best reference, where the target is 10 ahead (≥56.75). For app screens, no reference was scored, so no superiority claim can be made.

**Neither the ≥95 target nor the +10-over-benchmark target is met, and neither is close.**

The engineering foundation is solid: axe is clean after the fix, keyboard is clean, there is no page overflow, and the e2e and data oracle pass. The brand motif is genuinely ownable. The largest remaining gaps are:
- unfinished onward flows (engineering);
- the absence of Or's photography and approved copy (owner);
- landing and builder composition (engineering).
