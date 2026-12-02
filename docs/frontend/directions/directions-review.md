# Visual directions review: Petal, Daybook, Tempo (2026-12-02)

This is an independent expert critique. The reviewer did not build these directions. The evidence is static Playwright full-page PNGs at 390 and 1440 (`shots/{dir}-{screen}-{w}.png`), scored with the frozen Rubrics A and B ([frozen-plan.md](../evaluation/frozen-plan.md)). n=0 users.

Things that cannot be judged from static captures are scored low and marked **NOT TESTED**: motion, focus, axe, contrast ratios, error/empty/offline states and analytics. The scores below fall far short of the target (≥95 on each rubric). That shortfall is expected at the direction stage. It is not a verdict on the eventual product. Fixed bars appearing mid-page and the "N" dev badge are capture artifacts and were ignored.

## 1. Scores

### Petal: light canvas, banana/periwinkle/sky cards, four-petal mark, dark pill/rail
| Rubric A domain | /10 | Pts | Evidence |
|---|---:|---:|---|
| Audience fit (15) | 7 | 10.5 | `petal-coach-1440` coloured KPI tiles and `petal-home-390` petal week read bright and inviting for Or's audience. |
| Content clarity & trust (20) | 6 | 12.0 | Honest notes: `petal-workout-390` "הסימונים כאן לא נשמרים", `petal-landing-1440` "המחירים יפורסמו לאחר אישור". But the about text and photos are placeholders, and the pain chip loses its words at 390. |
| Task & IA (20) | 7 | 14.0 | Six coach destinations with "עוד" on mobile (`petal-coach-390`). One vertical workout list with previous values. Weaknesses: the builder has no remove or type control (`petal-builder-1440`), and the trainee 1440 view uses a full-width mobile bar. |
| Visual hierarchy & brand (10) | 8 | 8.0 | `petal-coach-1440`: greeting, then KPIs, then the urgent queue. The clearest hierarchy of the three. |
| Interaction & motion (10) | 5 | 5.0 | Static only. Active set highlighted and done sets locked (`petal-workout-1440`). Motion NOT TESTED. |
| Accessibility & localization (15) | 4 | 6.0 | `petal-clients-390` renders 492px wide (horizontal overflow), and status chips are clipped off-screen. Done buttons are icon-only checks (`petal-workout-390`). |
| Resilience & recovery (5) | 4 | 2.0 | "סיום חלקי" is present. No error or offline states captured. |
| Lifecycle & measurement (5) | 3 | 1.5 | Nothing visible. NOT TESTED. |
| **Total A** | | **59.0** | |

| Rubric B domain | /10 | Pts | Evidence |
|---|---:|---:|---|
| Fit to Or's taste (20) | 8 | 16.0 | The closest to BM12 and innaura: banana text card plus sky/periwinkle tiles (`petal-landing-1440` hero cards), four-petal motif. No human photography yet. |
| Composition (15) | 6 | 9.0 | The coach desktop is balanced. `petal-home-1440` leaves the lower half empty under a stranded mobile bar. |
| Originality & identity (15) | 4 | 6.0 | Near-copy of the Momentus composition: dark pill nav with a light CTA, four-petal mark, and three 24px cards ending in a lime text card. The spec asks for an original identity (§2 OR-R02). |
| Usability (15) | 6 | 9.0 | Large set inputs (`petal-workout-390`). The rest bar crowds its text ("מנוחה 120 שני' לפי התוכנית" wraps to 3 lines). Builder controls are missing. |
| Typography (10) | 6 | 6.0 | One heavy sans with clean Hebrew, but no editorial contrast (OR-R03 asked for a serif paired with body text). |
| Interaction quality (10) | 5 | 5.0 | Static only. NOT TESTED. |
| Responsiveness (5) | 3 | 1.5 | 492px overflow at 390 (`petal-clients-390`). Mobile bottom bar reused at 1440 (`petal-home-1440`). |
| Accessibility (5) | 4 | 2.0 | Clipped status words. Icon-only done buttons. |
| Visual consistency (5) | 8 | 4.0 | Radius, palette and pill language are consistent across all 12 shots. |
| **Total B** | | **58.5** | |

### Daybook: navy rail, editorial serif, circular progress, yellow accent
| Rubric A domain | /10 | Pts | Evidence |
|---|---:|---:|---|
| Audience fit (15) | 6 | 9.0 | Calm, professional coach desk (`daybook-coach-1440`). Reads more corporate than warm for trainees and visitors. |
| Content clarity & trust (20) | 7 | 14.0 | Typed queue labels with icon and word ("דיווח כאב", "שאלון ממתין"). Pain card in pink and red with words. Form notice "דוגמה לעיצוב בלבד" (`daybook-landing-1440`). Placeholders remain. |
| Task & IA (20) | 7 | 14.0 | The builder has type select, delete and required asterisks (`daybook-builder-1440`). Gaps: no trainee navigation (`daybook-home-390`), and the rest timer shows "–" with no countdown (`daybook-workout-390`). |
| Visual hierarchy & brand (10) | 6 | 6.0 | Serif H1 and ring are strong on the coach screen. The landing is sparse, and the hero is an abstract arch (`daybook-landing-1440`). |
| Interaction & motion (10) | 5 | 5.0 | Static only. Set buttons carry the word "בוצע". NOT TESTED. |
| Accessibility & localization (15) | 6 | 9.0 | Visible labels and words on states. Defect: "מוצגות 7 מתוך 7" wraps into 4 lines at 390 (`daybook-clients-390`). |
| Resilience & recovery (5) | 4 | 2.0 | Partial finish is present. No error or offline states. |
| Lifecycle & measurement (5) | 3 | 1.5 | NOT TESTED. |
| **Total A** | | **60.5** | |

| Rubric B domain | /10 | Pts | Evidence |
|---|---:|---:|---|
| Fit to Or's taste (20) | 5 | 10.0 | Echoes DAY (navy rail, serif, ring) but is cool and low-colour. Yellow is used only as accent. Not "bright, colourful-with-meaning" (`daybook-landing-1440`). |
| Composition (15) | 6 | 9.0 | The asymmetric coach desk is good. The landing and trainee 1440 are a single thin column with large voids. |
| Originality & identity (15) | 5 | 7.5 | Coherent but generic SaaS styling. The ring logo is weak (`daybook-coach-1440` header). |
| Usability (15) | 7 | 10.5 | Clear labels and generous fields. The timer has no visible remaining time. |
| Typography (10) | 7 | 7.0 | The Hebrew serif display paired with a sans body is the best editorial pairing of the three (`daybook-home-390` "היי נועה"). |
| Interaction quality (10) | 5 | 5.0 | NOT TESTED. |
| Responsiveness (5) | 6 | 3.0 | No overflow. Wrap defect in `daybook-clients-390`. Trainee 1440 is not adapted for desktop. |
| Accessibility (5) | 6 | 3.0 | Words on states. Contrast NOT TESTED. |
| Visual consistency (5) | 7 | 3.5 | Consistent system. The landing feels thinner than the app. |
| **Total B** | | **58.5** | |

### Tempo: forest green and lime, numbered priorities, stripe progress, multi-accent
| Rubric A domain | /10 | Pts | Evidence |
|---|---:|---:|---|
| Audience fit (15) | 6 | 9.0 | Energetic and sporty. The dark bands read athletic rather than inviting wellness (`tempo-landing-1440`). |
| Content clarity & trust (20) | 8 | 16.0 | "1 · דיווח כאב · דחוף, לטיפול ראשון" (`tempo-coach-1440`). "אפשר לעצור באמצע ולסיים חלקית. גם זה נחשב" (`tempo-home-390`). But there is no "form not sent" notice (`tempo-landing-390`), and placeholders remain. |
| Task & IA (20) | 7 | 14.0 | Numbered queue, per-status filter counts (`tempo-clients-1440`), and a timer with 2:00 plus start/reset (`tempo-workout-390`). Only a "התוכנית שלי" link for trainee navigation. The builder is long (`tempo-builder-1440`). |
| Visual hierarchy & brand (10) | 6 | 6.0 | The priority order is unmistakable. Dashed rules, side bars and five accent hues compete with each other. |
| Interaction & motion (10) | 5 | 5.0 | Static only. NOT TESTED. |
| Accessibility & localization (15) | 7 | 10.5 | Checkbox plus the word "בוצע" on every set. Large targets. Text and icon on every status. Defect: reps fields are left-aligned while sets fields are right-aligned (`tempo-builder-1440`). |
| Resilience & recovery (5) | 4 | 2.0 | "סיום חלקי ושמירה". No error states. |
| Lifecycle & measurement (5) | 3 | 1.5 | NOT TESTED. |
| **Total A** | | **64.0** | |

| Rubric B domain | /10 | Pts | Evidence |
|---|---:|---:|---|
| Fit to Or's taste (20) | 5 | 10.0 | Colourful with meaning, but dominated by dark forest green. Lime instead of banana, and no softness or calm canvas (`tempo-home-1440`). |
| Composition (15) | 6 | 9.0 | The coach screen is strong. `tempo-home-1440` is unbalanced, with an empty left column. The landing repeats the same stripe placeholder twice. |
| Originality & identity (15) | 7 | 10.5 | The most ownable: slash mark, stripe progress tied to sets (`tempo-workout-1440`), numbered queue. |
| Usability (15) | 8 | 12.0 | Best workout controls: big fields, worded done state, visible timer. |
| Typography (10) | 6 | 6.0 | Bold sans with strong numerals. Heavy overall, with little scale finesse. |
| Interaction quality (10) | 5 | 5.0 | NOT TESTED. |
| Responsiveness (5) | 6 | 3.0 | No overflow. The trainee desktop layout is awkward. |
| Accessibility (5) | 6 | 3.0 | Words and icons throughout. Contrast of the orange note NOT TESTED. |
| Visual consistency (5) | 6 | 3.0 | Orange is overloaded: it marks a questionnaire, a superset and Or's note. |
| **Total B** | | **61.5** | |

## 2. Hard-fail check

From screenshots only. Unverifiable clauses are **NOT TESTED**, never PASS.

| Clause | Petal | Daybook | Tempo |
|---|---|---|---|
| Critical task completable | NOT TESTED (static; Petal workout is self-labelled not saved) | NOT TESTED | NOT TESTED |
| Incorrect/lost/duplicate data | NOT TESTED. `petal-builder-*` drop-set field reads "10→12" / "0→12", a bidi/truncation display defect. | NOT TESTED | NOT TESTED |
| Unauthorized exposure | NOT TESTED | NOT TESTED | NOT TESTED |
| Axe critical/serious, keyboard trap | NOT TESTED | NOT TESTED | NOT TESTED |
| Safety: urgency without words / yellow behind medical | **FAIL** at `petal-clients-390`: overflow clips "דיווח כאב" to a bare red ⚠ and "הצהרה פגה" to a fragment. Risk: the yellow "דורש טיפול היום" tile aggregates pain reports. | Pass visually: pain is red + ⚠ + words on pink. The yellow "הבא ביומן" item is not medical. | Pass visually: red + ⚠ + "דחוף". |
| False claim / fabricated price, testimonial or credential | Pass visually. Basic/Premium and 3/6 months are in spec (original.md §28). No prices. Placeholders are bracketed. | Pass visually | Pass visually |
| Simulated success | Disclaimers shown on the workout and the form | Form disclaimer shown | **NOT VERIFIED**: no "form not sent" notice on the landing. No success state captured. |
| Production-sensitive action | NOT TESTED | NOT TESTED | NOT TESTED |

Petal has one rendered hard failure. It can be fixed with CSS: the chips must wrap, and the list must not overflow at 390. It does not disqualify Petal as a base, but it overrides Petal's scores until it is fixed and re-captured.

## 3. Reference scores (landing only, matched Rubric B domains)

Matched domains are taste 20, composition 15, originality 15, typography 10 and responsiveness 5, out of **65**.

| Page | Taste | Comp. | Orig. | Typo. | Resp. | /65 |
|---|---:|---:|---:|---:|---:|---:|
| BM12 Momentus (`BM12a-restyled-1440/390`) | 9 | 7 | 6 | 6 | 6 | **46.5** |
| BM07 FORM (`BM07a-restyled-1440`) | 6 | 7 | 6 | 8 | 6 | 42.5 |
| Petal landing | 8 | 7 | 4 | 6 | 7 | 42.0 |
| Tempo landing | 5 | 6 | 7 | 6 | 7 | 39.0 |
| Daybook landing | 4 | 5 | 5 | 7 | 7 | 33.5 |

Caveats:
- **BM12's taste score is partly circular**, because it is Or's own reference.
- Only the first viewport was captured (1440×900). The BM12 hero text was empty at capture (it animates in), and a Temlis promo overlays the page.
- BM07 was captured in a Black Friday sale state, with a promo price in the hero.
- Responsiveness for both references comes from README overflow measurements, not a layout review.
- Operational screens (coach, builder, workout, trainee) **cannot be compared**. The competitor apps (Hevy Coach, Everfit, TrueCoach and others) needed accounts or apps, so they are NOT MEASURED. The OR app screens are judged against absolute targets only.
- No direction leads the best reference. Petal trails BM12 by 4.5. The OR landings are partly held back by photo placeholders, which only Or's real photography can fix.

## 4. Recommendation: fusion on a Petal base

The brand shell (canvas, palette, card language, landing rhythm) should come from **Petal**. Taste carries the largest Rubric B weight, and Or explicitly asked for bright, banana and colourful. The **Momentus-derived signature must be re-originated**.

Take the operational patterns from **Tempo**. Its content, trust and usability scores are the highest:
- numbered priority queue with explicit urgency words
- per-status filter counts
- per-set checkbox plus the word "בוצע"
- rest timer showing the planned duration, with start/reset
- reassurance copy: "אפשר לעצור באמצע — גם זה נחשב"
- set-linked stripe progress, recoloured to the Petal palette

Take two things from **Daybook**:
- the editorial Hebrew serif for display headings (OR-R03)
- the circular progress ring, used for the weekly plan and the rest timer

Top 8 changes toward 95/100, by impact:
1. **Fix the safety and overflow failure.** At 320–430 the clients list must have no horizontal overflow, and status chips must wrap and always show icon plus words. Move pain out of the yellow "דורש טיפול" tile: show it as its own red-worded count, or make the tile neutral.
2. **Replace the borrowed identity.** Design an original mark and motif to replace the four-petal mark. Drop the dark pill nav with the light CTA and the three-card hero with the lime text card. Keep the colour logic.
3. **Real content.** Use Or's rights-cleared photography and owner-approved about text in place of every placeholder (`*-landing-*`). This is the largest single lever for taste and trust.
4. **Port Tempo's coach queue.** Number the priorities, use words like "דחוף · לטיפול ראשון", and add a filter chip with a count for every status. Use colour and meaning one-to-one, with no overloaded hue.
5. **Workout controls.** Add Tempo's worded done checkbox and a docked timer showing remaining and planned time, with start/reset. The timer must not cover content; reserve bottom padding for it. Fix the 3-line wrap in the rest bar text.
6. **Desktop and trainee navigation.** Give the trainee persistent navigation on mobile and a desktop layout (rail or top nav) instead of a full-width mobile bar at 1440. Rebalance `petal-home-1440` and the empty halves.
7. **Typography system.** Use Daybook's serif for H1/H2 with the sans for UI and numerals, on a defined type scale, tested for Hebrew legibility at 320.
8. **Builder and copy.** Add remove and type-select controls. Isolate numerals in the reps field (bidi) so drop sets render "12→10→8" in full. Replace the "4 שבועות ברצף" streak wording with plan-consistency wording that counts rest. Then run axe, contrast, keyboard and motion checks, because 4 domains here are NOT TESTED.
