# Redesign review (independent, expert review, n=0 users)

Scored per `redesign-rubric.md` from Figma screenshots (file 6q5VANaMje3bBBSWcn91Mx), same method as `directions-review.md`. Contrast figures other than the supplied computed pairs, and all pixel sizes, are visual estimates. The 390 landing (103:1786) renders at about 177px wide in the capture, so its detail was not checked; it was judged from structure only.

## 1. PEQG scores (1-5)

| Area | Weight | Baseline | After |
|---|---:|---|---|
| Audience fit | 15% | 2 - generic outlined cards, cream only | 4 - sky / smoky / cream KPI tiles with bordeaux text, sky active nav pill and sky "next workout" card (51:966, 59:1838); green "done" days, banana "current day". Customers and admin screens are still mostly cream with outlines (51:1042, 105:1681), so not a 5 |
| Content / trust | 20% | 4 | 4 - "נתוני דוגמה" labels (51:1042, 63:2970, 150:1801), about-text placeholder in brackets and "פרסום חי אינו מתבצע בפרוטוטייפ" (105:1681), prices "יפורסמו לאחר אישור אור" (103:1666). No invented prices, proof or credentials. Stays at 4: the landing price notes are tiny and there is no real image, only a labelled slot |
| Tasks / IA | 20% | 3 | 4 - owner home rows each carry an in-place action (51:966); trainee-today has one primary "התחלת אימון" (59:1838); workout has one primary "סיום מלא" (63:2970). Held at 4: the three owner-home actions are equal outlined buttons, and the admin edit state shows two bordeaux primaries (150:1902) |
| Hierarchy / brand | 10% | 2 | 4 - Frank Ruhl greeting and headings against Rubik UI, coloured KPI strip, "OR." wordmark, hero and tier cards on landing (103:1666). Customers and admin hierarchy is flat but clear |
| Interaction / states | 10% | 3 | 4 - trainee week shows done (green with check), current (banana with "הבא"), todo (empty with "-") (59:1838); set rows "בוצע ✓" (63:2970); editor has edit, published and error states (150:1902, 150:1801, 150:1853); selected filter and nav states. Missing: the workout screen shows no current-set state, and there are no hover or focus states anywhere |
| A11y / RTL | 15% | 3 | 4 - bordeaux on smoky 5.85:1 and on sky 8.05:1; secondary on white 8.29:1; urgent red 6.57:1 (supplied). Buttons about 38px at the 1200px capture scale, so about 46px at 1440. RTL order is correct, with "X / Y" numerals kept in Rubik tabular. Premium card verified visually: paper text on bordeaux is clearly legible, so the audit's 9 flags are a false positive. Held at 4: meta and caption text is about 11-13px, placeholders are not contrast-checked, and customers chips are about 24px (labels, not controls) |
| Robustness / recovery | 5% | 3 | 4 - owner home pain row is red text plus warning triangle plus words (51:966); error banner is red plus icon plus "אפשר לנסות שוב" with a "לנסות לפרסום שוב" button (150:1853); success banner is green with a check. Workout has no pain-report entry on screen |
| Continuity / measurement | 5% | 4 | 4 - "4 שבועות של עקביות • גם מנוחה היא חלק מהתוכנית" and "כל אימון הוא עוד צעד" (59:1838), no guilt or streak pressure |

**Weighted After:** .15x4 + .20x4 + .20x4 + .10x4 + .10x4 + .15x4 + .05x4 + .05x4 = .60 + .80 + .80 + .40 + .40 + .60 + .20 + .20 = **4.00**
**Baseline:** .30 + .80 + .60 + .20 + .30 + .45 + .15 + .20 = **3.00** (from directions-review.md). Delta +1.00.

Caveat: eight 4s is a flat profile. Nothing earned a 5, and the 1440 owner and customers screens would drop a score on a stricter reviewer. This is expert opinion, not user evidence.

## 2. Visual craft (Base / After)

| Criterion | Base | After | Evidence |
|---|---:|---:|---|
| Composition | 3 | 3 | Mobile screens are well paced (59:1838, 51:2082). Desktop owner home and customers leave the lower 35-45% empty; the two cards on 51:966 have mismatched heights; customers filter chips stretch full width (51:1042) |
| Typography | 3 | 4 | Two typefaces, Frank Ruhl for headings and Rubik for UI and data, as the DS shows (130:1704). Numerals "18 / 24" read correctly. Small captions are thin |
| Originality | 2 | 3 | Banana current-day dot and week strip are distinctive. Landing hero and tiers are tidy but a familiar pattern |
| Consistency | 3 | 4 | One radius family, one button style, one status vocabulary across owner, trainee, landing and admin |
| Component quality | 3 | 4 | Set rows, week dots, status chips, banners, DS includes stepper, dialog, empty, loading and error. Docked by admin edit state (two primaries) |
| Microcopy | 4 | 4 | Human, calm Hebrew: "גם מנוחה היא חלק מהתוכנית", "הטיוטה שמורה ולא אבד דבר" |
| Fit to Or's references | 2 | 4 | Light, sky, banana, bordeaux, colour with meaning |
| Premium feel | 2 | 3 | Calmer and cleaner, but outlined-button heavy and a lot of cream; no imagery yet |
| Finish | 3 | 3 | "פתיחת פניות" button sits against the card's bottom border in all admin states (105:1681, 150:1801); sticky workout bar cuts a set row (63:2970) |
| Differentiation | 2 | 3 | Recognisable palette and week strip; most layouts remain standard coach-app structure |

## 3. Hard-fail check

**PASS, with caveats.**
- Yellow behind medical or pain content: none. Pain is red plus icon plus words (51:966). The banana-soft cards are the landing hero (103:1666) and the trainee questionnaire card (59:1838), neither medical or pain content.
- Fabricated proof, prices or qualifications: none. Prices are explicitly deferred, sample data labelled.
- Body text below 4.5:1: none found in the supplied pairs or by eye. Not instrumented for grey placeholders or captions.
- Primary actions below 44px: none visible, buttons about 46px; landing hero CTA (103:1666) borderline but reads at about 46px.
- Decorative counting marks or meaningless numbers: none. The old 1/2/3 service tiles are gone; every number is data (24, 18 / 24, 2 מתוך 3).
- Nested cards without purpose: none. Rows sit flat inside one card; the owner-home KPI tiles are siblings, not nested.

## 4. Remaining top 5 issues

1. **Banana drifts from "focus now" only.** Customers shows two banana chips with different meanings, "שאלון ממתין" and "מסתיימת בקרוב" (51:1042); the active-customers KPI tile is a banana-cream tint (51:966); the landing uses a banana-soft hero and banana CTA (103:1666); the trainee questionnaire card is banana-soft (59:1838). Pick one meaning and neutralise the rest.
2. **Owner home has no primary action.** Three equal outlined buttons (51:966, 51:2082), and the third row "3 שאלוני מעקב" has no urgency marker, so red, banana and nothing do not form a clear scale. Add a hierarchy, or make the red row's action the single filled button.
3. **Workout lacks live-session states** (63:2970): no banana current-set row, no weight steppers (the DS has one, 130:1704), no pain-report entry, and the sticky bar covers a set row. Show an in-progress set and a pain path.
4. **Admin editor finish and states** (150:1902): "שמירת טיוטה" and "סקירה לפני פרסום" are both filled bordeaux; fields have no focus or error state or placeholders; "פתיחת פניות" touches the card edge in every state. Demote one primary and fix padding.
5. **Desktop layout and small text.** Empty lower halves and full-width stretched chips on 51:966 and 51:1042; landing price notes and captions around 11-13px (103:1666); the 390 landing needs a full-size check (103:1786). Cap content width, size the chips to content, raise captions to 14px.
