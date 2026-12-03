# OR design system — "Daybreak" (frontend review candidate, 2026-12-02)

Source of decision: the [independent direction review](directions/directions-review.md) recommended a fusion built on Petal: Petal's bright palette, Tempo's operational patterns, and Daybook's serif and circular progress. The borrowed Momentus signature had to be replaced with an original one. Or has not approved this. It is the review candidate's working system.

## Signature (original)
**אור means "light".** The signature is the *daybreak arc*: a half-sun rising from a horizon line, plus concentric arcs. It is used where it carries meaning:
- **Wordmark:** "אור" set in the serif face, with a small rising arc behind the letters.
- **Weekly path:** a horizon of day markers. The current day is a rising sun. Rest days are a calm horizon dash with a word, never shown as a gap or a failure.
- **Progress ring:** the plan for the week and the rest timer are drawn as arcs that fill in reading direction.
- **Landing hero:** large soft arcs frame the photo slot. No stock imagery.

No four-petal mark, no floating dark pill navigation, no lime text card (all three were rejected as borrowed).

## Colour — one meaning per hue
| Token | Value | Meaning | Text on it |
|---|---|---|---|
| `--canvas` | #F7F6F2 | page | ink 15.7:1 |
| `--surface` | #FFFEFB | panels, rows | ink 16.9:1 |
| `--ink` | #1B1A2E | text, primary action | — |
| `--ink-2` | #4A4860 | secondary text | 8.1:1 on canvas |
| `--ink-3` | #625F76 | tertiary/meta | 5.7:1 on canvas (4.6:1 on lilac) |
| `--sun` | #FFD84D | **now**: current set, today, the single public CTA, active nav | ink 12.3:1 |
| `--sky` | #D6E7F8 | **schedule** (agenda, sessions, calendar) | ink 13.4:1 |
| `--lilac` | #E2DCF8 | **progress** (sets done, weekly plan) | ink 12.8:1 |
| `--link` | #2B55AE | links, focus ring | 6.4:1 on canvas |
| `--urgent` | #B42318 on `--urgent-soft` #FDECEA | **urgent** (pain, safety) — always red text + icon + words | 5.75:1 |
| `--ok` | #1E6B47 on `--ok-soft` #E3F1E8 | **done / saved by server** | 5.5:1 |
| `--plum` | #4A2338 | brand depth (landing premium band only) | surface 13:1 |

Contrast values above were computed with the WCAG relative-luminance formula (script in iteration log).

Rules:
- Yellow never sits behind medical, pain or legal content.
- Urgent items never appear inside a "now" tile. Pain is counted on its own, in red words.
- Status is never shown by colour alone; every chip carries an icon and words.
- Saved-locally (pending sync) and confirmed-by-server are different states with different words.

## Type
- **Display:** Noto Serif Hebrew (variable 600–700) for H1/H2 and the wordmark. An editorial voice, used sparingly.
- **UI and data:** Noto Sans Hebrew (variable 400–700). Numerals use `tabular-nums`; numbers and English are isolated with `<bdi>`.
- **Scale (px):** 13 · 14 · 16 (body) · 18 · 22 · 28 · 36 · 48 · clamp(40–84) landing hero. Line height 1.5 for body, 1.1–1.2 for display. Minimum 13px, used for meta only.

## Space, shape, elevation, motion
- 4px base: 4 / 8 / 12 / 16 / 24 / 32 / 48 / 72.
- Radius 10 (fields), 16 (rows/cards), 24 (panels), pill (buttons/chips).
- One elevation, used only for dialogs and the docked timer/navigation.
- Motion 120ms (press) · 200ms (state) · 320ms (panel), `cubic-bezier(.2,.7,.2,1)`. The ring and progress bar animate their value only. Under `prefers-reduced-motion` all durations drop to about 0 and no transforms run. Nothing blinks, and no celebration blocks the next action.

## Interaction rules
- Touch targets ≥44px; primary actions ≥48px. In-gym controls (set done, timer) are 48–52px.
- One primary action per screen. Destructive and consequential actions confirm the consequence in words.
- Forms: visible label, hint, inline error, an error summary for long forms, and `inputmode` for numbers.
- Navigation:
  - Coach desktop: light right rail with the six destinations plus settings.
  - Coach mobile: bottom bar with היום / לקוחות / לוח שנה / הודעות / עוד.
  - Trainee mobile: bottom bar with היום / התקדמות / לוח שנה / הודעות / חשבון.
  - Trainee desktop: top tabs.
- Status vocabulary follows V1 §8.4 (local save vs server confirmation vs failure vs conflict).

## Implementation
- `src/styles/ds.css` (tokens + primitives) and `src/components/ui/*` (Icon, Arc/Ring, Wordmark, Chip, Button, Field, Banner, Empty).
- Shells: `src/components/shell/*`.
- Component sheet: `/review/system`.
