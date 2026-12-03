# UI/UX redesign research — 2026-12-01

Status: design research for the Or-system redesign candidate. **Evidence labels:** *Inspected* = opened and read in this session; *Prior knowledge* = the reviewer's existing familiarity with a public product, not re-inspected here (no claims of current screens); *Not accessed* = requires an account or was unreachable through this environment's network. Galleries are inspiration (tier C), never evidence that a pattern improves outcomes.

## Sources actually used
| Source | Label | What was taken |
|---|---|---|
| Engineering-OS `docs/ui-ux/SOURCE-ATLAS.md`, `EXPERIENCE-ROUTING.md`, `PRODUCT-EXPERIENCE-QUALITY-GATE.md` | Inspected | PEQG weights for scoring; Operate vs Brand split; source tiers |
| Impeccable skill (installed via Engineering-OS `eos_capabilities ensure`), `operate.md`, `new-work-world.md`, `critique-rubric.md`, `concept-seed` | Inspected / executed | Operate rules (one family, tight scale, restrained color with real jobs, 150–250 ms motion), cognitive-load checklist (≤4 choices), a seeded direction roll (ran *degraded*: roll service unreachable, no challengers) |
| Hallmark skill (installed), `SKILL.md` rules | Inspected | Bans: counting-mark rows, invented figures, empty washes; reduced-motion fallbacks; `sloplint.mjs` for HTML renders |
| UI UX Pro Max | Not installed (plugin marketplace step produced no result in this session) | — |
| Project research `docs/research/*`, `PRODUCT.md`, `DESIGN.md` V6 notes, `design/palette.json` | Inspected | Or's palette and taste notes, psychology/motivation constraints, prior measurements |
| Or's three reference images | **Not found** in the repository or the Figma file; their documented description in DESIGN.md/V1 was used, no visual details invented | — |
| Mobbin, Page Flows, SaaSFrame, Baymard (paywalled parts) | Not accessed | — |

## Component libraries (selection for the future frontend, not installed)
| Library | Label | Take | Fit for OR |
|---|---|---|---|
| shadcn/ui + Radix primitives | Prior knowledge; RTL doc linked in DESIGN.md | Unstyled accessible primitives, `dir` provider, composable dialogs/popovers/tabs | **Selected** as the implementation base: owns markup, matches our token approach, RTL support |
| React Aria | Prior knowledge | Best-in-class keyboard/screen-reader behaviour for date pickers, comboboxes | Candidate only for the calendar/date range if Radix falls short |
| Material 3 / Apple HIG | Prior knowledge (A-tier guidance) | State layers, 48dp/44pt targets, motion purpose | Principles only; no visual adoption |
| Untitled UI / Base UI | Prior knowledge | Dense admin table and form proportions | Proportion reference for the customer table |
| Motion (motion.dev), React Bits | Prior knowledge; React Bits CLI bundled in EOS | Layout/presence transitions; animated text | Motion for state transitions only; React Bits not used (decorative) |

## Products (principles, not copies)
| Product | Label | What makes it work | Principle for OR | Not for OR |
|---|---|---|---|---|
| Hevy / Strong | Prior knowledge | Set rows with previous values inline; one-tap completion; rest timer docked | Workout: previous value under the exercise, large tap check, timer in a thumb-zone bar | Social feed, streak pressure |
| Apple Fitness / Nike Training Club | Prior knowledge | One hero action per screen, generous type | Trainee "today": one dominant start action | Video-first UI, celebrity coaches |
| Trainerize / Reps | Prior knowledge; Reps is the brief's product reference | Coach inbox of check-ins and client status | Owner home as an attention queue, not a KPI wall | Feature sprawl, upsell modules |
| Linear | Prior knowledge | Quiet surfaces, strong type hierarchy, keyboard-first lists | Customer list: dense, scannable rows; filters as chips with counts | Monochrome austerity (Or wants colour) |
| Headspace / Calm | Prior knowledge | Warm palette, kind copy, rest framed positively | Rest days shown as part of the plan, no guilt | Illustration-heavy brand world |
| Strava | Prior knowledge | Progress over time | Week ribbon with done/rest/today states | Competitive leaderboards |

## Principles → design decisions
- **Cognitive load / Hick:** ≤1 primary action per screen; owner home shows ≤3 attention items with one action each.
- **Fitts:** primary trainee actions ≥48 px tall, bottom thumb zone (start workout, finish set).
- **Recognition over recall:** previous performance printed beside each set; filters show counts.
- **Progressive disclosure:** exercise swap/bonus and video behind one secondary action per exercise.
- **Gestalt / proximity:** rows separated by hairline rules instead of nested cards.
- **SDT (autonomy, competence, relatedness):** "built by Or" attribution, completion shown as competence, rest framed as plan.
- **Trust design (landing):** real photo slot, specific services, explicit "price after Or's approval", contact without signup or health questionnaire.
- **No dark patterns:** no countdowns, fake scarcity, streak loss warnings or invented proof.
