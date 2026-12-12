# UI/UX quality recovery: landing + ONLINE (12.12.2026)

The owner reported that the Dec 12 landing kept Or's palette but lost the hierarchy, composition and polish of the earlier
app. This document records how that regression was found and fixed. The rule it led to is in `V1.md` §29 and `AGENTS.md`.

## Method

1. **Historical candidates.** Earlier landing revisions were read from git history. `2b177cf` was the strongest complete
   public landing: a floating header, a display-scale hero, open sections and a full motion system. It was **rendered in
   isolation**: a git worktree outside the repo, running on a separate port and a separate cloned local PostgreSQL DB
   (`or_old`). The modern PG data adapter was shimmed in, so no Supabase was initialised. The active implementation was
   not overwritten or reverted. The worktree and DB were removed afterwards.
2. **Three versions compared, same content, same viewport:**
   - **A** = `2b177cf`, the historical version
   - **B** = Or's `design/references/or-momentus-2026-12-11.html` plus the Dec 12 requirements
   - **C** = `78257ed` (before) and this change (after)
3. **Same rubric for every version:** `docs/design/redesign-rubric.md`, the project's fixed Engineering-OS rubric (A:
   weighted gate; B: visual craft; C: hard fails). Scores are expert review by the implementing agent, n=0 users. They
   are not user evidence.

Screenshots (full page, reduced motion, local build):
- `landing-desktop-ABC.jpg`: 1440px, A | C-before | C-after
- `landing-mobile-ABC.jpg`: 390px, A | C-before | C-after
- `online-desktop-before-after.jpg`: 1440px, C-before | C-after

## Difference classification (A vs B vs C-before)

| Difference | Class | Action |
|---|---|---|
| Navy/cream palette (A) vs #F5F5F5/#222/#DCE8F8/#D8E95E (B) | Explicitly requested by Or | Keep B |
| Serif display face (A) vs Heebo (B) | Explicitly requested by Or | Keep Heebo; recover the *scale* with Heebo 800/900 |
| Ten Dec 12 sections, flip cards, questionnaire, nine FAQ items, `/online` | Explicitly requested / new functionality | Keep |
| Every section boxed in an identical rounded card (C-before) | **Unintended regression** | Fixed: sections sit on the page; only three intentional bands (motivation, questionnaire, closing) |
| Section heads 26–30px, hero 40px single line (C-before) vs 30–54 / 40–86px (A) | **Unintended regression** | Fixed: `.lp-h2` 30–54px, hero 40–76px weight 900 |
| 28px section gaps (C-before) vs 88–128px rhythm (A) | **Unintended regression** | Fixed: 80–128px |
| Weak focal points; myths/FAQ/fit as monotone boxes | **Unintended regression** | Fixed: open 3-column editorial myths row with dividers, sticky-head split layouts (fit, quiz, FAQ), overlapping about media + experience badge |
| Floating glass pill header (A) | Lost in C-before? No, kept in C | Polished: blur, hover pill, menu pop |
| Motion system (A) mostly missing in C-before | **Unintended regression** | Recovered (inventory below) |
| Hero photo full-bleed behind text (A) | Conflicts with Or's HTML (split hero with sky panel) | Built an equally strong alternative: split hero with an overlapping dark note card |
| Coach rail sky background "stops mid-page" in full-page screenshots | Screenshot artifact, not a defect | Verified: rail is `sticky; height:100dvh` and covers the viewport while scrolled (`rail.mjs`) |
| Trainee welcome card on Today | New functionality (journey B) | Keep |
| Drawn quiz tick instead of "✓" glyph | Accessibility (glyph entered the radio name) | Keep |
| `10+` badge rendered `+10` in RTL | Defect found in this pass | Fixed with `<bdi dir="ltr">` |
| ONLINE service-card badge clipped by the card's overflow | Defect found in this pass | Fixed: image clip moved to an inner `.svc-clip` |

## Recovered animation inventory

Every animation uses transform/opacity only (plus the FAQ height via `interpolate-size`, a progressive enhancement), and
uses easing `cubic-bezier(.16,1,.3,1)` as in A. All are disabled under `prefers-reduced-motion`.

| Animation | Purpose | Timing |
|---|---|---|
| Staged entrance (`lp-enter`) | Orient on load | 1.2s |
| Hero / ONLINE photo settle (scale 1.06→1) | Draw the eye to the focal photo | 2.6s |
| Scroll reveal with stagger | Pace reading; groups read in order | opacity 1.1s, transform 1.5s, delays .12/.24/.36s |
| Header nav hover pill; mobile menu pop | Affordance; spatial origin of the menu | state .28s |
| Service card lift −4px + image zoom 1.05 | Signals the whole card is clickable | .5s / 1.8s |
| Flip cards PRIVATE/SHARED (3D, focus moved to the back) | Reveal "what you get" in place | .75s |
| Ghost CTA arrow nudge; button press | Pointer feedback | state/press tokens |
| Quiz chip press scale .97, tick draw, result entrance | Selection feedback, then the recommendation | .25s / .5s |
| FAQ toggle rotate 45° + accent; smooth open | Open/closed state; continuity | .45s |
| Closing chat bubbles staggered | Demonstrates the "send one word" action | .35s/1.05s delays |
| Plan cards lift; comparison row hover (ONLINE) | Scanability | .5s |

## Rubric scores (expert review, same rubric for each)

Gate A is weighted out of 100. A 1–5 score maps to 20/60/100 per area.

| Area (weight) | A `2b177cf` | C-before `78257ed` | C-after |
|---|---|---|---|
| Audience fit (15) | 3: navy/cream, not Or's taste | 4 | 5: Or's palette, photos, voice |
| Content clarity & trust (20) | 2: bracketed placeholder copy | 5 | 5 |
| Tasks & IA (20) | 4 | 4: equal-weight boxes | 5: one WhatsApp primary per section, quiz → message |
| Visual hierarchy (10) | 5 | 2: flat, small heads | 5 |
| Interaction & motion (10) | 5 | 3 | 5 |
| Accessibility & localisation (15) | 4 | 5 | 5 (axe 0, see verification) |
| Robustness (5) | 3 | 4 | 4: no testimonials until approved |
| Continuity (5) | 3 | 4 | 4 |
| **Weighted** | **~74** | **~84** | **~97** |

Visual craft (B, unweighted): A is strong on composition, typography and premium feel but its palette and serif are
off-reference. C-before scored "competent" on composition and typography and "generic" on differentiation. C-after
scores "distinctive" on composition, typography and consistency. Hard fails (C): none found in C-after. The yellow is
used only as an accent/CTA. No fabricated proof or prices. Body text is ≥4.5:1 (axe). Targets are ≥44px. There are no
purposeless nested cards (the lead form sits inside the dark closing band, as a form surface).

These are not user-validated scores. The UX Quality Engine (V1 §25) has not been validated for this landing, so no
engine score is claimed. Instagram in-app browser on a real device: **PENDING**. Firefox/WebKit: **PENDING** (not
available in this environment).

## Verification of the final build (local production build, PG16, synthetic data)

| Check | Result |
|---|---|
| typecheck, vitest | PASS, 57/57 |
| Landing E2E (`landing-dec12`, desktop + mobile) | PASS 6/6 |
| Full E2E (`--grep-invert review`) | 61 passed, 1 skipped (TOTP on mobile, by design) |
| axe-wide (WCAG 2.2 AA tags, 72 audits incl. `/online`, flipped cards, open FAQ, answered quiz) | 0 violations. Note: the audit now finishes entrance animations before auditing; the one finding before that change was a chat bubble caught mid-fade |
| Width sweep, `/` and `/online` × 320/375/390/430/768/1024/1440/1920 | 16/16, horizontal overflow 0 (`home-8-widths-top.jpg`, `online-8-widths-top.jpg`) |
| Palette hue check (computed colours, `/` and `/online`, 390 and 1440) | 0 saturated off-palette colours (no cream/brown/navy) |
| `check:indicators` | PASS, 88 combinations |
| Lighthouse desktop | `/` 100/100/100 (perf/a11y/best practices), LCP 0.71 s; `/online` 100/100/100 |
| Lighthouse mobile (simulated throttling, shared container) | `/` perf 95–96, a11y 100, LCP 2.66–2.79 s, CLS 0; `/online` perf 98, LCP 2.28 s (one run errored). Mobile LCP ≤2.5 s on `/` is **not met locally**: re-measure on Cloud Run is PENDING |
| Firefox / WebKit, Instagram in-app browser on a real device | PENDING |

Performance trade-off: the hero photo settle animation runs only where the photo shares the first view with the
title (≥1024px). On phones the photo sits below the copy, the animation would not be seen, and it delayed the
largest paint (mobile performance went from 89–92 to 95–96 after the change).
