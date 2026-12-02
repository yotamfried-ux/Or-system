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
| U17 invite a trainee | 2 | email length + 0 | 0 | +1 invitation |
| U18 build, publish, assign | 4 | 1 + Hebrew name | 3 | assignment row |
| T32 visitor inquiry | 2 | 16 | 2 | lead row |

  - Limitation: `pressSequentially` with Hebrew characters does not emit countable keydown events, so Hebrew typing is under-counted.
