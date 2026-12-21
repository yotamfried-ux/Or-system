# Landing visual review • 16 December 2026

[Source inventory](source-manifest.md) · [Section digests, geometry, typography and image paths](runs/visual-dec16.json) · [Executed browser cases](runs/browser-dec16.tsv)

The eight checks in `sha256sum -c SHA256SUMS.txt` passed in the [originals directory](../../specification/client-source/landing-2026-12-12/originals/). I extracted the eleven embedded PNG references from the original DOCX and reviewed them alongside browser-rendered contact sheets, with the supplied seven photos retained in their existing locations. The document includes design examples. Approved Hebrew copy, the later visual language and the specific SHARED adaptation take precedence over stock text, placeholder images and sample colors.

## Comparison of the actual compositions

| Embedded image | Browser observation and decision |
|---|---|
| 1 | Seated portrait and introduction appear together with the biography. The landscape composition retains the supplied photo and a fact badge. |
| 2 | Heading and free-text prompt on the right, nine expandable answers on the left at desktop width. They stack on narrow screens. |
| 3 | Four stages with selectable answers. Changing the last answer changes the recommendation and WhatsApp text. |
| 4 | The blue consultation prompt handles an undecided visitor. No extra commercial service was inferred from the example. |
| 5 | Three category cards, two portraits and one typographic small-group tile. ONLINE opens the comparison. PRIVATE and SHARED turn with keyboard and touch. |
| 6 | Six suitability points and three caution points beside the heading and action on desktop. |
| 7 | No approved testimonials available. Sample quotations are absent from the page. |
| 8 | Context-specific WhatsApp links present. The browser checked destinations and decoded text without sending a message. |
| 9 | The dark motivation band uses the original monochrome training photo. It is on the right in the Hebrew layout, opposite the example. |
| 10 | Three numbered misconceptions, statements and responses follow the opening band. |
| 11 | Final dark section, mirror portrait, short conversation example and action. The desktop sides are reversed relative to the example. The synthetic lead form extends this section. |

## Browser experiment and limits

Chromium on Linux, reduced motion, Hebrew locale, 1440×900 and 390×900. Disposable local PG15, synthetic Dec 12 seed, lead collection on for the fixture. Only loopback requests were allowed during capture. Each pass took nine home and four online section screenshots per width, after font readiness, image decoding and scrolling. The capture helper was run from the disposable workspace. Its reproduction path is `node scripts/verify/landing-visual.mjs` with the loopback review variables and TEST_CHROMIUM. The original capture also wrote temporary PNGs for visual review. The before run at 3dadb70 had no independent duration log. The second at 31ebeb7 took 34 seconds. Both produced 26/26 measurements.

Twenty-four of 26 section images matched byte for byte. The 390 px comparison and following action differed. Both were viewed after the change. BASIC and PREMIUM now fit side by side, the Hebrew cells wrap and the closing links fit the card. The previous 320 px comparison hid 154 px horizontally. The 73fdc58 layout and 3c12574 focus clearance were exercised at 320, 360, 390, 430, 480 and 768 px. A sticky header had occupied about 79 px at narrow width. The focus test now checks clearance without manually shifting the page.

This is an intermediate visual regression result. The screenshots measure identical builds only when fonts, browser, viewport and content are held constant. They do not prove source equivalence from a hash, motion quality, legal approval or production acceptance. Real hardware, assistive technology, Instagram WebView, owner approval of the mirrored arrangements, comparison of the remaining private product screens and a final candidate pass are outstanding.
