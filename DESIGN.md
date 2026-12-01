# OR — Design direction: Wellness Fusion (active version, pending Or's approval)

## Active version — 2026-12-01
One active UI/UX version in Figma file `6q5VANaMje3bBBSWcn91Mx`; start at "00 · התחלה כאן" → "מסלול סקירה קצר". Evidence: [redesign report](docs/design/redesign-report.md), [decision](docs/design/direction-decision.md), [directions review](docs/design/directions-review.md), [result review](docs/design/redesign-review.md), [before](docs/design/v6-baseline-metrics.json) / [after](docs/design/redesign-after-metrics.json), [research](docs/research/ui-ux-redesign-research.md).
- **Colour:** light page `#FAFAF7`, paper cards `#FFFDF8`, meaning tiles cream `#F8F7E6` (people), sky `#ABCBE9` (schedule / hero), smoky `#96ABD2` (progress); bordeaux `#46242A` for text and the single primary action.
- **Banana `#FFF1B8` = "focus now" only.** It marks the current set, today, the soonest attention item, and the landing CTA. It is never a background for medical, pain or legal content.
- **Urgent:** red `#B42318` + icon + words. Never colour alone.
- **Type:** Frank Ruhl Libre for greetings and headings (≥22px); Rubik for UI and data (tabular figures). 17 text styles, 10 sizes.
- **Shape:** radius 8 / 12 / 20 / pill, bound to variables. Spacing on a 4px scale. Targets ≥44px; primary ≥48px.
- **Components** (14 sets, with states): Action Primary/Secondary/Filter chip/Stepper, Chip Status, Tile Meaning, List Attention row / Detail row, Workout Set row, Week Day, Nav Item, Feedback Banner, State Placeholder (empty/loading/error), Dialog Confirm, Field.
- **Motion:** 150–250 ms state changes; reduced motion = no transforms. Prototype wiring of motion is BLOCKED in this runtime; see the report.
- Not approved: the direction, the photo, the copy, prices, legal text, frontend start.

## History (superseded)
### V3 notes (historical)
Canonical requirements: [V1 §§7–8](docs/specification/V1.md). V3 supersedes V2. See [research](docs/research/v3-reference-products.md), [anti-slop](docs/design/anti-slop-workflow.md), [palette](design/palette.json).
Mode: Operate. Premium, warm editorial precision; borrow Portfolio craft and Tori operational conventions, not their brands. Ivory, espresso, restrained pastel blue, quiet rose text/icon for urgent health. No yellow report background, no color-only status. Yellow is retained only in original reference palette. Typography and final token pairs need approval and contrast tests.
Coach: compact actionable queue with explicit reason/date/action, agenda alongside on desktop; empty queue does not push schedule down; all urgent health reports remain findable. Trainee: weekly personal path, next workout, clear tasks, all exercises in vertical scroll with prior results, editable sets, quick done, alternatives/bonus, manual persistent timer. No forced workout wizard.
Adherence: individualized plan, rest and approved pause protected, partial completion truthful, original opt-in audio cues and visual equivalent, no unsafe incentives or shame. XP/quests/social policy pending approval.
Adaptive both roles: desktop/tablet/mobile, safe-area and keyboard, real Android/iOS, readable density, RTL/bidi, no clipping. 320–1920 width checks, short height, zoom, reduced motion, WCAG 2.2 AA. States for every task; visible human status and recovery, not enum. Review all screens against actual jobs; no product frontend development until full design approved; independent backend development may proceed under V1 gates.

## Current Figma review candidate
[OR V3.1 — 38 editable screens and validation](docs/design/v3-1-figma-validation.md). Superseded screens removed on owner request. No frontend approval implied.

## Quantitative review and implementation handoff — 2026-12-01
[112-screen manifest](docs/design/figma-handoff-manifest.json), [task-path evidence](docs/design/ux-task-paths.json), [measurement audit](docs/design/ux-measurement-audit.md), [Figma-to-Frontend plan](docs/design/figma-to-frontend-handoff.md). 553 navigation links/553 geometrically compliant, 22 graph paths measured, 2 clicks saved across corpus. No human timings, full responsive verification or design approval. A01–A10 product intelligence supports future evidence-based iteration.

## Business expansion and latest evidence — 2026-12-01
[133-screen manifest](docs/design/figma-handoff-manifest.json), [business path/geometry evidence](docs/design/business-design-validation.json), [B01–B10](docs/specification/business-owner-controls-and-reports.md), [learning record](docs/design/ui-ux-learning.md). 21 new desktop/mobile settings and reports surfaces; all have vertical Auto Layout content and same-width reachability, 14 main components, 610/610 link targets >=44px. Reports separate from settings, editable controls and confirmed payment semantics still require full design states. Prior 112-screen/553 link snapshot retained as history. 24 cross-width transitions remain. No human timings; no approved frontend. Use semantic components, named actions, field variants and MCP handoff as specified.

## Latest adaptive evidence
[162-frame manifest](docs/design/figma-handoff-manifest.json) and [audit](docs/design/adaptive-handoff-validation.json). 0 cross-width links; 663/663 targets; 29 new Auto Layout content frames; 51 secondary action occurrences explicitly incomplete. These simplified adaptive entry previews supplement, not supersede, the canonical detailed flows; no human timing or full design approval.

## Customer and financial export design
[Latest 198-frame manifest](docs/design/figma-handoff-manifest.json), [numerical UX audit](docs/design/customer-excel-ux-validation.json), [B11–B15](docs/specification/customer-management-and-excel-export.md). 36 new screens, 791/791 reaction targets, 49 paths, 22 unchanged. Visual proxy and structural evidence only, no complete interaction or final responsive approval. No actual .xlsx generated. Existing adaptive gaps persist.

## V4 — approved information architecture, visual review pending
[Workspace V4](docs/design/workspace-v4.md) supersedes prior navigation structure, not palette or full design approval. Six coach destinations + secondary settings; single customer profile, local tabs/filters/actions and one work queue. Current review candidate: 425 reachable editable states across 1440/390/768, 1,316 same-width navigation and 405 back actions, no named unwired or invalid targets; no human or runtime evidence. [V4 map](docs/design/workspace-v4-manifest.json). Keep 198 earlier frames as legacy detail/state references; do not implement them as independent routes. No frontend before complete design approval.

Current V4 review (2026-12-01): 425/425 active frames reachable from 9 named starts, 1,316 same-width navigation actions, 405 back actions, 74 selected/self targets deliberately inert, 0 invalid targets, 0 unwired named actions, 0 direct root-child overflow, 0 black canvas fallbacks, 12 duplicate states archived. Three widths 390/768/1440. Selected screenshots inspected; not exhaustive visual testing. Actual forms, sound, timer, storage, export, authentication, all possible data edits and policy-dependent actions are simulated or illustrative. No physical-device, full accessibility, human or runtime qualification. Client review can start; final client/owner approval and frontend/release gates remain open.
[Active inventory](docs/design/workspace-v4-review-inventory.json).
