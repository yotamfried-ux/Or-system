# OR V3.1 — Figma replacement and design evidence (2026-12-01)
Status: design review candidate, not client-approved, not frontend implementation. Figma file: https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx ; current page OR · V3.1. User explicitly requested removal of older versions. Replaced all 26 legacy screen roles, removed 31 old frames (26 V1 + 5 initial V3) and 5 old components after checking replacement IDs and old component dependencies. Verified final page: 38 native frames, 13 components, 255 instances, 0 old frames, 0 root-level bounds violations, 0 font family mismatches (Heebo), 0 image fills, 170 prototype navigation reactions, 0 dangling destinations. Two intentional vertical scroll areas (workout and check-in); static sample data only. Not proof of functional app or device responsiveness.

## Screen mapping (coverage reference, not proof of full requirement implementation)
| ID | Figma | Focus | Related requirements |
|---|---|---|---|
| C01 | [Coach dashboard](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=10-367) | Coach dashboard | R29 |
| C02 | [Trainees](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=10-464) | Trainees | R02,R29 |
| C03 | [Trainee profile](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=10-546) | Trainee profile | R18,R25,R29 |
| C04 | [Program library](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=10-627) | Program library | R10 |
| C05 | [Program builder](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=10-700) | Program builder | R10–R12 |
| C06 | [Exercises/media](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=10-791) | Exercises/media | R13,R17 |
| C07 | [Check-in review/settings](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=10-866) | Check-in review/settings | R22–R26 |
| C08 | [Calendar](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=10-944) | Calendar | R27 |
| C09 | [Chat](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=10-1020) | Chat | R28 |
| C10 | [Memberships](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=10-1083) | Memberships | R07–R08,R30 |
| C11 | [Settings](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=10-1156) | Settings | N01,N07 |
| M01 | [Trainee home/weekly path](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=12-451) | Trainee home/weekly path | N02 |
| M02 | [Workout, six scrollable exercises, timer](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=12-514) | Workout, six scrollable exercises, timer | R12,R14–R17 |
| M03 | [Alternatives/bonus](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=12-734) | Alternatives/bonus | R17 |
| M04 | [Identity onboarding](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=12-772) | Identity onboarding | R02 |
| M05 | [Goals/habits](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=12-804) | Goals/habits | R03–R05 |
| M06 | [Health/terms](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=12-861) | Health/terms | R06,R09 |
| M07 | [Metrics](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=12-888) | Metrics | R18 |
| M08 | [Three-angle progress photos](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=12-932) | Three-angle progress photos | R19 |
| M09 | [Nutrition/protein](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-484) | Nutrition/protein | R20–R21 |
| M10 | [Check-in](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-521) | Check-in | R21,R23–R26 |
| M11 | [Calendar](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-586) | Calendar | R27 |
| M12 | [Chat](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-645) | Chat | R28 |
| M13 | [Membership](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-665) | Membership | R07–R08,R30 |
| M14 | [Sign in](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-705) | Sign in | N04 |
| M15 | [Offline saved locally](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-724) | Offline saved locally | N05 |
| M16 | [Workout complete](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-742) | Workout complete | N02 |
| M17 | [Partial workout](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-774) | Partial workout | N02 |
| M18 | [Audio/haptic/motion/reminders](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-788) | Audio/haptic/motion/reminders | N02 |
| CM01 | [Coach phone dashboard](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-839) | Coach phone dashboard | R01,R29 |
| CM02 | [Coach phone trainees](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-890) | Coach phone trainees | R01,R29 |
| CM03 | [Coach phone agenda](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=13-929) | Coach phone agenda | R01,R27 |
| CM04 | [Coach phone navigation](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=14-818) | Coach phone navigation | R01 |
| AD01 | [Trainee desktop](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=14-543) | Trainee desktop | R01,N02 |
| AD02 | [Coach tablet](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=14-619) | Coach tablet | R01 |
| AD03 | [Trainee tablet](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=14-669) | Trainee tablet | R01 |
| AD04 | [Trainee small phone (320)](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=14-728) | Trainee small phone (320) | R01 |
| S01 | [Loading/empty/error/permission/success](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=14-784) | Loading/empty/error/permission/success | N01 |

## Applied research and checks
Impeccable Operate + critique rubric: restrained interface, visible actions, hierarchy and density. Hallmark: manually applied anti-slop floor adapted to operational interfaces; UI UX Pro Max source guidance: consistent tokenized hierarchy and adaptive layout. Tori: compact queue and navigation, visible status and action, schedule; Portfolio: typography/spacing/contrast; Duolingo: weekly progress, completion, optional sound and rest/partial state. Figma native components/tokens, reusable source icons, prototype links. Source research in [V3 reference products](../research/v3-reference-products.md), [anti-slop workflow](anti-slop-workflow.md), [design](../../DESIGN.md). Inspected representative Figma renders including coach desktop/program builder, trainee home/workout/onboarding/check-in/achievement, coach mobile, tablet both roles, narrow phone. Corrected progress bar ratios, scrolling, input/control borders. Computed contrast ratios: ink/canvas 12.53:1; muted/canvas 7.34:1; red/canvas 6.90:1; white/dark 12.35:1; ink/blue 9.02:1; control border/white 4.27:1; control border/canvas 4.11:1. This is a selected-pair check, not full WCAG audit.

## Remaining qualification
- Local Engineering OS checkout and design CLI executables not available; git ls-remote failed DNS. Impeccable/Hallmark/UI UX Pro Max guidance read and manually applied, not CLI executed. Hallmark sloplint, Playwright/Chrome DevTools, shadcn/React Bits runtime checks not run against Figma; require runnable frontend and qualified host. Do not mark those tools as installed or passing. No React frontend written.
- Representative responsive frames at 320/390/768/1440; not a distinct adaptive variant of every flow or proof of reflow at all widths. Some prototype links cross device sizes, other controls are visual mockups; no dynamic inputs/timer/audio or backend, no physical Android/iOS, keyboard/screen reader or actual user testing. Initial active-tab self-navigation attempts rejected, final links point to existing frames. Figma screenshot samples do not certify all states or functional behavior.
- Medical/legal wording, actual exercise videos, all policy variants, precise motion/sound interactions and full screen-by-screen acceptance remain subject to client review. V1 feature scope unchanged; frontend approval gate unchanged. Backend-first may continue independently per V1.
