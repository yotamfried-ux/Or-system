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
