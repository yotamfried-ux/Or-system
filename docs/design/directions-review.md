# Directions review (independent, expert review, n=0 users)

Scored per `redesign-rubric.md` from Figma screenshots only. Contrast and pixel sizes are visual estimates, not measured.

## 1. PEQG scores (1-5, weight in header)

| Area | Base | A | B | C |
|---|---|---|---|---|
| Audience fit 15% | 2 - generic outlined cards, cream only (51:966) | 4 - sky rail, banana current-set row, bordeaux CTA (117:1705, 118:1766) | 3 - colour-blocked tiles fit "meaning" but Karantina poster tone is off for a wellness taste (120:1704) | 3 - banana highlighter and serif are tasteful but almost no colour (122:1704) |
| Content/trust 20% | 4 - "נתוני דוגמה" labelled (51:1042) | 4 - bracketed about-text placeholder, price "יפורסם לאחר אישור" (119:1867) | 3 - honest copy, but landing 1/2/3 tiles are meaningless (121:1809) | 4 - direct, honest, placeholder marked (123:1827) |
| Tasks/IA 20% | 3 - three equal outlined buttons (51:966) | 4 - each attention row has an in-place action, one primary per screen (117:1705) | 4 - same, plus colour-coded KPI row (120:1704) | 3 - row actions are plain "←" links, no primary (122:1704) |
| Hierarchy/brand 10% | 2 | 4 | 4 - strongest identity | 4 - strong type hierarchy |
| Interaction/states 10% | 3 | 4 - done / current (banana) / todo are distinct (118:1766) | 4 - same pattern (121:1750) | 3 - home is static; the workout is good (123:1765) |
| A11y/RTL 15% | 3 | 3 - "הכול" link is periwinkle on white, grey meta text (117:1705) | 2 - Karantina "18/24" reads "10/24"; grey on smoky blue (120:1704, 121:1704); day boxes ~26px | 2 - row links ~20px tall; small thin serif meta (122:1704, 123:1704) |
| Robustness 5% | 3 - pain is bordeaux text only | 4 - red "!" plus text | 4 - red border, red stripe, "כאב" tag | 4 - red text plus "דיווח כאב" tag |
| Continuity 5% | 4 | 4 - "ימי מנוחה הם חלק מהתוכנית" (118:1704) | 3 | 4 |
| **Weighted** | .30+.80+.60+.20+.30+.45+.15+.20 = **3.00** | .60+.80+.80+.40+.40+.45+.20+.20 = **3.85** | .45+.60+.80+.40+.40+.30+.20+.15 = **3.30** | .45+.80+.60+.40+.30+.30+.20+.20 = **3.25** |

## Visual craft (Base / A / B / C)

| Criterion | Base | A | B | C |
|---|---|---|---|---|
| Composition | 3 | 4 | 4 | 3 (trainee-today is half empty, 123:1704) |
| Typography | 3 | 3 | 3 (distinctive, hurts numeral legibility) | 5 (Frank Ruhl headings, 122:1704) |
| Originality | 2 | 4 (balcony ribbon, arch hero) | 5 | 4 |
| Consistency | 3 | 4 | 4 | 4 |
| Component quality | 3 | 4 (set rows, steppers-like inputs) | 3 | 3 |
| Microcopy | 4 | 4 | 3 | 4 |
| Fit to Or's references | 2 | 4 | 2 | 3 |
| Premium feel | 2 | 3 | 2 | 4 |
| Finish | 3 | 4 | 3 | 4 |
| Differentiation | 2 | 4 | 5 | 4 |

## 2. Hard-fail check

- **Base:** PASS. Borderline: the sky week panel nests three tiles (51:966).
- **A: FAIL (fixable).** Contrast: the "הכול" link on 117:1705 is smoky blue (#96ABD2) on white, about 2.2:1. Grey meta text and the muted "13:00 חלון פנוי" are likely under 4.5.
- **B: FAIL.** Meaningless numbers: the landing tiles "1 אונליין / 2 אישי / 3 קבוצתי" (121:1809) are decorative. Contrast: grey sub-labels on the smoky blue tile (120:1704) and card (121:1704).
- **C: FAIL.** Decorative counting marks: the large serif 1/2/3 beside the "לטפל היום" rows (122:1704) are ordinals with no meaning. Row actions are text links well under 44px.
- No candidate puts yellow behind pain content (pain is red or bordeaux everywhere). All candidates pass this check.

## 3. Top 5 fixes before shipping

**A**
1. Recolour every low-contrast text (the "הכול" link, grey meta, sky-rail subtitle) to bordeaux or a darker blue that reaches 4.5:1.
2. Banana means two things in customers (119:1704): "פעילה" and "מסתיימת בעוד N ימים" are both banana. Make active neutral, ending-soon banana, pain red with an icon.
3. Landing (119:1867): add visible labels and placeholders to the form fields, or the fields look empty. Give one banana CTA. Add a real image slot spec.
4. Define the mobile version of the customers table, plus hover/selected row states. Chips are about 42px tall.
5. Unify the asymmetric "balcony" radii into one token set. On trainee-today (118:1704) rest dots and empty circles look alike. Add a legend or text labels.

**B**
1. Use Karantina for titles only. Show data, timer and weights in Assistant with tabular numerals, so "18/24" cannot read as "10/24" (120:1704, 121:1750).
2. Replace the landing 1/2/3 tiles with named service cards, each with an icon and one line of copy (121:1809).
3. Lift text on smoky blue to bordeaux at 4.5:1 or more, or use sky (120:1704 tile 3, 121:1704 "עד יום חמישי").
4. Soften the tone: swap the solid bordeaux top bar for cream, and keep display type to the greeting. The shouty look clashes with "calm, direct".
5. Trainee-today (121:1704) is half empty, with day boxes under 30px. Enlarge them, add text labels, and drop the dull beige image placeholder.

**C**
1. Remove the ordinal 1/2/3, or swap it for a status icon or label (122:1704).
2. Make row actions outlined buttons of 44px or more, with one primary per screen.
3. Add colour with meaning: sky or cream week-progress card, status chips. The client asked for colourful cards.
4. Landing (123:1827): Basic and Premium look identical. Add colour, a single banana CTA, and form field labels.
5. Raise small thin serif meta text to 14px or more with a heavier weight for glare. Add set steppers (+/-) in the workout (123:1765).

## 4. Recommendation

**Fusion built on A.** It scores highest and has the clearest workout screen: done, current (banana) and todo are distinct; a bordeaux bottom bar with a single banana "סיים סט"; rest timer; progress bar.

Borrow from the others:
- **From B:** colour-coded meaning tiles (sky, banana, smoky blue, with a red-bordered pain tile) for the owner home KPI strip, with bordeaux text on them.
- **From C:** Frank Ruhl Libre only for the greeting and section headings, the banana highlighter for inline emphasis ("3 דברים"), and the airy service list on the landing page.
- **Keep from A:** Rubik for UI, tabular numerals for all data.

Why: it fits Or's taste (light, banana, sky, bordeaux, with colour that means something) and one-handed gym use best.

**Main risk:** three typographic voices and banana overuse. Limit to two typefaces and give banana one meaning ("needs a look soon"), or the colour code stops meaning anything. Fix A's contrast failures first.
