# Frontend benchmark evidence (frozen 2026-12-02)

Machine-readable data: [benchmark-evidence.json](benchmark-evidence.json). Screenshots: `shots/` (research evidence only; no brand asset is used in the product).
Method: Playwright 1.63.0, headless Chromium (version in the JSON platform field), public pages only, no login, no forms, no paywall or bot-wall bypass.
Screens: 1440 full-page (clipped at 6000px) and 390x844 viewport, JPEG q60. LCP values are single-run LAB values (cloud container, agent proxy, no throttling, cold cache); they are not field data and not comparable to the 2.5s p75 target.
Legend: **Observed** = seen in page text/DOM/screenshot or measured. **Interpretation** = our inference for OR; untested with users.

## Coverage
- 12 of 13 references had at least one page load (BM11 is owned repo documents, not browsed).
- 28 of 29 URLs loaded. Not accessed: YouTube walkthrough (BM02c, proxy tunnel refused).
- Loaded but unusable: Hevy features and live-activity (BM04b/c, anti-bot "verifying your request" wall, not bypassed); Nike NTC (BM13b, "Application error" page in headless Chromium).
- Degraded: Momentus live demo (BM12a/b) rendered **unstyled** because `cdn.prod.website-files.com` is blocked; its layout/size/overflow numbers are marked invalid. FORM (BM07) lost Shopify CDN assets (partial).
- No app or account task was measured for Hevy, Hevy Coach, Everfit, TrueCoach, Future, Headspace, NTC, Apple Fitness+ (account/app/paid). Task-matrix cells are NOT MEASURED. U01-U22 values in `docs/design/ux-task-paths.json` remain Figma graph counts, not browser timings.
- Not measured anywhere: INP, CLS, field LCP, accessibility audits (axe, keyboard, screen reader), contrast, human usability.

## What was actually measured (public marketing pages)
- html lang/dir: all English LTR except Reps (`he`, `rtl`). No other reference showed RTL support.
- Horizontal overflow at 390: 0px on all measured pages except Linear (2329px, likely off-screen animation; unverified).
- First-viewport primary CTA at 390: Hevy Coach 187x46px, Everfit 122x56, FORM 202x44, POSTURE 99x38, Reps 320x52 (full-width), Future 141x54. TrueCoach showed only a playbook link; Headspace, Hevy (BM04a) and Apple showed none matching our keyword set.
- Clicks to pricing: Reps 1 at 1440, 2 at 390 (menu first). Future and FORM show a price with 0 clicks. Link presence only; navigation not followed.
- Lab LCP at 1440 ranged ~0.5s to 3.8s (Everfit landing 3792ms the highest).

## Per-reference takeaways (observed -> interpretation -> OR action)
- **BM01 Hevy Coach.** Observed: H1 names the job; "Start 30 day trial / No credit card required" under it; assign-to-many and drag-and-drop builder claimed. Principle: say the job, then one CTA. OR: coach dashboard first screen = today's queue and one primary action; no feature tour.
- **BM02 Everfit.** Observed: inline sign-up form on landing; pricing with monthly/annual toggle and a free tier limited by client count. Principle: reveal limits openly. OR: if inquiry form is on the landing page, keep it short; show what is included per plan without fake prices.
- **BM03 TrueCoach.** Observed: promo banner displaced the sign-up CTA at 390. Principle: do not let promotions outrank the main action. OR: no promo banner above the CTA on mobile.
- **BM04 Hevy.** Observed: only feature copy about logging; no UI seen. Interpretation: prior values and rest timer are standard expectation but unverified here. OR: keep prior values and timer as acceptance items; benchmark them with an authorized account later.
- **BM05 Future.** Observed: three-step explainer and "Plans start at $179/month" on landing. Principle: price anchor plus steps reduces uncertainty. OR: show a truthful "how it works" in 3 steps; show prices only when Or approves them.
- **BM06 Headspace.** Observed: numbered categories, calm copy, promo CTA. OR: one clear daily next step on trainee home; reassuring feedback, no pressure.
- **BM07 FORM.** Observed: full-bleed photo, centred serif headline, white pill CTA, uppercase tracked labels, promotional price in hero. Interpretation: photography carries mood; copy stays short. OR: one hero image at most, human photography from Or herself.
- **BM08 POSTURE.** Observed: persistent "Book a Class" in header; offer ribbon; membership tiers. Agency case study says the earlier site lacked structure for booking. OR: keep an always-reachable inquiry/booking CTA in the public header.
- **BM09 Reps (Hebrew).** Observed: native `he`/`rtl`; blue accent on white; two stacked 320x52px CTAs at 390; accessibility button and WhatsApp float on content. OR: RTL as default; keep floating widgets from covering the primary CTA or a set-logging control.
- **BM10 Duolingo (blog only).** Observed: articles about path, streak, milestone. Interpretation: single path and short feedback; health context needs rest/pause to count as adherence. OR: no streak pressure; test with users first.
- **BM13 Apple, Nike, Linear.** Apple: short-session and personalised-plan claims; Nike page failed; Linear's 390 overflow is a warning, not a model. OR: no copy from these; Nike excluded.

## Momentus (BM12) art direction
Evidence limit, stated first: the live template pages loaded without CSS or images, so rendering could not be observed. The only visual evidence is the Temlis listing preview (BM12c, `shots/BM12c-momentus-temlis-1440.jpg`) plus page text/DOM. Everything below is labelled accordingly. No exact hex values are claimed; sampling the compressed preview would not be reliable.
- **Colour (observed in preview image):** soft grey-blue photographic backdrop with warm peach glow at the edges; model clothing in off-white and pale sky blue; light off-white content panel beneath the hero. The Temlis frame around it uses a light neutral grey page, white cards and near-black buttons. Light blue as an accent and dark neutral for primary actions matches the client taste note OR-R01 (spec section 2); the note's "alternating light blue and dark accents" is from the owner, not re-verified on the live template.
- **Typography (observed in preview):** large modern sans headline, light weight, centred over the photo; a smaller paragraph below it; the lower panel uses a large sans statement ("Discover the transformative power of...") at roughly half the hero size. Font family not identified.
- **Photography (observed):** two yoga poses, calm closed-eye expressions, half-length framing, the image fills the hero edge to edge with text overlaid in the open centre; a smaller portrait inset in the lower panel. Interpretation: faces and posture, not equipment, create the wellness mood. OR must use Or's own photography (rights-cleared) and not these images.
- **Layout rhythm (observed in page text order, not rendering):** hero, services (yoga, fitness training, workshops), team cards (four trainers with "Learn More"), pricing, "Why choose us?", repeated "Join Now". Interpretation: large hero, then repeated service blocks, giving a slow, spacious rhythm.
- **CTA (observed):** header "Join now"; hero buttons "Join Member" and "Start for free"; "Join Now" repeated per benefit block. Interpretation: one dominant action repeated, which is low-friction but repetitive; OR should word it as a specific inquiry ("Book an intro call").
- **Plan cards (observed in text; layout not seen):** three plans, Starter $14, Basic $29 labelled "Start My 15-day Trial", Premium $139, each with 4-5 bullet lines about classes, sessions, online resources; CTA wording differs between cards ("Contact" vs trial). The prices are template placeholders. OR must not show any price until Or approves it; it should use consistent CTA wording across plan cards.
- **Not observed:** exact spacing, radii, shadows, motion, real contrast ratios, dark sections, the graphic motif, mobile layout of the template.

## Honest limits
No claim of outperforming any reference. No human or field data. Screenshot of a cookie/consent state, popups and geo variations were not controlled. Re-run after the website-files and Shopify CDNs are allowed to complete BM12 and BM07.

## Addendum 2026-12-02 — BM12/BM07 recaptured with styles
After allowing the asset CDNs, `BM12a/b-restyled-*` and `BM07a-restyled-*` were captured with full CSS. Measured with `getComputedStyle`:
- Momentus body and H1 use Inter. The H1 is 60px at 1440 and about 50px at 390.
- The page background is `rgb(246,246,246)`. There is no overflow at 390.

Observed in the screenshot:
- A dark, rounded pill navigation bar with one light "Join" CTA.
- A four-petal mark.
- 24px-radius photo cards of pale-blue equipment on blue-grey.
- A saturated lime/yellow text card next to the photo cards.

The hero text animates in and was empty at capture time. FORM's body face is `alt-riviera`, and no H1 was found. Interpretation for OR:
- Or's "banana" preference matches a bright yellow accent card in the Momentus composition, not a pale background.
- Photography carries the warmth. Typography stays a plain modern sans.
