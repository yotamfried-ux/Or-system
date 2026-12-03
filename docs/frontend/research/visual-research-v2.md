# Visual research v2: why Daybreak reads as generic, and three structural alternatives

Date: 2026-12-02. This round is research and measurement only. Nothing under `src/` or `tests/e2e/` was changed.

**Evidence produced in this round:**
- Benchmark recaptures: [`../benchmark/shots-v2/`](../benchmark/shots-v2/) with [`manifest.json`](../benchmark/shots-v2/manifest.json). That is 14 public pages × 390/1440, giving 28 full-page captures and 28 fold captures.
- Daybreak captures, measured from the running build: [`daybreak-i2-measured/`](daybreak-i2-measured/). That is 15 screens × 390/1440.
- Raw numbers for everything below: [`measurements.json`](measurements.json). Sections:
  - `benchmarks`, `daybreak_i2` and `daybreak_new_pages`;
  - `direction_studies_I0`;
  - `motion_probe`;
  - `_meta.metric_definitions`.
- Library render check: [`library-render-demo.png`](library-render-demo.png). It was built in the session scratchpad only, never in the repo.

**Citation keys used below:**
- `M[key]` = an entry in `measurements.json`. Example: `M[benchmarks/BM07-form-home@1440]`.
- `S[file]` = a capture in `shots-v2/`.
- `D[file]` = a capture in `daybreak-i2-measured/`.

Reviewer scores are quoted from [`../evidence/daybreak-i2/review.md`](../evidence/daybreak-i2/review.md) (I2R) and [`../evaluation/iteration-log.md`](../evaluation/iteration-log.md) (LOG).

---

## 0. Summary

Daybreak's problem is structural, not a matter of tokens.

Across all 30 Daybreak captures:
- Raster imagery covers **0%** of every page (`imagery.rasterShareFull`).
- Between **50% and 98%** of the instances of the 8 most frequent surface treatments carry a 1px border (`derived.borderedShareOfTop8SurfaceTreatments`).
- On the app screens, the largest first-viewport element is a filled panel, not a picture, a number or a headline.

The references put a photograph in that slot (FORM: 0.50–0.80 of the fold) or use borderless fills (Momentus bordered share: median 0.06).

The three I0 direction studies that Daybreak fused share the same skeleton:
- raster share 0 in 18/18 captures;
- largest fold element = a panel in 16/18;
- colourfulness between 12.9 and 75.8.

In other words, the exploration varied **colour and font**, not **composition**. The UI/UX tools in the manifest were run only on the 2026-12-01 prototypes, never on Daybreak. They are lint and checklist tools: they can remove slop, but they cannot supply an art direction.

Three findings that cut against the obvious story:
- **Scale contrast on the desktop landing is not the problem.** Daybreak's ratio is 5.25, against Momentus's 3–4.5.
- **Low colourfulness on the coach desk is normal.** The clean Hevy Coach capture scores 13.
- **Heavy type weight is partly a Hebrew-web convention.** The Hebrew comparator Reps sets 31–33% of characters at weight ≥600.

---

## 1. Capture method and status

**Conditions** (also in `manifest.json` → `method`):
- **Tool:** Playwright 1.63.0 with headless Chromium.
- **Viewports:**
  - 390×844: isMobile, touch, DPR 1, Android Chrome user agent.
  - 1440×900: desktop Chrome user agent.
- **Procedure:**
  1. `goto` with networkidle (60 s; fall back to `load`).
  2. Wait for `document.fonts.ready`.
  3. Scroll the whole page in 0.7-viewport steps, pausing 300 ms each.
  4. Wait 1.5 s, scroll back to the top, wait 0.8 s, then wait for networkidle again.
  5. Capture the fold, then the full page as JPEG q70.
  6. Run DOM and pixel measurements.

### Why the earlier Momentus shots were empty (root cause found)

- **Cause:** Webflow loads jQuery from `d3e54v103j8qbb.cloudfront.net`, and the sandbox proxy blocks that host. Without jQuery, Webflow interactions never initialise, so the hero text stays at its pre-animation `opacity:0`.
- **Fix:** I served the identical `jquery-3.5.1.min.js` from the npm registry tarball (sha256 `f7f6a589…6e3d`). This substitution is recorded per capture.
- **Before and after:** an empty hero in the first attempt's fold, against a full hero in `S[BM12-home-v3-1440-fold.jpg]`.

### Status per reference

| Ref | Pages | Status | Detail (manifest `visualReview` / `blocked_or_degraded`) |
|---|---|---|---|
| BM12 Momentus | home-v3, home-v1, pricing, service-1, contact-1 | **OK** (home-v1 **PARTIAL**) | <ul><li>home-v1: hero video host `xmlm-tvsy-xdlb.n7c.xano.io` is blocked, so the fold shows white text on an empty canvas. Its fold pixel stats are excluded.</li><li>A fixed Temlis template-promo widget appears bottom-right on every page. It is part of the live template page.</li></ul> |
| BM07 FORM + Lustre case | joinform home, programs, trainers; lustre.nyc/portfolio-form/form | **OK** | 13–15 third-party tracker and widget hosts are blocked (Klaviyo, Nosto, Gorgias, Clarity, …), with no visible layout impact. FORM's shots are now fully styled with photography, so the BM07b/BM07c degradation is fixed. |
| BM01 Hevy Coach | client-management, workout-builder, client-app, home | **PARTIAL / DEGRADED** | <ul><li>WordPress/Elementor stylesheets return `ERR_ABORTED` and images return HTTP 415.</li><li>builder-1440 and home-1440 are largely unstyled.</li><li>A bot challenge ("One moment, please…") appeared on the first attempt for client-app-1440 and home; a retry resolved it.</li><li>**Only `BM01-hevycoach-clientapp@1440` is verified clean.** It is the only Hevy capture used for numeric comparison.</li></ul> |
| BM09 Reps (Hebrew) | reps.co.il home | **OK** | Added as a Hebrew-script control for the typography findings. Analytics scripts are blocked. |
| OR-R02 innaura studio | — | **NOT AVAILABLE** | No URL in the repo docs. I did not search externally, to avoid sending project context. |
| OR-R03 DAY mockup | — | **NOT AVAILABLE** | The spec says the public URL is unverified, and the repo has no image of it. |
| Daybreak | 15 screens × 2 widths | **OK** | <ul><li>**Build:** the running build at 127.0.0.1:3100. It is I2 plus functional pages added after I2: client profile, calendars, messages, progress, account, check-in and onboarding.</li><li>**Read-only access:** the login form was the only submit. The active workout was opened by GET of an already in-progress session; "start" was never clicked.</li></ul> |

**Licence pages:** `https://unsplash.com/license` and `https://www.pexels.com/license/` returned a connection failure (curl 000), so they are **BLOCKED**. I did not read the licence text; verify it before use (§7).

---

## 2. Measurements

**How they were taken:**
- **DOM measurements:** `getComputedStyle` plus geometry, with union areas rasterised on an 8px grid.
- **Pixel measurements:** canvas analysis of the fold PNG and of the full-page JPEG.
- **Definitions:** in `measurements.json._meta.metric_definitions`.

**Exclusions:** the Hevy captures other than client-app-1440 (degraded styling), and the Momentus home-v1 fold pixels.

### 2.1 Group ranges

Values are min–max, with the median in parentheses where n > 1.

| Metric | Momentus (n=5) | FORM + Lustre (n=4) | Reps (Hebrew) | Hevy client-app 1440 | **Daybreak landing** | **Daybreak coach** (dashboard, clients, builder, profile, calendar, messages; n=6) | **Daybreak trainee** (home, workout, calendar, messages, progress, account, check-in, onboarding; n=8) |
|---|---|---|---|---|---|---|---|
| Type scale ratio (max ÷ body) @390 | 2.53–3.8 (3.53) | 3.43–5 (4.39) | 2.13 | — | **2.5** | **1.87–2.15 (2.0)** | **1.75–2.0 (2.0)** |
| Type scale ratio @1440 | 3–4.5 (4.5) | 3–7.5 (5.89) | 3.06 | 3.38 | **5.25** | 2.75–3.14 (2.84) | 2.13–3.14 (2.84) |
| Largest single element, first viewport @1440 | 0.104–1 (0.25) | 0.50–0.80 (0.56) | 0.274 | 0.246 | 0.242 (**svg arc**) | 0.17–0.39 (0.23), **always a panel** | 0.09–0.33 (0.22), panel |
| Raster image share, first viewport @1440 | 0.012–1 (0.32) | 0.51–0.84 (0.69) | 0.28 | 0.21 | **0** | **0** | **0** |
| Raster image share, full page @1440 | 0.12–0.27 (0.25) | 0.42–0.51 (0.47) | 0.095 | 0.19 | **0** | **0** | **0** |
| SVG illustration ≥48px share, full page @1440 | 0–0.005 | 0–0.001 | 0.088 | 0 | 0.059 | 0–0.003 | 0–0.068 |
| Distinct surface treatments @1440 | 10–16 (15) | 4–12 (9) | 58 | 12 | **21** | 7–16 (14) | 6–16 (8) |
| Bordered share of top-8 surface treatments @1440 | 0–0.30 (0.06) | 0.04–0.43 (0.15) | 0.22 | 0.25 | **0.73** | 0.62–0.97 (0.74) | 0.50–0.98 (**0.92**) |
| Identical-surface repeats ("card grid") share, full page @390 | 0–0.33 (0.14) | 0–0.014 | 0.18 | — | 0.108 | 0.25–0.64 (0.43) | 0–**0.78** |
| Characters at weight ≥600 | 0.01–0.08 | 0 | **0.31–0.33** | 0.06 | 0.35 | 0.28–0.82 (0.48–0.50) | 0.17–0.83 (0.41–0.42) |
| Serif share of characters | 0 (single sans) | 0 (FORM display face carries 1–8% of characters) | 0 | 0 | 0.084 | 0.015–0.028 | 0–0.069 |
| Median line length (characters) @1440 | 47.5–65 (52.5) | 38.5–79 (53.8) | 41 | 50.3 | 38 | 33–64 (48.5) | **58–90 (75.5)** |
| Colourfulness (Hasler–Süsstrunk, full page) @1440 | 13.2–61.7 (33.6) | 27.3–31.7 (31.0) | 18.6 | **13.0** | 20.8 | 10.6–23.4 (15.7) | 3.8–20.1 (9.9) |
| Chromatic pixel share (sat > 0.25) @1440 | 0.016–0.23 (0.08) | 0.135–0.199 (0.17) | 0.035 | 0.007 | 0.11 | 0.006–0.023 | 0.002–0.025 |
| Distinct font sizes (≥0.5% of characters) @1440 | 3–10 (7) | 5–11 (7) | 11 | 8 | 12 | 5–9 (7) | 5–10 (6.5) |
| Font families | 1 (Inter) | 1–2 (Alt Riviera + Feature Display Condensed; Suisse Intl) | 1 (Google Sans) | 1–3 | 2 (Noto Sans + Noto Serif Hebrew) | 2 | 2 |

Group ranges were computed from `measurements.json` (script: scratchpad `groups.py`). Per-page values are under each `M[…]` key.

### 2.2 Single-page facts used in the root cause

- **H1 size at 390:** the H1 is exactly 28px on a 13–16px body on 12 of the 15 Daybreak screens. The exceptions are workout (26px), landing (40px) and onboarding (30px) (`type.maxPx`, `daybreak_*@390`). Every app screen has the same top-of-hierarchy size.
- **Landing at 1440:**
  - The largest fold element is the decorative SVG arc, at 0.242 of the viewport (`M[daybreak_i2/6-landing@1440].firstViewport`).
  - The photo slot is a dashed placeholder (`D[6-landing-1440-fold.jpg]`). The image tag renders only if approved hero media exists (`src/app/(public)/page.tsx:102`).
- **The progress screen is a form with no chart** (`D[12-trainee-progress-390-fold.jpg]`).
  - The coach pages carry 0–0.003 SVG share, so there is no data visualisation beyond the 2/7 ring (`D[1-coach-dashboard-1440-fold.jpg]`).
- **Source audit (read-only grep of `src/`, excluding `review/`):**
  - `className="panel…"` appears **107** times in TSX. `.panel` is `background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-panel)` (`src/styles/ds.css:62`).
  - There is one `@keyframes` (the skeleton shimmer, `ds.css:124–125`).
  - Three installed font packages have **0** references in `src/`: `@fontsource-variable/assistant`, `@fontsource/ibm-plex-sans-hebrew` and `@fontsource/secular-one`. They are leftovers from the I0 studies (`M[direction_studies_I0]` families).
- **Live motion** (`M[motion_probe]`, 1440, mid-scroll):

| Page | Running animations | CSS-animated elements | Transition elements | Other |
|---|---:|---:|---:|---|
| Momentus home-v3 | 0 | 0 | 44 | 17 `[data-w-id]` Webflow scroll/hover interactions, JS-driven |
| FORM home | 9 | 7 | 456 | marquee, rotator, dash |
| FORM programs | 149 | 4 | 271 | 4 sticky elements |
| Lustre case study | 0 | 0 | 7 | 3 autoplay videos |
| Reps | 20 | 29 | 359 | `enter-up`, `enter-rise`, `loop-rtl`, `typing-dots` |
| Hevy client-app | 0 | 0 | 310 | — |
| **Daybreak landing** | **0** | **0** | **8** | — |

### 2.3 The I0 direction studies, measured after the fact (`M[direction_studies_I0]`)

| Study | Families | Raster share | Largest fold element | Weight ≥600 | Colourfulness |
|---|---|---|---|---|---|
| Petal (landing / coach / home) | Noto Sans Hebrew | 0 / 0 / 0 | h1 or p on the landing, panel on coach and home | 0.44–0.51 | 23.7–38.7 |
| Daybook | IBM Plex Sans Hebrew | 0 / 0 / 0 | panel in 6/6 | 0.40–0.53 | 12.9–46.7 |
| Tempo | Assistant | 0 / 0 / 0 | panel in 6/6 | 0.40–0.54 | 37.0–75.8 |

The three studies differ by roughly 6× in colourfulness and use three different typefaces. They are identical in having no imagery, a panel as the dominant element, and 40–54% heavy text.

---

## 3. Qualitative study

These observations come from the captures. Hevy is described only where styling loaded.

### BM12 Momentus — OR-R01 (`S[BM12-home-v3-1440-full.jpg]`, `S[BM12-pricing-1440-full.jpg]`, `S[BM12-service-1-*]`, `S[BM12-contact-1-*]`)

- **Composition:**
  - A centred hero, with a 2-line headline and two pill CTAs, sits over a row of three equal tiles: two photographs of hands holding pale-blue equipment, and one lime text tile.
  - The sections that follow alternate between:
    - photo grids (a 3×2 team grid of portrait photos, about 0.3 of the page width each);
    - a mosaic of reviews mixing photo and colour tiles;
    - 50/50 rows with a photo on one side and a coloured form or text block on the other (the "Get in touch" lime block beside a photo);
    - a 3-plan pricing row with the **middle plan inverted to dark**.
- **Repetition with variation:**
  - Rows of cards exist (services, "Why choose us"). Within a row, the surface colour alternates (#dfecff / #fff), and a petal motif sits faintly in the corner.
  - My identical-surface metric does not count these rows; it is a known undercount.
  - Cards have **no borders**: bordered share is 0.06 (`M[benchmarks/BM12-home-v3@1440].derived`). Separation comes from fill and radius (20/40/56px).
- **Typography:**
  - One family, Inter, with 94–96% of characters at weight 400 (`type.weights`).
  - Headlines are 48–72px in **regular weight with tight tracking**, on a 16px body (ratio 3.75–4.5).
  - Contrast comes from size, not weight.
- **Photography:** pale, desaturated studio images in the brand's sky tone (blue equipment, grey backdrops), so the photos *are* the palette. Raster share is 0.21–0.27 of each page.
- **Motion:**
  - 17 Webflow-interaction elements drive scroll reveals and hovers, plus 44 transition elements (`M[motion_probe/BM12-home-v3]`).
  - The hero copy is itself an entrance animation (proved by the jQuery outage, §1).
- **Space and density:**
  - Generous: whitespace ratio 0.63 at 1440, though that measure is confounded (§8).
  - Comfortable line length: 52.5 characters median at 1440.
- **What it teaches OR:**
  - Calm comes from tonal photography plus borderless, colour-blocked surfaces plus light-weight large type.
  - The template is generic in identity (it *is* a template), but coherent in art direction.

### BM07 FORM (`S[BM07-form-home-1440-fold.jpg]`, `S[BM07-form-programs-1440-full.jpg]`, `S[BM07-form-trainers-*]`)

- **Composition:**
  - The hero is a full-bleed photograph of four women from the waist up, cropped at the shoulders so there are **no faces**. It fills 0.80 of the fold.
  - A centred condensed-serif headline sits on top (`S[BM07-form-home-1440-fold.jpg]`).
  - The programs page is a long 3-column grid of borderless photo + caption modules. This is repetition **without containers**: card-grid share 0, bordered share 0.11.
- **Typography:**
  - A grotesque (Alt Riviera) for 92–99% of characters, at weight 400 or 500, never ≥600.
  - A condensed display serif (Feature Display Condensed) at up to 90px, giving a scale ratio of **7.5** on programs and trainers.
  - Small uppercase eyebrows ("THE SUPPORT YOU DESERVE").
- **Colour:** an espresso/sand neutral system, with saturated colour coming from the clothing in the photos (colourfulness 27–31).
- **Motion:** a marquee strip, rotators, 271–456 transition elements, and sticky headers (`M[motion_probe/BM07-*]`).
- **Weaknesses:**
  - A Black-Friday price hero ("One Year for Only $99"), which is promo-led and against Or's calm taste.
  - The live site is commerce-heavy.

### BM07 Lustre case study (`S[BM07-lustre-case-1440-full.jpg]`)

- **What it is:** the agency's presentation of FORM. It shows how the identity is meant to look.
- **Composition:**
  - Full-bleed photographs alternate with device mockups on solid dark or cream fields.
  - Device frames break out of their background blocks.
  - The page ends on an enormous wordmark ("lustre" at full width).
- **Typography:** Suisse Intl, 100% weight 400, from 9px captions to 60px.
- **Motion:** 3 autoplay videos.
- **What it teaches OR:** for product presentation, the app UI can itself be the hero image when it is framed and placed on a colour field.

### BM01 Hevy Coach — clean capture only (`S[BM01-hevycoach-clientapp-1440-fold.jpg]`)

- **Composition:**
  - A classic split: the headline (54px, tight) and a blue CTA sit on one side.
  - On the other side, a grey stage holds a phone mockup and two floating activity cards.
  - The product screenshot is the illustration (raster share 0.21 in the fold).
- **Colour:** nearly achromatic: colourfulness 13, chromatic pixel share 0.007, with one blue accent.
- **What it teaches OR:** a coach-ops brand can be almost colourless and still read as *product*, because real UI screenshots carry the visual interest. It also shows that the brief for the coach desk is clarity and density, not colour.

### BM09 Reps — Hebrew control (`S[BM09-reps-home-1440-fold.jpg]`)

- **Composition:** a centred Hebrew headline with a blue gradient on the second line. A large laptop + phone mockup shows the dashboard with bar charts and progress rings, and runs below the fold.
- **Typography:**
  - Google Sans with **no weight 400 at all**: 67% at 500, 33% at ≥600.
  - Evidence that heavier text is a Hebrew-web convention, not only a Daybreak habit.
- **Motion:** 29 animated elements (entrance animations, an RTL marquee, typing dots).
- **Relevance:** a direct local competitor whose hero is product UI with data visualisation.

### OR-R02 innaura and OR-R03 DAY

**NOT AVAILABLE** (§1). The only evidence is the written description in `docs/specification/frontend-benchmark-qualification.md` lines 26–27:
- **R02:** cream/sky/periwinkle/burgundy, an organic four-petal motif, juxtaposition.
- **R03:**
  - a dark sidebar against a bright canvas;
  - an editorial sky/flowers hero;
  - asymmetric task and calendar areas;
  - a circular functional timer;
  - large serif titles;
  - variation in scale.

Hypothesis B (§6) uses R03's "functional visual richness", and Hypothesis C uses R02's juxtaposition. Both rest on that text only.

### Daybreak I2 + new pages (`D[*]`)

- **Landing** (`D[6-landing-1440-full.jpg]`):
  - The hero is strong in type: an 84px serif headline over 3 lines.
  - The hero visual is concentric SVG arcs around a dashed "photo slot" box.
  - After that comes a sequence of full-width bands, each built the same way: a heading, then a row of 2–3 bordered white/lilac cards, or a bordered form. The bands are About, Services on sky, How to start, Plans on plum, and Contact.
  - 21 distinct surface treatments, against 4–16 on the references.
  - 0 animations.
- **Coach dashboard** (`D[1-coach-dashboard-1440-fold.jpg]`):
  - Four equal KPI tiles (red/sky/lilac/white), then two bordered panels.
  - Nothing dominates: the largest element is a panel at 0.22 of the fold.
- **Trainee home** (`D[4-trainee-home-390-fold.jpg]`):
  - The best moment in the product. A sky-gradient card with the sun-on-horizon drawing and one CTA fills 0.175 of the fold at 390.
  - It is followed by two more bordered cards ("בהמשך", "השבוע שלך").
- **New functional pages** (progress, account, check-in, onboarding):
  - Mostly one large bordered panel holding a form: bordered share 0.94–0.98, identical-surface share up to 0.78 at 390.
  - Colourfulness is 3.8–9.6, close to grey (`daybreak_new_pages/*`).

---

## 4. Root cause, ranked by evidence strength

| Rank | Cause | Evidence (measured) | Strength |
|---:|---|---|---|
| 1 | **No imagery. The decoration-as-motif (sun arcs) stands in for content images.** | <ul><li>Raster share is 0 on all 30 Daybreak captures. References at 1440: FORM median 0.47 of the page and 0.69 of the fold; Momentus median 0.25; Hevy 0.19; Reps 0.095 (§2.1).</li><li>On the landing, the largest fold element is the decorative SVG (0.242).</li><li>**Policy origin:** `docs/frontend/design-system.md` says "Landing hero: large soft arcs frame the photo slot. **No stock imagery.**" Rubric B's "Fit to taste" reviewer cites "no human photography (R01's core)" (I2R §2).</li></ul> | **Very strong:** measured, policy-traced and named by reviewers |
| 2 | **Container monoculture: one bordered panel primitive for everything, and therefore equal-weight blocks.** | <ul><li>Bordered share of surfaces: Daybreak 0.50–0.98 (trainee median 0.92), against Momentus median 0.06, FORM 0.15, Reps 0.22, Hevy client-app 0.25.</li><li>`.panel` (1px line, 24px radius) is used 107× in TSX.</li><li>Identical-surface repeats reach 0.43–0.78 of the page on clients, progress, account and check-in at 390.</li><li>The landing has 21 distinct surface treatments, but they are the same idea in 21 tints.</li><li>Reviewers: "pill buttons, rounded white cards, status chips — stock SaaS"; "series of evenly weighted bands" (I2R §2).</li></ul> | **Strong.** Caveats: form fields inflate border share, and the identical-repeat metric undercounts Momentus's alternating rows. |
| 3 | **Flat hierarchy on the app and mobile surfaces: the same H1 everywhere, and no dominant element.** | <ul><li>Scale ratio at 390: app 1.75–2.15, against Momentus median 3.53 and FORM 4.39. Even Reps reaches 2.13 on a marketing page.</li><li>12/15 screens use the identical 28px H1.</li><li>The largest fold element is a panel at a median of 0.22–0.35, against FORM's photo at 0.50–0.80.</li><li>**Ruled out on the desktop landing:** its ratio of 5.25 exceeds Momentus's 4.5, so "make the headline bigger" will not fix it.</li></ul> | **Strong for app and 390; ruled out for the 1440 landing** |
| 4 | **Process: exploration varied the skin, refinement locked in the skeleton, and the tools were never pointed at the build.** | <ul><li>I0 Petal/Daybook/Tempo: raster 0 in 18/18, panel-dominant in 16/18, weight ≥600 at 0.40–0.54 in all three. Only colour (12.9–75.8) and font changed (§2.3).</li><li>I1→I2 was a fix round. LOG states "I2 was a quality round", yet the landing fell from 44.5 to 37.75.</li><li>Tool outputs in `docs/design/tool-runs/` are dated 2026-12-01 and target `design/prototypes/*.html`. A grep of `docs/frontend/` finds **0** mentions of Hallmark, Impeccable or UI UX Pro Max.</li><li>The one UI UX Pro Max recommendation on record was off-target: "App Store Style Landing", orange #F97316 and green #22C55E, Caveat/Quicksand (`tool-runs/ui-ux-pro-max-design-system.txt`). Its output is a category default; it cannot generate an identity.</li><li>`react-bits` is in `.engineering-os-tools.json` but is not installed. Three font packages are installed but unused.</li></ul> | **Strong** (documentary) |
| 5 | **No functional visuals: data is shown as text in tiles, not drawn.** | <ul><li>SVG/data-viz share on the coach pages is 0–0.003. The progress page is a form with no chart. The weekly data is "tiny dot glyphs" (I2R §3).</li><li>Comparators make product visuals the hero: Hevy (phone + activity cards), Reps (bar charts and rings in a device frame).</li><li>Low colour itself is *not* the issue: Hevy client-app scores 13, while the Daybreak coach median is 15.7.</li></ul> | **Moderate–strong** |
| 6 | **Typographic voice: the serif is a token, the scale is too finely stepped, and weight emphasis is everywhere.** | <ul><li>The serif carries only 1.5–8.4% of characters.</li><li>Sizes ≤20px: 5–7 distinct steps (13/14/15/16/17/18), against Momentus's 2–5.</li><li>Weight ≥600 share: Daybreak app median about 0.42–0.50, against 0–0.08 for the Latin references, **but 0.31–0.33 for Hebrew Reps**. The weight finding is partly a script convention. Only the app screens (up to 0.83 on onboarding and builder) clearly exceed the Hebrew control; the landing (0.35) does not.</li><li>The faces are default Noto (I2R: "no distinctive voice").</li></ul> | **Moderate** (one Hebrew control, n=1) |
| 7 | **Static brand: no motion.** | <ul><li>The Daybreak landing has 0 animations and 8 transition elements. Momentus has 17 interaction elements and 44 transitions; FORM has 9–149 running animations; Reps has 29 animated elements; Lustre has 3 videos.</li><li>Rubric B "Interaction quality" is 5/10 and NOT TESTED (I2R).</li></ul> | **Weak–moderate.** Reviewers score mostly from stills. |
| — | Whitespace ratio | Daybreak 0.62–0.93 against references 0.31–0.73, **but confounded**: images count as content and panel fills count as empty, so a page with no images scores as emptier by construction. Not used for ranking. | n/a |
| — | Line length | Trainee 1440 median 75.5 characters (up to 90 on account), against references at 41–54. A minor readability issue that is not tied to genericness. | Minor |

### What library tools can and cannot do

UI UX Pro Max, Hallmark, Impeccable, shadcn and Radix give three things:
- defaults (palettes, font pairs and components keyed to a product category);
- anti-pattern lint;
- accessible primitives.

The repo shows that each was used for exactly that:
- Hallmark flagged section spacing and 22px section heads on the prototypes.
- Impeccable returned `[]`.
- Radix supplied dialogs.

None of them chooses a composition, commissions imagery or decides what the dominant element of a screen is. Engineering-OS says this directly:
- "shadcn/ui — Not a finished brand system"; "Radix — Add intentional art direction" (`docs/product-experience/premium-motion-and-design-systems.md`, library table).
- "A layout that appears more polished is only a design hypothesis" (`docs/ui-ux/agent-design-tools-five-reel.md`).

Libraries therefore converge every project toward the same safe mean. Distinctiveness has to come from an art-direction decision made upstream: imagery, structure and one dominant element per screen. Daybreak never made that decision, because each round started from the previous structure (cause 4).

---

## 5. Engineering-OS techniques and libraries OR has not used

**Availability check:**
- `node_modules` in this repo has none of the libraries below.
- npm registry versions and licences were queried on 2026-12-02 without installing into the repo.
- "Render-verified" means it rendered in the scratchpad demo (`library-render-demo.png`; esbuild bundle, Chromium, RTL page, 0 console errors).

### 5.1 Named in Engineering-OS (exact path)

| Technique / library | What it is | EOS path | npm (latest, licence) | Verified here | Fits OR surface |
|---|---|---|---|---|---|
| Motion for React (`motion`) | Layout and shared-element transitions, gestures, presence, scroll-linked animation | `docs/product-experience/premium-motion-and-design-systems.md` (library table); `docs/ui-ux/MOTION-AND-INTERACTIONS.md` (code sample, selection matrix) | 14.14.0, MIT | **Render-verified:** a `motion.div` entered to opacity 1 / transform none | Trainee (set-done, today card → workout shared element), marketing (hero reveal) |
| GSAP + ScrollTrigger | Timelines and scroll storytelling | same premium doc; `MOTION-AND-INTERACTIONS.md` | 3.15.1, **"Standard no-charge licence" (not OSI)**, https://gsap.com/standard-license | NOT TESTED (render) | Marketing only (a scroll narrative of a week with Or) |
| Lottie (`lottie-web`, `@lottiefiles/dotlottie-react`) | Vector animation playback | premium doc | 5.13.0 MIT; 0.22.3 MIT | Installed in the scratchpad; NOT TESTED (render) | Trainee milestone moments (non-blocking) |
| Rive (`@rive-app/react-canvas`) | Interactive state-machine animation | premium doc; `MOTION-AND-INTERACTIONS.md` ("Interactive art/character") | 4.41.0, MIT runtime (editor/asset licensing separate) | NOT TESTED | A sun motif that reacts to day state (H-C) |
| Lenis | Smooth scroll | premium doc | 1.3.30, MIT | NOT TESTED | Marketing only; the doc warns "do not break native scroll or focus" |
| Three.js / React Three Fiber | WebGL scenes | premium doc; `external-skills/threejs-skills/README.md` | three 0.187.0 MIT; @react-three/fiber 9.8.2 MIT | NOT TESTED | Not recommended (GPU and accessibility cost; no fit to calm coaching) |
| Recharts | Declarative React charts | `templates/admin-dashboard/README.md` (Charts row), `templates/analytics-platform/README.md` | 3.11.3, MIT | **Render-verified:** RTL bar chart (4 bars) and radial ring. **RTL caveat:** needs `XAxis reversed` and `YAxis orientation="right"`. | Coach (adherence, volume), trainee progress |
| Tremor | Chart and KPI card components | `templates/admin-dashboard/README.md` | @tremor/react 3.18.7, Apache-2.0 | NOT TESTED; Tailwind-based, and OR has no Tailwind (AGENT-BRIEF) | Low fit |
| Apache ECharts | Canvas/SVG charting | both templates above | 6.1.0, Apache-2.0 | Installed in the scratchpad; NOT TESTED | Coach reports (heavy) |
| Observable Plot | Grammar-of-graphics charts | `templates/analytics-platform/README.md` | 0.6.19, ISC | **Render-verified:** 28-cell week heatmap. **Caveat:** axes stay LTR and need manual reversal for RTL. | Coach client-adherence heatmap, trainee 4-week calendar texture |
| Vega-Lite | Declarative charts | `templates/analytics-platform/README.md` | 6.5.0, BSD-3 | NOT TESTED | Reports |
| React Bits | Source-level animated text and decoration components via a jsrepo registry | `external-systems/react-bits/activation.md`; `capability-registry/ROUTING-MAP.md` line 14 | not one npm package; installed per component | NOT TESTED (it is in the OR tool manifest but was never installed) | Marketing headline treatments only; inspect each component for RTL and reduced motion |
| shadcn MCP / 21st.dev | Component registries | `docs/ui-ux/agent-design-tools-five-reel.md` | — | Not used (21st is "conditional, not connected" per EOS) | Low: adds stock components, which is cause 2 |
| Data Table pattern, Dashboard Layout pattern | Dense table and desk layout patterns | `patterns/ui/README.md` §"Pattern: Data Table" (line 318), §"Pattern: Dashboard Layout" (line 760) | — | Knowledge | Coach desk (H-B) |
| Motion selection matrix and interaction contract | Purpose-first motion choices, reduced-motion contract | `docs/ui-ux/MOTION-AND-INTERACTIONS.md` | — | Knowledge | All surfaces |
| Visual source atlas (Mobbin, Page Flows, SaaSFrame, Awwwards, Hover.dev) | Reference galleries | `docs/ui-ux/SOURCE-ATLAS.md` §C | — | Not fetched (some need an account) | Discovery for every hypothesis |
| Diagram Design skill | Editorial SVG diagrams | `external-skills/diagram-design/README.md` | — | Not used | Marketing "how it works" as a drawn diagram rather than 3 bordered steps |
| motion-skills (data-animation pack) | Motion-graphics skill packs | `external-skills/motion-skills/README.md` | — | Not qualified by EOS | Marketing product video |

### 5.2 External, not found in Engineering-OS (verify before adopting)

| Library | What | npm, licence | Verified |
|---|---|---|---|
| `@number-flow/react` | Animated, tabular number transitions | 0.6.2, MIT | **Render-verified** (`number-flow-react` element rendered "1,234") |
| `@dnd-kit/core`, `react-aria-components`, `vaul` (drawer), `embla-carousel-react` | Drag reorder with keyboard, accessible primitives, bottom sheet, carousel | 6.3.1 MIT; 1.22.1 Apache-2.0; 1.1.2 MIT; 8.6.0 MIT | NOT TESTED |
| Hebrew display faces via Fontsource: Frank Ruhl Libre (variable serif), Suez One, Rubik (variable), David Libre, Heebo, Karantina, Bellefair, Noto Rashi Hebrew, Playpen Sans Hebrew, Amatic SC | Alternatives to default Noto | all 5.3.0, OFL-1.1 | **Frank Ruhl Libre (300 weight at 72px), Suez One and Rubik render-verified** (`document.fonts` status loaded) |
| `dataviz` skill (available in this agent session, not in EOS) | Chart form, colour and stat-tile method | — | Not run |

---

## 6. Three structurally different art-direction hypotheses

### Shared brand core (all three)

- **Name and meaning:** אור means "light". The wordmark is set in the chosen display face.
- **One meaning per hue:** the "now", "schedule", "progress", "urgent" and "done" roles stay (`design-system.md`).
- **Safety rules unchanged:** urgent = red + icon + words, never yellow behind medical content.
- **Hebrew-first RTL** and feminine address.
- **Honest content:** no fake proof or prices.
- **Type core:** a Hebrew display face with a real voice plus a quiet UI sans.
  - Candidates: Frank Ruhl Libre at light weights for an editorial feel, or Suez One / Karantina for a poster feel.
  - Body copy at weight 400–500. Weight ≥600 is reserved for numerals and one label tier, targeting ≤0.30 of characters (the Reps Hebrew level).

**None of the current choices is binding:** palette, Noto, radii and the sun motif may all change.

**Shared targets for every hypothesis:**
- bordered share ≤0.30 (references 0.06–0.25);
- 1–2 card containers per screen, not 3–6;
- no `.panel` as the default wrapper. Rows, rules and space separate content instead.

### H-A "Editorial Light": photograph-led, borderless (lineage: R01 Momentus, FORM)

| Surface | Structural change | Measurable target (from §2) | Why Rubric B should rise |
|---|---|---|---|
| Marketing (persuade) | <ul><li>A full-bleed photographic hero: hands, backs, a cropped torso in motion, or equipment in Or's studio light. Tinted toward the brand sky/cream so the photos carry the palette, as Momentus does.</li><li>A light-weight (300–400) display serif overlaps the image edge.</li><li>Below it, alternating 50/50 photo + colour-block rows replace the 3-up bordered card rows.</li><li>Plans become a single comparison table with one inverted plan, not two bordered cards.</li><li>The sun is reduced to the wordmark only; no hero arcs.</li></ul> | <ul><li>Raster share: first viewport ≥0.5 (FORM median 0.69), full page ≥0.25 (Momentus median 0.25).</li><li>Largest fold element ≥0.5 and a raster image.</li><li>Distinct surface treatments ≤12 (from 21).</li><li>Bordered share ≤0.2.</li></ul> | **Fit to taste** (20): R01's core is human photography (I2R §5). **Composition** (15): one dominant element instead of an SVG + slot. **Typography** (10): size contrast instead of weight. |
| Trainee (calm focused flow) | <ul><li>"Today" becomes a single-column sheet. The top 40% of the 390 fold is a tinted photo or texture field with the workout name set large in the display face, plus the one CTA.</li><li>Everything below is unboxed rows separated by space and hairlines, not cards.</li></ul> | <ul><li>Largest fold element ≥0.4 at 390 (now a median of 0.35, and that is a panel).</li><li>Scale ratio at 390 ≥3 (now 2.0).</li><li>Bordered share ≤0.3 (now a median of 0.92).</li></ul> | Composition and Originality: removes the stock rounded-white-card look (I2R §2). |
| Coach (dense operations desk) | <ul><li>A borderless, table-first desk on a light canvas. Small exercise and client thumbnails are the only imagery.</li><li>Section rules replace the 4 KPI tiles; KPIs become an inline sentence-strip above the queue.</li></ul> | <ul><li>Identical-surface repeats ≤0.15 (clients now 0.64 at 390).</li><li>Bordered share ≤0.3.</li><li>Colourfulness stays at about 10–16, in line with the Hevy client-app comparator at 13.</li></ul> | Usability and Composition: the hierarchy comes from table structure, not tile colour. |

**Risk:** H-A depends most on imagery. Until Or's own photos exist, it needs licensed temporary images (§7). It is also closest to a template look, so originality must come from type and crop discipline.

### H-B "Light as data": the motif becomes an instrument (lineage: R03 DAY, Hevy, Reps)

| Surface | Structural change | Measurable target | Why Rubric B should rise |
|---|---|---|---|
| Marketing | <ul><li>Product as hero: an asymmetric split, with an oversized headline on one side.</li><li>On the other side, a framed composition of the *real* trainee "today" screen and coach desk, as Hevy and Lustre do.</li><li>One drawn sun arc that is actually a week chart.</li><li>"How it works" becomes a single drawn timeline diagram (Diagram Design skill), not 3 bordered columns.</li></ul> | <ul><li>Raster plus product-UI share in the first viewport ≥0.35 (Reps 0.28, Hevy 0.21).</li><li>SVG data-viz share ≥0.05 of the page.</li><li>The device composition is the largest fold element.</li></ul> | **Originality** (15): the sun encodes real data, so it is ownable and functional, and not "decoration as motif". **Fit to taste**: R03's "functional visual richness". |
| Trainee | <ul><li>The dominant element is a large radial day dial: the week ring, today's workout arc and the rest timer in one instrument.</li><li>Numerals are 64–96px, set in the display face with animated transitions (NumberFlow, Motion).</li><li>Progress becomes charts (weight trend line, 4-week heatmap) with the form tucked into a bottom sheet.</li></ul> | <ul><li>Scale ratio at 390 ≥4 (numerals 64px over a 16px body).</li><li>Largest fold element ≥0.4 and an SVG instrument.</li><li>SVG share on progress ≥0.15 (now 0).</li></ul> | Typography and Interaction quality: numbers as display type; motion that carries meaning (`MOTION-AND-INTERACTIONS.md` "Progress morph", "Data change"). |
| Coach | <ul><li>A split ops desk: a narrow dark rail (R03) and a wide work table. Each client row carries an inline 7-day heatmap and a volume sparkline (Observable Plot or Recharts) instead of dot glyphs.</li><li>The urgent queue is a docked column.</li><li>KPI tiles are deleted.</li></ul> | <ul><li>Data-viz SVG share ≥0.10 on dashboard and clients (now 0).</li><li>`.panel` uses roughly halved (107 → ≤50).</li><li>Chromatic share stays ≤0.03; colour is confined to the data.</li></ul> | Composition and Usability: an asymmetric dense desk matching R03; scanning load moves from text to shape. |

**Risk:** charts must be accessible: a table fallback, text plus colour, and RTL axes. The demo shows that Recharts and Plot need RTL handling (§5).

### H-C "Poster fields": colour-block juxtaposition, organic shapes (lineage: R02 innaura)

| Surface | Structural change | Measurable target | Why Rubric B should rise |
|---|---|---|---|
| Marketing | <ul><li>The page is a sequence of full-viewport flat colour posters: cream, sky, periwinkle and burgundy, each holding one statement in a heavy poster display face (Suez One or Karantina at 120–200px).</li><li>Cut-out photography (background removed, no faces) or organic shapes break the field edge.</li><li>No cards; the form sits directly on a colour field.</li><li>The sun becomes an organic cut shape that moves between posters (Rive state machine or Motion scroll-linked; static under reduced motion).</li></ul> | <ul><li>Largest fold element ≥0.6 and a colour field or shape.</li><li>Chromatic pixel share ≥0.20 (Momentus contact 0.23; Daybreak landing now 0.11).</li><li>Distinct surface treatments ≤8 (FORM programs 7).</li><li>Distinct sizes ≤8, with a ratio ≥7 at 1440 (FORM 7.5).</li></ul> | **Originality** (15) and **Fit to taste** (20): R02's playful juxtaposition used as composition rather than tile tints (I2R §5: "palette used in tiles rather than as composition"). |
| Trainee | <ul><li>Day state as a full-bleed colour field: sky = scheduled, sun-yellow = now (never on medical content), lilac = done, cream = rest.</li><li>One large word and one action per screen.</li><li>The workout keeps a neutral working surface with the colour field only in the header band.</li></ul> | <ul><li>Largest fold element ≥0.5.</li><li>Scale ratio at 390 ≥3.5.</li><li>Bordered share ≤0.2.</li></ul> | Composition and Typography: one decisive gesture per screen. |
| Coach | <ul><li>A dense, neutral desk. Colour is used only as **column bands** behind status groups, plus a burgundy rail.</li><li>Poster type appears only in the page title.</li></ul> | <ul><li>Colourfulness ≤16 (Hevy 13).</li><li>Distinct surface treatments ≤8.</li></ul> | Visual consistency with a stronger brand bridge between marketing and the app. |

**Risk:**
- Heavy colour fields can tire the eye and must keep contrast.
- Poster faces at small sizes fail, so restrict them to ≥32px.
- This hypothesis moves furthest from R01, so test it with Or before investing.

**How to choose:**
- Build each hypothesis as one landing fold, one trainee "today" screen and one coach desk at 390 and 1440, on real data.
- Re-run `measure.js` (in the scratchpad; the logic is in `_meta`) to confirm the targeted metric actually moved.
- Then run independent Rubric B reviews.
- Do not fuse the three before the scores exist. Fusion is what produced cause 4.

---

## 7. Imagery: temporary, licensed, and never Or

**Sources, to verify before use.** The licence pages were BLOCKED from this sandbox:
- Unsplash, https://unsplash.com/license
- Pexels, https://www.pexels.com/license/

Record each image's URL, photographer and download date in a manifest, and treat everything as **TEMP: replace with Or's commissioned photos**.

**Never read as Or:**
- **No faces.** FORM's own hero proves this works: shoulders-down crops, `S[BM07-form-home-1440-fold.jpg]`. Use hands on equipment (as in Momentus's hero tiles, `S[BM12-home-v3-1440-fold.jpg]`), backs, feet and floor, motion blur, chalk, plates, mats, and studio light and texture.
- No single recurring "coach" model across pages.
- No image captioned or alt-texted as Or.
- About section: keep the honest placeholder until Or supplies a portrait.

**Treatment:** duotone or tint toward the brand palette (H-A), cut-outs on colour fields (H-C), or framed product UI instead of photos (H-B, which needs the least imagery).

---

## 8. Limitations

- **Expert measurement, not user evidence:** n=0 users. Metrics are proxies for what reviewers saw; they do not prove a score will move.
- **Single run** from a proxied cloud container. Hevy is mostly degraded, and its numbers outside client-app-1440 are not used. innaura and DAY are NOT AVAILABLE.
- **Metric caveats:**
  - **Whitespace** counts panel fills as empty and images as content.
  - **The identical-surface card metric** misses rows with alternating colours.
  - **Bordered share** includes form fields and covers the top-8 treatments only.
  - **The largest-element measure** is a heuristic over leaves and panels below 90% of the viewport.
  - **Pixel stats** use downscaled screenshots.
- **The Hebrew weight control is n=1** (Reps).
- **Build scope:** Daybreak was measured on the running build, which includes post-I2 pages. The six core screens match the I2 set, but I did not verify that their code was byte-identical to the reviewed I2 revision (the directory is not a git repository).
- **Motion:** the probe counts mechanisms only. It does not judge motion quality.
