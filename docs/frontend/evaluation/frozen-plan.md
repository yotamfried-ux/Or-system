# Frozen evaluation plan — frontend review candidate (2026-12-02)

Frozen before any design optimization, per [benchmark contract §3](../../specification/frontend-benchmark-qualification.md). Criteria, tasks and comparators below must not be edited to pass. New items get new IDs and a dated note.

## Comparators
- Evidence: [benchmark-evidence.json](../benchmark/benchmark-evidence.json) and [README](../benchmark/README.md). These are public pages only, captured 2026-12-02 with headless Chromium 158.
- Every app-internal task metric for Hevy, Hevy Coach, Everfit, TrueCoach, Future, Headspace, NTC and Fitness+ is **NOT MEASURED**: those flows need an app, an account or a paid plan.
- The only runtime-comparable tasks are public website journeys, against BM07, BM08, BM09, BM12 and BM05:
  - clicks to plans or pricing;
  - clicks to the inquiry form;
  - first-viewport CTA size;
  - overflow at 390px;
  - lab LCP.
- Where no measurement exists, OR is judged against an absolute target, and no superiority claim is made.

## Tasks
- [task-corpus.json](task-corpus.json) holds U01–U22 plus T23–T36, each with role, start condition, data, intended outcome, mandatory confirmations, end condition and benchmark counterpart.
- Holdout tasks are authored by an independent agent at qualification time.

## Rubric A — Engineering-OS product experience (100)
| Domain | Weight |
|---|---:|
| Audience fit and differentiation | 15 |
| Content clarity and trust | 20 |
| Task and information architecture | 20 |
| Visual hierarchy and brand expression | 10 |
| Interaction and motion | 10 |
| Accessibility and localization | 15 |
| Resilience and recovery | 5 |
| Lifecycle and measurement | 5 |

## Rubric B — OR visual excellence (100)
| Domain | Weight |
|---|---:|
| Fit to Or's taste | 20 |
| Composition | 15 |
| Originality and brand identity | 15 |
| Usability | 15 |
| Typography | 10 |
| Interaction quality | 10 |
| Responsiveness | 5 |
| Accessibility | 5 |
| Visual consistency | 5 |

**Scoring:**
- Each domain gets 0–10 with written evidence: screen, state, width and element. Domain points = weight × score / 10.
- Every domain is reported separately, so a failed domain cannot be averaged away.
- Scores come from independent reviewer agents looking at real Playwright screenshots of the same screens, states and widths. This is expert critique, not a user panel (n=0).
- Target: ≥95 on each rubric, plus a ≥10-point lead over the best *scored* reference where that is possible. References are scored from public screenshots on matched dimensions only.

## Hard failures (override any score)
- A critical task cannot be completed.
- Incorrect data, lost data, or a duplicate write.
- Unauthorized exposure of data.
- A critical or serious axe violation, or a keyboard trap.
- A missing safety control: urgency shown by colour alone, or banana/yellow behind medical content.
- A false claim, or a fabricated price, testimonial or credential.
- A simulated success with no server confirmation.
- A production-sensitive action without authorization.

## Gates
- **Efficiency:**
  - All critical tasks succeed against the isolated backend.
  - Target ≥20% fewer necessary interactions than the best measured comparable baseline, recorded with the theoretical minimum.
  - Human time is NOT TESTED until people are observed. Automated timings are labelled as such.
- **Accessibility:**
  - Axe (wcag2a/aa/21aa/22aa) with 0 critical or serious violations, plus keyboard and focus scripts.
  - Width sweep at 320, 360, 390, 412, 430, 768, 1024, 1440 and 1920px; reduced motion; 200% zoom proxy.
  - Screen-reader checks are NOT TESTED unless actually performed.
- **Performance:** lab LCP, CLS and INP proxies on representative routes, labelled as lab values. No field claim.
- **Data:**
  - Independent oracle fixtures, with expected values written before running.
  - The DB, RPC, UI text and XLSX must agree, and keep agreeing after reload and in a new session, with cross-role denial.

## Loop log
Every iteration is appended to [iteration-log.md](iteration-log.md): the gap, root cause, hypothesis, change, before and after metrics, and regressions.
