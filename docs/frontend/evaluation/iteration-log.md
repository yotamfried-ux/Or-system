# Iteration log — frontend review candidate

Each entry records the gap, its root cause, the change, and before/after evidence. Scores are expert review by an independent agent working from real screenshots (n=0 users). Automated checks were run on the local review stack.

## I0 — direction studies (2026-12-02)
- **Evidence:** [directions-review.md](../directions/directions-review.md).

| Study | Rubric A | Rubric B |
|---|---:|---:|
| Petal | 59.0 | 58.5 |
| Daybook | 60.5 | 58.5 |
| Tempo | 64.0 | 61.5 |

- **Landing, matched dimensions (out of 65):**

| Page | Score |
|---|---:|
| Momentus | 46.5 |
| FORM | 42.5 |
| Petal | 42 |
| Tempo | 39 |
| Daybook | 33.5 |

- **Decision:** a fusion called "Daybreak", with an original signature (a sunrise arc, since אור means "light").
- **Measurement defect found:** `html, body { overflow-x: clip }` hid real overflow. My sweep reported 0px at 390, while the reviewer saw the Petal clients page at 492px with the pain chip clipped.
  - Root cause: the clip on html/body.
  - Fix: removed the clip; the sweep now counts out-of-bounds elements.
  - After: the Petal clients page showed 65 out-of-bounds elements at 390. The study CSS was then fixed (chips wrap, cells shrink).

## I1 — Daybreak on the six core screens (2026-12-02)
- **Screens:** coach dashboard, clients, program builder, trainee home, active workout, landing. All run on real data at 390 and 1440 ([captures](../evidence/daybreak-i1/)).
- **Out-of-bounds probe:** 0 elements on 11/12 captures. The landing honeypot field was positioned off-screen.
  - Fix: use the clip technique instead.
  - After: 0.
- **axe (wcag2a/aa/21/22aa), 8 routes × 2 widths:**

| Finding | Severity | Route | Root cause | Fix |
|---|---|---|---|---|
| `aria-required-children` | critical | builder | a non-tab "add workout" button sat inside `role=tablist` | moved outside the tablist |
| `label-content-name-mismatch` | serious | `/privacy` | the link's aria-label did not contain its visible text | label now contains the visible text |

  - Before: 2 rule violations, on 4 route captures.
  - After: 0 violations.
- **Numeric oracle** (`tests/e2e/oracle-weekly.spec.ts`, expected values written by hand): failed on the first run.
  - A day with one completed and one partial workout showed only "בוצע", hiding the partial (violates N02).
  - Root cause: the day-state function checked "completed" first.
  - Fix: a day is "done" only when every workout completed. Otherwise the tally shows "1 בוצע · 1 חלקי".
  - After: the oracle passes. The DB, trainee home, reload and coach list all agree on 1/3, and a cross-role read returns nothing.
- **Bidi:** "ליווי Premium · 6 חודשים" rendered scrambled.
  - Fix: a `Bidi` helper isolates Latin runs.
- **CI** ([PR #9](https://github.com/yotamfried-ux/Or-system/pull/9)) was red because Vitest collected the Playwright specs. Two more defects surfaced while fixing it:
  - `typecheck` skipped `.tsx` files.
  - Fixed `+02:00` offsets broke date math around DST.
  - Fixes: `vitest.config.ts`, tsconfig now includes tsx, and Intl-based date helpers with DST unit tests. Failed reads now raise an error state instead of showing an empty list.
- **Independent visual review of I1** ([review.md](../evidence/daybreak-i1/review.md), fresh agent, frozen rubrics, n=0 users):

| Measure | Daybreak I1 | Best prior |
|---|---:|---:|
| Rubric A (EOS) | 62.25 | Tempo 64.0 |
| Rubric B (OR visual) | 66.25 | Tempo 61.5 |
| Landing, matched /65 | 44.5 | Momentus 46.0, FORM 44.5 |

  - Totals are **diagnostic only**: a hard fail was open (builder unreachable in the capture, see below). Target 95 and +10 over benchmark: **not met**.
  - Top engineering items: builder/navigation and a Hebrew 404; NOT TESTED evidence (keyboard, reduced motion, width sweep, motion); desktop workout layout and save-state wording; dashboard primary and week horizon; landing bands and mobile menu; clients adherence horizon and chip tone; trainee hero; typography.
  - Items only Or can close: real photography; approved copy.
- **Measurement defects found after the review:**
  - `capture-core.mjs` picked the "מאגר תרגילים" tab link (then a 404) instead of a program row, so the reviewer never saw the builder. Fix: select a link whose path is a program UUID; the tool now throws if none exists.
  - U17 asserted an absolute invitation count of 1, but the fixture had already created the existing trainee's invitation (received 2). Fix: assert before + 1. The UI flow itself worked.
  - The I1 captures in `daybreak-i1/` were re-taken after these fixes (no UI change in between). `3-program-builder-*.png` there is new and **was not reviewed**. I2 captures go to `daybreak-i2/`.
- **UX measurement, I1** (automated real-browser runs, both projects; raw rows in `evidence/raw/ux-measurements.jsonl`, not human times):

| Task | Clicks | Keys | Navigations | Verified in DB |
|---|---:|---:|---:|---|
| U01 start today's workout | 1 | 0 | 1 | session row created |
| U05 finish workout (4 sets) | 6 | 0 | 0 | state = completed |
| U17 invite a trainee | 2 | 24 (Latin email) | 2 | +1 invitation |
| U18 build, publish, assign | 4 | 1 + Hebrew name | 3 | assignment row |
| T32 visitor inquiry | 2 | 16 | 2 | lead row |

  - Limitation: `pressSequentially` with Hebrew characters does not emit countable keydown events, so Hebrew typing is under-counted.

## I2 — fixes from the I1 review, same six screens (2026-12-02)
Scope held to the six core screens, the shell and the 404 page (user instruction: no expansion before Daybreak is proven). Captures: [daybreak-i2/](../evidence/daybreak-i2/).

| Area | I1 finding | Root cause | I2 change | Evidence |
|---|---|---|---|---|
| Hard rule | "ציון נמוך בשאלון" chip on amber (yellow on a health signal, against OR AGENTS.md) | tone picked by severity, not by rule | neutral info chip with icon + words | clients captures |
| Hard rule | seed showed response times, an area and an Instagram handle nobody approved | invented placeholder content | bracketed "[… ימתין לאישור אור]"; handle removed | `scripts/review-seed.mjs` |
| Data truth | every weight 57.5 kg; the drop set did not drop | seed logged one load for all sets | per-exercise loads by set; leg press 80 → 64 → 51 (−20%) | DB query + workout capture |
| Data truth | "נשמר" did not say where | one word for device and server | "נשמר בשרת" / "נשמר במכשיר · שולחת לשרת…" / "נשמר במכשיר בלבד · N ממתינים לחיבור"; tests now wait for the server text | e2e |
| Workout 1440 | stretched phone column; nav tab unmarked | single-column layout at all widths | two columns, sticky summary (ring, current set, timer, finish/pain); "היום" tab marked during a workout | workout captures |
| Navigation | builder unreachable in capture; English 404 | capture bug; no `not-found` | capture fixed; branded Hebrew RTL 404 (status 404) | linkcheck: 43 links, 0 broken, 404 branded |
| Shell (found in I2) | the coach rail sat on the **left** — the end side in RTL; its surface stopped at one viewport in long pages | grid column order; sticky element height | rail moved to the start (right) side; surface drawn full height | dashboard/clients captures |
| Builder | tab labels "Aאימון" | flex trimmed the space before the isolate | non-breaking space | builder capture |
| Dashboard | two filled primaries; empty lower column; KPI tiles inert | — | urgent action is a strong outline (one filled primary per page); week horizon (sky panel, segments + words); tiles link to queue/agenda/week/clients | oracle step 5b |
| Clients | no per-day adherence; long mobile cards | — | 7-day marks by shape (done/partial/planned/missed/rest) + "x/y אימונים"; mobile hides plan/last/end (they stay on the client page) | oracle step 5 |
| Trainee home | hero arc cut by a hard edge; empty column at 1440; mixed date formats | arc drawn larger than its box | horizon drawing fully inside the box, sun-yellow only when the workout is today; "בהמשך" list; dates as 1.12.2026 | home captures |
| Landing | cropped arcs; flat equal sections; no mobile menu; FAQ far from the form | circles exceeded viewBox | arcs inside the viewBox, portrait rises out of the sun; full-bleed sky (services) and plum (plans) bands; FAQ beside the form; native `<details>` menu with "כניסה למתאמנות" under 900px | landing captures |
| Typography | 13px data text; serif unverified | — | data meta 14px; serif measured (below) | qual.json |

**Automated evidence, I2** (all local review stack, this revision):
- **e2e:** 16/16 pass on both projects. That covers the trainee workout, offline sync (U22), the oracle and the UX tasks.
  - The oracle was extended with hand-computed per-day values for the dashboard week horizon and the client 7-day marks: today has 3 planned, 1 done and 1 partial; 6 rest days.
  - Selector change: workout specs now target the exercise heading, because the new summary repeats the name.
- **axe:** run on 11 routes × 2 widths, now including the workout screen, an existing program and the 404.
  - It found 1 serious issue: `color-contrast` on the RPE hint in the yellow current-set row. It was already present in I1, but the workout screen had never been scanned.
  - Fix: ink text on that row. Result: **0 violations** in 22 scans (`axe.json` → `axe-after.json`).
- **Out-of-bounds probe:** 0 elements on all 12 captures at 390/1440 and all 24 sweep captures at 320/768/1024/1920 (`sweep/capture.json`).
- **Keyboard:** Tab traversal on 6 screens (`qual.json`). Every stop has a visible focus indicator and an accessible name, and there are no traps.
  - The first run flagged two things: the program-name input (its indicator was a colour change only) and missing `h1` on the builder and workout screens.
  - Fixes: a solid 3px focus border; a real heading on each screen.
  - The script's own name detection was also corrected to read wrapping labels.
- **Reduced motion:** 0 running animations and 0 elements with transitions on all 6 screens under `prefers-reduced-motion: reduce`.
- **Fonts:** Noto Serif Hebrew is loaded and computed on every display `h1`. The workout `h1` is deliberately the UI face.
- **UX tasks** (latest automated runs; I1 → I2):

| Task | Clicks | Keys | Navigations |
|---|---|---|---|
| U01 | 1 → 1 | 0 → 0 | 1 → 1 |
| U05 | 6 → 6 | 0 → 0 | 0 → 1 (server refresh after finish) |
| U17 | 2 → 2 | 24 → 24 | 2 → 2 |
| U18 | 4 → 4 | 1 → 1 | 3 → 3 |
| T32 | 2 → 2 | 16 → 16 | 2 → 1–2 |

  Efficiency did not change; I2 was a quality round, not a flow change.
- **Still NOT TESTED:**
  - human users;
  - physical devices and screen readers;
  - a motion video;
  - performance budgets;
  - Or's own photos and approved copy (owner items).

### I2 independent review ([review.md](../evidence/daybreak-i2/review.md); fresh agent, I1 scores withheld)

| Measure | I1 (reviewer 1) | I2 (reviewer 2) |
|---|---:|---:|
| Rubric A | 62.25 | 60.5 |
| Rubric B | 66.25 | 59.25 |
| Landing, matched /65: Daybreak | 44.5 | 37.75 |
| Landing /65: Momentus | 46.0 | 46.75 |
| Landing /65: FORM | 44.5 | 46.00 |

- **Reading the deltas honestly:** the two rounds were scored by different reviewers.
  - The engineering evidence improved on every axis that was measured: axe coverage, keyboard, reduced motion, sweep, oracle.
  - The scores still did **not** improve, and the landing page fell further behind both references, about 9 points behind the best. Momentus's and FORM's own scores held steady across reviewers, so the drop is not only reviewer variance.
  - **No improvement can be claimed.** Targets not met: ≥95, and +10 over benchmark.
- **New hard fails** (the I1 reviewer did not raise these, but they were already present in I1):
  - **H1:** core-screen actions lead to honest "not built" pages. These include the primary "שיבוץ אימון", the pain-report follow-up (client profile), check-in, export, and 4 of 6 coach and 4 of 5 trainee nav items. **Open**, because fixing it means building more screens (see report).
  - **H2:** the expired-health banner linked to a missing route (404). **Fixed:** it now points to the account page.
  - **H3:** at 320px the builder's number fields clipped "120" to "0", and the page-level probe could not see it. **Fixed:** two fields per row with visible captions. The probe now also counts clipped field values: before 17, after 0 numeric. The one remaining hit is a free-text note that scrolls inside its field.
- **Top changes in the review:**
  - [ENG] Finish or hide placeholder actions.
  - [ENG] Pain report reachable on mobile from the timer bar.
  - [OR] Real photos (about +6 on B).
  - [OR] Approved copy and plan terms.
  - [ENG] Landing recomposition and display typography.

## F1 — functional completeness of the core journeys (2026-12-02)
Owner decision after I2: complete the screens and actions the core journeys need. Nothing is hidden or disabled to pass a gate. Daybreak is no longer binding; the new pages use the existing tokens with minimal styling, and the loaders live in `src/lib` so new art directions can recompose the same data.

**Measure 1: functional completeness.** These are tracked separately from visual quality and UX efficiency.

| Measure | Before F1 | After F1 |
|---|---:|---:|
| Unbuilt targets reachable from the core screens, per role (`tests/tools/completeness.mjs`) | 11 | **0** |
| Corpus tasks passing end to end with a DB assertion | 5 (U01, U05, U17, U18, T32) + oracle | **13** (adds U07, U08, U10, U12, U15, U16, U21, T29) |
| e2e tests (both projects) | 16 | **32/32 pass** |
| Built routes rendering without an error boundary or JS error (`smoke-routes.mjs`) | — | 18/18 |

**Built in this round:**
- **Coach:**
  - Client profile: pain-report detail, "mark as read", open chat, schedule, tabs, and starting a membership from the plan catalog (T24, owner).
  - Messages (inbox and thread, idempotent send).
  - Calendar: week view, schedule, move, cancel.
  - Reports: business report, plus the real customers export with TOTP step-up and a one-time download.
  - Settings: display name, landing status, leads inbox with status changes (T33), booking policy view.
  - Exercise library: create, edit, archive.
- **Trainee:**
  - Check-in, mirroring the server validation and protein mode.
  - Calendar: move and cancel within the booking policy.
  - Progress: measurements and history.
  - Account: cancellation request and withdrawal, health renewal, consents, privacy request.
  - Onboarding: details, health declaration, terms, complete.

**Defects found while building:**
- `health_status_v1` returns `{state, declaration_id, expires_on}`, but trainee home read `declaration.state === "expired"`. The expired-declaration banner had never appeared. Fixed.
- The coach attention queue called `health_status_v1`, which is trainee-only. The call always failed with `relationship_unavailable` and the error was swallowed, so the health items never existed. Removed. By backend policy the coach cannot see health declarations: the RLS read policy is trainee-only, and clearance review is `service_role` only.
- Onboarding step 1 saved without an email. The server checks required fields only on completion, so the gap appeared at the last step. Fixed: the account email is prefilled, and step 1 validates the same fields the server requires.
- At 320px the trainee calendar rows overflowed by 3px. Fixed.
- **Measurement-tool defects, my own:**
  - The keyboard checker keyed elements by their first 120 characters of HTML, so identical checkboxes collided and traversal stopped early. It also flagged native date/time segments as traps. Fixed with a unique key per element and segment awareness. The I2 keyboard numbers may have been cut short by the same bug, so treat them as lower bounds.
  - Two journey tests raced a pending server action. Fixed by waiting for the server-confirmed state.

**Gates on this revision:**
- axe: 0 violations in 56 scans (28 routes × 390/1440).
- Width sweep: 92 route × width checks at 320/390/768/1440, with 0 overflow, 0 out-of-bounds elements and 0 clipped numeric fields.
- Keyboard: 13 screens, no missing focus indicator or name, no traps.
- Reduced motion: clean.
- Links: 42, 0 broken. 404 page branded.
- Lint and typecheck: clean.

**Not complete (honest states, not hidden):**

| Item | Task | State |
|---|---|---|
| Coach review of medical clearances | T35 | **BLOCKED** by backend design (service role only; health data is trainee-only) |
| Consent changes | U13 | **BLOCKED by policy**: every optional purpose is inactive until legal approval. The page says so. |
| Progress photos | U09 | **NOT BUILT**: the private-media upload flow is not connected; the page states it and collects nothing |
| Landing content editor | T31 | **NOT BUILT**; stated on the settings page |
| Booking-policy editor | T28 | **NOT BUILT**; stated on the settings page |
| Payments ledger UI | T25 | **NOT BUILT** |
| Group sessions | T30 | **NOT BUILT** |
| Coach PI controls | U20 | **NOT BUILT** |
| Real export download | T26 | **NOT TESTED in e2e**: it needs the owner's TOTP |

## V-round 1 — frozen before any alternative is built or scored (2026-12-02)
- **Basis:** [visual-research-v2.md](../research/visual-research-v2.md), the measured root cause. Ranked:
  1. No imagery.
  2. One bordered panel for everything.
  3. Flat type hierarchy in the app and at 390.
  4. Exploration that only changed the skin, then refinement that locked the structure in.
  5. Data shown as text, not drawn.
- **Candidates:** H-B "Light as data" and H-C "Poster fields". Each is built as a review-only variant on the real routes and data. Scope: landing, trainee Today and coach Today, at 390 and 1440.
  - H-A "Editorial Light" is **BLOCKED: imagery**. Licensed photo hosts can't be reached from this environment (the licence page is unreadable here, and the internal search endpoint was refused). AI generation would spend Figma credits, which is not authorized. H-A will not be scored with empty slots.
- **Structural check before review:** each variant must move the numbers its hypothesis targets (bordered share, largest element in the first viewport, type ratio at 390, data-viz share), measured with the research script. A variant that does not move them is fixed or dropped before review.
- **Blind panel:**
  - Seeded once; Noa's workout opened once beforehand.
  - I1 (own commit), I2 (own commit), H-B and H-C captured back to back with the same tool and widths.
  - Momentus and FORM come from shots-v2.
  - Random IDs, shuffled order, one duplicated image for self-consistency.
  - At least 3 fresh reviewers on one frozen prompt with the existing Rubric B weights and the landing /65. Reviewers get no access to `docs/frontend/**` or git history.
- **Separate measures:**
  - **Visual:** Rubric B, plus the landing /65.
  - **Functional:** completeness gate plus corpus tasks passing.
  - **Efficiency:** clicks, keys and navigations per task, per variant.
- **Meaningful gain:** a variant's mean Rubric B must beat I2's mean by **≥5 points and by more than the reviewers' spread** (max−min across reviewers for that candidate).
  - "+10 over benchmark" is assessed only on the landing /65 (Momentus, FORM).
  - App-screen benchmark comparison is **NOT MEASURED**: no clean capture of a comparable app exists.
- **Decision rule:**
  - If a variant clears the bar, extend it to the remaining core screens and the F1 pages.
  - If none clears it, change the approach (for example imagery-led H-A once images exist, or a different structure). Re-tuning the same variants does not count.
  - No fusion of directions before scores exist.

### V-round 1: build and structural evidence (before the panel)
- **Built:** H-B and H-C, on the landing, trainee Today and coach Today. Both run on the real routes, loaders and actions behind the review-only cookie (`src/lib/variant.ts`, `src/components/variants/*`). I2 remains the default.
- **Structural check** (`tests/tools/variant-metrics.mjs`, using the research measure; raw in `evidence/v1/variant-metrics.json`). The largest first-viewport element is a share of the viewport, with its type in brackets.

| Surface @ width | Metric | I2 | H-B | H-C |
|---|---|---:|---:|---:|
| trainee @390 | type ratio | 2.0 | 2.86 | **6.88** |
| trainee @390 | largest first-viewport element | 0.20 (panel) | **0.39 (SVG dial)** | **0.58 (colour field)** |
| trainee @1440 | type ratio | 3.14 | 4.25 | **12.9** |
| coach @390 | drawn data (SVG ≥48px) share | 0 | **0.057** | 0 |
| coach @1440 | drawn data share | 0.003 | **0.087** | 0 |
| landing @1440 | type ratio | 5.25 | 7.75 | **11.0** |
| all six | boxed containers (four-side border, not a pill control) | 3–10 | **0** (landing: 4 form inputs only) | 3–7 (square buttons and inputs only) |

  - **Not met:**
    - The landing still has 17–21 distinct surface treatments, against targets of ≤12 (H-B) and ≤8 (H-C). The nav, lead form and footer are shared.
    - The H-B landing's largest first-viewport element is 0.23 (product shot), against a target of 0.35.
    - H-C's colour field fills the whole viewport, and the research metric deliberately ignores elements over 90% of the viewport.
  - Measurement note: the first bordered-share computation counted row hairlines and pill buttons as boxes. It was replaced by a boxed-container count.
- **Gates per variant (same revision):**
  - Completeness: 0 unbuilt targets for H-B and H-C.
  - axe: 0 violations, after fixes for H-B (scroll region not focusable) and H-C (contrast of secondary text on its darker sky).
  - Width sweep: 92/92 pass under each variant. A real defect surfaced here: `.stack` grid items grew to their min-content width at 320px with the wider fonts. Fixed globally with `min-width: 0`.
  - Keyboard: clean. e2e: 32/32 per variant. The oracle is variant-aware: same hand-computed numbers, variant markup.
- **Efficiency per variant** (clicks/keys/navigations per corpus task): identical across I2, H-B and H-C for all 14 measured tasks. The variants change composition, not flows.
- **Defects found along the way:**
  - The lead rate-limit message told visitors to "contact on Instagram", but no handle exists (it was removed as unapproved). The copy is fixed.
  - T32 shared the 5-per-hour lead limit across runs from 127.0.0.1. The test now deletes only its own earlier synthetic leads.
- **Blind round conditions:**
  - One reseed, and Noa's workout opened once beforehand.
  - Captured back to back with `tests/tools/blind-capture.mjs`: I1 (commit `0e49e87`, own server), I2 (commit `3d0b298`, own server), H-B and H-C (current, cookie), with reduced motion and identical viewports.
  - The I1 worktree got `devIndicators: false` so captures are comparable (capture condition only).
  - The Momentus and FORM landings come from shots-v2.
  - All images were re-encoded identically as JPEG under random IDs, in shuffled order, with I2 duplicated under a second ID. The key is kept outside the package.

### V-round 1 pilot (1 blind reviewer): invalidated, kept as evidence
Raw files are in `evidence/v1/blind-pilot/`, with the ID key, decoded below.

| | I1 | I2 | I2 duplicate | H-B | H-C | Momentus | FORM |
|---|---:|---:|---:|---:|---:|---:|---:|
| Rubric B /100 | 63.5 | 71.0 | 71.0 | 67.5 | 69.0 | — | — |
| Landing /65 | 41.0 | 44.5 | 44.5 | **51.5** | 50.0 | 45.5 | 49.0 |

- **Self-consistency:** the duplicate got identical scores.
- **Why invalidated:**
  - **Real defects in both variants at 390:**
    - The rail's background band was painted behind the coach content, because the variant CSS was not limited to ≥1024px. Text sat dark on navy or burgundy.
    - The plans table was cut off.
  - **Capture artifact for every candidate:** full-page stills put the fixed bottom bar mid-page.
- **Fixes:**
  - Rail band only at ≥1024px.
  - Stacked plan blocks below 700px.
  - The capture now grows the viewport to the document height before the still.
- **After the fixes:** gates re-run (axe 0 and sweep 92/92 for both variants), every candidate recaptured, and the package rebuilt with new IDs, a new shuffle and a different duplicate (H-B) for the panel.
- **Data artifact the pilot noticed, identical for every candidate:** all of today's coach sessions read the same time. The seed schedules "today" relative to the seeding moment.
- **Panel run 2 (reviewer P1): invalidated by my own capture fix.**
  - **What went wrong:** growing the viewport to the document height stretched every `100dvh` hero into thousands of empty pixels. The reviewer saw "3000px of empty blue" on product landings, so their landing scores fell to 32–42. The benchmarks were unaffected, since they were captured separately. This is an evaluation-condition failure, not a design result. Raw files are in `evidence/v1/blind-run2/`.
  - **Fix:** the viewport stays normal, and each fixed bar is pinned to its anchored document edge just before the still.
- **Before the final panel:** H-B now shows the urgent queue first on phone and tablet; it had appeared below the heatmap. This was visible in the recapture. The package was rebuilt with new IDs, a new shuffle, and H-C as the hidden duplicate.

### V-round 1: final blind panel (3 reviewers, identical conditions). Result: no candidate clears the bar
Raw scores, the ID key and the decoded table are in `evidence/v1/blind-final/`. Spread = max−min across F1–F3.

| Candidate | Rubric B (F1/F2/F3) | Mean | Spread | Landing /65 (F1/F2/F3) | Mean |
|---|---|---:|---:|---|---:|
| I1 | 70 / 70 / 66 | 68.7 | 4.0 | 48 / 44.5 / 40.5 | 44.3 |
| **I2** | 74 / 74 / 73.5 | **73.8** | 0.5 | 50 / 48 / 48 | **48.7** |
| H-B "Light as data" | 77 / 75 / 76.5 | **76.2** | 2.0 | 48.5 / 45.5 / 48.5 | 47.5 |
| H-C "Poster fields" | 72.5 / 72.5 / 75.5 | 73.5 | 3.0 | 47 / 47 / 52 | 48.7 |
| H-C hidden duplicate | 72.5 / 72.5 / 75.5 | 73.5 | 3.0 | 47 / 47 / 52 | 48.7 |
| Momentus (benchmark) | — | — | — | 48.5 / 47 / 45.5 | 47.0 |
| FORM (benchmark) | — | — | — | 48.5 / 48.5 / 48.5 | 48.5 |

- **Self-consistency:** every reviewer gave the hidden duplicate the same scores as its original.
- **Decision rule (frozen beforehand):** a gain over I2 must be ≥5 and larger than the spread.
  - **H-B:** +2.3 over I2. Larger than the spread (2.0) but under 5, so **FAIL**. All three reviewers ranked it first on Rubric B, as the closest fit to R03.
  - **H-C:** −0.3, so **FAIL**.
- **Landing against the benchmarks:** every candidate sits within ±1.2 of FORM and Momentus. **The +10 target is not met by anything.** The reviewers' common reason: no imagery, and plans shown as a bare table.
- **Ceiling of the method:** Rubric B caps interaction at 6/10 and accessibility at 7/10 from stills. The best Rubric B any candidate can reach from screenshots is therefore about 94.5, so ≥95 cannot be demonstrated this way. It needs evidence beyond stills: motion recordings, interaction videos, or real users.
- **Consequence under the rule:** the approach changes. H-B and H-C are not re-tuned and not extended.
  - **What the evidence points to:** imagery is root cause #1 and the reviewers' stated landing penalty. The next approach is the imagery-led H-A, which is BLOCKED until licensed or owner-approved images are available.
  - **Worth keeping from H-B as an instrument candidate, not a direction:** the coach week chart plus client × day heatmap, and the trainee day dial. Reviewers named them as the strongest R03 fit. Its weakness: chart labels about 9px at 390, on the edge of readable.
- **Data artifact visible to all reviewers, identical for every candidate:** all of today's sessions show the same time, because the seed schedules relative to the moment of seeding. Not counted.

## H-A built, plus review-deployment preparation (2026-12-02/03)
- **H-A "Editorial Light"** is built now that the owner approved Figma AI credits.
  - **Imagery:** 6 temporary AI images (no faces, no text) in `public/temp-imagery/` with a manifest. Each is labelled "תמונה זמנית" on the page.
  - **Landing:** full-bleed photo hero, alternating photo and colour rows, distinct plan cards with one inverted.
  - **Trainee:** photo header plus week dial.
  - **Coach:** the H-B desk on a light canvas.
  - **Gates:** axe 0, sweep 92/92, completeness 0, keyboard clean, e2e 32/32. The oracle run that first failed had crossed local midnight and passed after midnight.
  - **Blind panel for H-A:** NOT YET RUN.
- **Review deployment mode:**
  - `REVIEW_DEPLOYMENT=on` enables the variant switcher on a deployed build: a thin in-flow strip at the top. A first version was fixed-position and covered buttons on mobile, which e2e caught.
  - `/review` gives Or an explanation and one-click demo logins on synthetic accounts.
  - The seed accepts a remote project only when it is explicitly named (`OR_SEED_REMOTE_REF`) and both its URLs match.
  - Deployment check `tests/tools/review-deploy-check.mjs`: 42/42 against a real production build (`next build` + `next start`).
- **Defects found:**
  - The variant switch redirect became an absolute `localhost` URL in production, so the cookie was lost. Replaced by a relative client refresh.
  - A stale production server held port 3200 and served an old build during the first checks.
- **Evidence correction:** earlier "production build passed" notes came through an output-condensing shell wrapper that short-circuited `next build` (215 ms, "1 route"). Those builds may not have run. A real build (`rtk proxy npx next build`) now succeeds on this revision. Earlier claims count as NOT VERIFIED.
- **Backend for the preview:** a new paid Supabase project `or-review` (ref `efmzcvjrhrfuttqjtwro`, eu-central-1, owner-approved).
  - Migrations and the seed run there via the handoff prompt `docs/deploy/vercel-review-prompt.md`. The owner chose to delegate the Vercel/Supabase-token steps to another agent.
  - Status: **BLOCKED** until that agent runs the steps and returns a URL.
- **UX note:** U18 failed once under full-suite load (publish confirmation not shown in time) and passed on rerun. Recorded as **FLAKY**.

## UI round 2: each design refined on its own terms (owner request: font and finish)
The owner asked to keep all four designs (current I2, A, B, C) and improve each one separately, so the client can choose what to keep from each.

**Root cause of the font complaint (measured, `tests/tools/type-audit.mjs`).**
- Before the root-layout fix, the A, B and C fonts loaded only on three screens. Every other screen fell back to system fonts.
- Each design used 50 to 58 distinct size/weight/family combinations. Body text ran at 13, 13.5, 14, 15 and 16px in up to four weights each, including a non-standard 650.
- Text under 13px appeared in places: H-B/H-A chart labels at about 7.7px on phones (the SVG viewBox scaling), and heat-map dates at 10.8px.

**Shared fixes (all designs).**
- Fonts load app-wide.
- Text rendering: smoothing and kerning, with Hebrew body line-height 1.55.
- The review strip is one scrollable row on phones. It went from about 140px to about 44px.
- Measurement history is a compact card grid on phones instead of a tall label list.
- The client-profile summary cards are equal height.
- The H-B/H-A week chart labels are no longer clipped (the tallest bar's label sat at y<0). On phones they are now 12.5px or larger.

**Per design.**
- **I2 Daybreak:** serif display at 600 with tighter tracking, and calmer section heads.
- **H-A Editorial:** light serif (300) only at 40px and above, 400 below. Section heads use the editorial serif at 500. The Rubik strong weight is 500, because 600+ reads heavy in Hebrew. Inputs are hairline. On phones, the hero photo fades into the page so the overlapping H1 and eyebrow stay legible.
- **H-B Data:** the Rubik strong weight is 500, figures are tabular, and section heads are quiet. Heat-map dates are now 12px. Inputs are hairline.
- **H-C Poster:** Assistant body at 450 and strong text at 700–800, so it holds up next to Suez One. Suez One is kept to poster sizes only. The attention band is a soft red field with a red rule and figure, no longer a fully saturated alarm block.

**Review strip on phones.** A first attempt used one scrollable row, which pushed the "view as" buttons off-screen; the advisor caught it. It is now two rows (designs, roles). At 360 and 390, all 9 controls are inside the viewport with no overlaps, at 74px tall (it was about 140px).

**Type audit before → after** (distinct size/weight/family combinations; text under 13px):
- i2: 50 → 51. Under 13px, only tab-bar labels (12px) and day-state words (11.5px) remain.
- A: 58 → 62. B: 58 → 63. The count rose because the new 500 strong weight now sits alongside 600/700 that are still used in component CSS. Chart labels went from about 7.7px to 12.5px or more, and heat-map dates from 10.8px to 12px.
- C: 55 → 54.
- Open item: collapse component-level 600/650/700 into each design's strong weight. The count is not yet reduced, and this is not claimed as fixed.

**Against the frozen benchmarks** (own review, not blind or independent). Compared with `benchmark/shots-v2` BM01 Hevy Coach (client app), BM07 FORM and BM09 Reps (landing):
- **I2:** the cleanest of the four, but the hero card (gradient plus sun) is still the most generic. The landing still shows the "photo of Or" placeholder art. Remaining: an owned hero.
- **H-A:** the strongest editorial impression, at the level of FORM's photo-led hero. It depends on temporary photos; real photos of Or are required before launch. On the trainee screen the photo pushed the workout title to mid-screen. Fixed: on phones the photo height is capped, so the title, start button and Or's note are in the first view.
- **H-B:** the ring is a distinctive, owned element that no benchmark has. The light display headline (300) is elegant but less forceful than the benchmarks' bold heads.
- **H-C:** the closest to the benchmarks' bold, single-message heads (Reps, Hevy), with a clear poster identity. The coach desk is dense; the band colours carry the hierarchy.

**Defect found by the gates and fixed (not a regression from this round).** T29 (coach schedules from the calendar) failed intermittently on desktop, 1 in 5–6 runs.
- Root cause, proven by logging the action input: the test filled the date before React hydrated the form, React reset the date to today, 10:30 was already past, and the database rejected it as `invalid_workout_schedule`.
- The test now waits for network idle before filling. This is a sync step only, with no assertion change.
- Users now get a clear message for a past time ("המועד שנבחר כבר עבר…") instead of the generic error.
- T29 passed 12/12 in isolation after the fix.

**Gates on this revision.**
- typecheck PASS; unit tests 27/27 PASS; lint NOT TESTED (eslint has no working config in the repo).
- axe: 0 violations on 56 page×width checks per design (i2, a, b, c).
- Route sweep: 92/92 per design. Completeness: 0 unbuilt targets per design.
- Production build (`rtk proxy npx next build`): compiled successfully. A clean `next start` on :3200 passed review-deploy-check 42/42.
- e2e per design: see the next line.

## Owner decision: Excel export without an authenticator code (2026-12-03)
The owner decided that the customers and financial Excel exports must work without an authenticator-app (TOTP) step-up.
- Migration `20261203000000_export_without_step_up.sql` redefines `or_private.request_export` and `claim_export` with `require_owner(false)`. A live owner session is still required, and scope validation, rate limits and audit are unchanged.
- The pgTAP assertion was updated to the new contract (an export without step-up reaches scope validation), and the panel no longer asks for a code.
- Every other step-up-guarded owner action (plans, payments, rights, subject access) is unchanged.
- e2e per design, final run after the T29 fix: i2 32/32, A 32/32, B 32/32, C 32/32 PASS. Before the fix, the first runs of i2 and B were 31/32 (T29 FLAKY, root cause above).
- axe re-run after the two-row strip and the H-A photo cap: 0 violations on 56 page×width checks per design (i2, a, b, c).
