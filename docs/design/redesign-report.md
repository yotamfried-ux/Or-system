# Redesign report — Wellness Fusion (2026-12-01)

Figma-only redesign of V6 Editorial Wellness. No frontend code was written; `design/prototypes/` holds two static lint renders, marked "not product code". Status vocabulary: VERIFIED / FAILED / PARTIAL / NOT TESTED / BLOCKED. All quality scores are expert review (n=0 users).

## Process (what actually ran)
| Step | Evidence | Status |
|---|---|---|
| Restore point | `v6-restore-snapshot.json` (variables, components, timestamp 2026-12-01T16:39:34Z) + Figma automatic version history. A *named* version cannot be created through the API. | PARTIAL |
| Baseline audit | `scripts/figma-audit.js` → `v6-baseline-metrics.json` | VERIFIED |
| Research | `docs/research/ui-ux-redesign-research.md` (sources labelled inspected / prior knowledge / not accessed) | VERIFIED |
| 3 directions × 5 screens | Built in a sandbox section, scored independently: `directions-review.md` (A 3.85, B 3.30, C 3.25, baseline 3.00) | VERIFIED; sandbox deleted at the end |
| Direction choice | `direction-decision.md`: fusion on A + B's meaning tiles + C's serif headings | VERIFIED |
| Design system in Figma | Section "00 · מערכת העיצוב" | VERIFIED (structure) |
| Applied to all screens | Text styles 100% of 6,784 texts; radii normalised; tokens remapped; key screens hand-restyled. Read-only scan of all 446 frames: 0 text-text overlaps and 0 text-instance overlaps in absolute-layout parents; 0 fixed-size texts clipped after the font change; 0 texts past a clipping parent | VERIFIED (structure); visual review on ~15 key frames only |
| Impeccable | `context`, `concept-seed` (degraded: roll service unreachable), critique rules; `detect --json` on both renders → 0 findings | VERIFIED |
| Hallmark sloplint (static + render tier) | `tool-runs/hallmark-*.txt`, screenshots in `tool-runs/hallmark-shots/` | landing 0 FAIL / 3 REFLEX; workout 1 FAIL (kept on purpose, see below) |
| UI UX Pro Max | `uipro-cli` 2.2.3 bundled search run → `tool-runs/ui-ux-pro-max-design-system.txt`. Its pick (dark #1F2937 background, orange, Caveat) contradicts Or's pinned brief, so it was rejected; only its pre-delivery checklist was used. | VERIFIED (ran); recommendation REJECTED |
| Width sweep 320/360/390/412/430/768/1024/1440/1920 | Playwright on both renders: no horizontal scroll, no element outside the viewport, no control under 44px, reduced-motion zeroes transitions (`tool-runs/width-sweep.json`) | VERIFIED (renders only) |
| Independent re-score of the result | `redesign-review.md` | see that file |

## Before / after (identical audit script)
| Metric | V6 before | After | Note |
|---|---:|---:|---|
| Screen frames | 440 | 446 | +6 landing-admin states |
| Texts on a text style | 0% | 100% | 17 styles |
| Font families | 1 (Heebo) | 2 (Frank Ruhl Libre 577 headings, Rubik 6,207) | |
| Distinct font sizes | 31 | 10 | |
| Distinct corner radii | 8 | 4 (8/12/20/pill), all bound to variables | |
| Fills bound to variables | 100% of 3,739 | 100% of 3,878 | |
| Colour variables | 14 flat | 21 semantic aliased to 19 primitives (+14 spacing/radius/size) | |
| Component sets / components used in screens | 9 main components | 14 sets with variants and states | |
| DS action instances under 44px | 0 of 1,332 | 0 of 1,407 | |
| Hebrew multi-line text left-aligned | 0 | 0 | |
| Root-child overflow | 0 | 0 | |
| Contrast flags (automatic) | 9 | 9 | same Premium-card false positive in both; visual 13.4:1 |
| True duplicate screens | 0 | 0 | the script's 6 "duplicate keys" are owner vs trainee calendar/messages |
| Navigation paths (22 tasks, 66 min. transitions) | recorded | unchanged structurally | re-measurement BLOCKED (prototype links unreadable here) |

**Token contrast (computed):** bordeaux on smoky 5.85, on sky 8.05, on banana 11.98, on cream 12.57; secondary on white 8.29; tertiary #766669 on white 5.42 (darkened from 4.25); urgent on white 6.57, on urgent-soft 5.75; success on success-soft 5.90; link on cream 6.37. Smoky and sky are surfaces only, never text.

## What changed on the screens
- **Owner home (all widths):** the nested "השבוע שלך" panel removed; three meaning tiles (sky = schedule, smoky = progress, cream = people) with icons. Pain row = red title + alert icon; ending-soon row = banana marker. Frank Ruhl greeting and section heads.
- **Customers (all widths):** invite and Excel export moved to the top, aligned to the reading start. Filter tabs are now 44px pills (selected = bordeaux). Each row has a status chip: active = neutral; questionnaire waiting / ending soon = banana; urgent = red + icon.
- **All 33 tab groups:** the same pill filter style.
- **Trainee today:** the next workout is the sky hero with the single primary action. The week card is plain. The next day is banana (focus now).
- **Workout (section 08, 75 cells):** done sets on success-soft instead of cream. The timer action is secondary wherever a finish primary exists (15 swaps), so one primary per screen.
- **Landing (3 widths):**
  - Ordinal 01/02/03 removed (Hallmark/rubric hard fail) and replaced with service icons.
  - Redundant eyebrows removed; dashes in copy replaced.
  - One banana CTA in the hero. Prices still "published after Or's approval".
- **Landing admin:** status chip, an "עריכה" action per content block, and new states: edit section (labelled fields with honest hints), published (success banner), publish error (red banner that says the draft is safe, "לנסות לפרסם שוב").
- **Catalog:** a short review path with node links at the top of "00 · התחלה כאן". The existing prototype map is untouched.

## Motion (spec — Figma prototype wiring BLOCKED)
- State changes (set done, chip/tab select, banner in): 150–250 ms, `cubic-bezier(.2,.7,.2,1)`, opacity plus ≤4px translate.
- Press: scale .98 at 120 ms. Rest timer: number change only, no pulsing.
- `prefers-reduced-motion: reduce`: no transforms; durations 0 ms. Verified in the render via Playwright.
- No celebratory confetti and no streak-loss animation.

## Deliberate exceptions
- Workout render keeps "נתוני הדגמה. שמירה אמיתית אינה מתבצעת כאן." (Hallmark rule 54, eyebrow). This is a prototype honesty notice and is not removed.
- Hallmark landing REFLEX items (section mass, section gap at the form) are advisory layout notes. They are left for the frontend phase.

## Honesty notes
- The 4.00 result score comes from one expert-review agent working from screenshots. Every area got a 4. The 390 landing was judged from structure, because the capture was too small.
- The sandbox direction frames were deleted, so the node IDs cited in `directions-review.md` no longer resolve. The deletion happened without the named Figma version the user was asked to create; restoring them depends on Figma's automatic version history (the JSON snapshot does not hold the direction frames).
- The page is renamed "OR · Wellness Fusion — הגרסה הפעילה". Frame names keep the "OR V6 /" prefix; links use node IDs, so this is cosmetic.
- Admin rows at 390/768 wrap their descriptions instead of truncating them, so no information is hidden.
- `docs/design/figma-backend-action-map.md` is an unreviewed partial agent output. It is left uncommitted.

## Not done / limits
- Figma prototype links for the 6 new admin frames: BLOCKED (interactivity API unavailable). The frames are reachable from the review path text links.
- Per-frame visual review of all 446 frames: NOT TESTED. Global transforms were verified on key screens only.
- Human usability testing: NOT TESTED (n=0).
- Named Figma version: BLOCKED via API. Restore relies on automatic history plus the JSON snapshot.

## Needs human approval (Or)
1. The direction: banana as the single "focus now" signal; serif headings.
2. The real photo, the "about" text, prices and plan terms.
3. Legal pages and copy.
4. Whether the timer or the finish action should be primary during an unfinished workout.
5. Permission to start the frontend.

## Independent result review
[redesign-review.md](redesign-review.md) uses the same rubric. Weighted PEQG: **4.00 vs 3.00 baseline**, with every area at 4. Hard-fail check: **PASS** (grey captions not instrumented).

Fixed after the review:
- Owner home has one filled primary (the pain-report action, 3 widths).
- The admin edit state has one primary ("שמירת טיוטה").
- "פתיחת פניות" no longer touches its card edge (9 frames).

Still open:
- Desktop empty lower area and full-width chips on owner home and customers.
- Captions of 12–13px.
- The workout sample frame shows a finished session. In-progress states live in other section 08 frames and were not re-reviewed.
- Banana is used for both "questionnaire waiting" and "ending soon". Both fit "needs action soon", but Or should confirm.

## Token rename map (frontend contract)
The existing colour variables were renamed in place, so their IDs and all bindings are unchanged. Older handoff docs and `figma-handoff-manifest.json` use the old names.

| Old | New (semantic) | Primitive |
|---|---|---|
| canvas | surface/page | offwhite/50 #FAFAF7 |
| white | surface/card | paper/0 #FFFDF8 |
| ink | text/primary | bordeaux/900 #46242A |
| muted | text/secondary | bordeaux/700 #63474B |
| blue | tile/sky | sky/300 #ABCBE9 |
| pale | tile/sky-soft | sky/100 #E5EFF8 |
| sand | border/subtle | stone/200 #D9D5D0 |
| peach | tile/cream | cream/100 #F8F7E6 |
| yellow | focus/banana | banana/200 #FFF1B8 |
| dark | action/primary | bordeaux/900 #46242A |
| green | status/success | green/700 #216747 |
| red | status/urgent | red/700 #B42318 (was #9B3434) |
| control/border | border/control | bordeaux/500 #766669 |
| periwinkle | tile/smoky | smoky/400 #96ABD2 |

New tokens:
- text/link, text/tertiary, text/on-primary
- focus/banana-strong
- status/urgent-soft, status/success-soft
- surface/sunken
- space/4–64, radius/sm·md·lg·pill, size/target-min (44) and size/target-primary (52)

Web code syntax: `var(--or-<name with dashes>)`.
