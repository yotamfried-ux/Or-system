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
- **Independent visual review of I1:** pending (`../evidence/daybreak-i1/review.md`).
