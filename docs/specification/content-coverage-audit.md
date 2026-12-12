# Content and design coverage audit (2026-12-12)

Method: the original `.docx` files (zip supplied by Or) were converted to text paragraph by paragraph and each paragraph was searched, whitespace/punctuation-normalised, in the repository's `client-source/*.md` and in all application source (`src/**/*.{ts,tsx,json}`). Automated string matching proves presence, not correct behaviour or placement.

| Source | Paragraphs | Missing from repo markdown | Not found verbatim in app source |
|---|---|---|---|
| Plans and packages V2 | 57 | 0 | 8 — all headings/notes for the editor ("fields to complete later"); package bodies and comparison table are present |
| Onboarding questionnaire | 106 | 0 (2 hits were an `&quot;` decoding artefact) | 12 — headings, the "כן / [ ] לא" checkbox formatting of the five health questions (the questions themselves are rendered as yes/no choices), the signature label, and the response-hours paragraph (see conflict below) |
| Welcome messages V2 | 18 | 0 | 8 — behaviour description and headings; the BASIC and PREMIUM message bodies are present |
| Updated terms | 15 | 0 | 1 — title carried an internal "(V2)" tag, now hidden from display |
| Measurement guide | 45 | 0 | 1 — table row label "1 (פתיחה)" |
| Check-in specification, feature specification part 3 | — | 0 | behaviour specifications (not display text); implementation exists (monthly/weekly check-ins, defaults, templates, Deload drafts, guide) but each behaviour still needs its end-to-end test |

## Source conflict that needs Or's decision
The onboarding questionnaire states WhatsApp response hours of Sun–Thu **09:00–19:00**, Friday to **13:00**. Welcome Messages V2 (stated to be the updated wording) and the versioned policy rules use Sun–Thu **10:00–22:00**, Friday to **14:00**. The app currently uses 10:00–22:00 / 14:00 everywhere. Status: **CLIENT_APPROVAL_PENDING** — do not change without Or's confirmation.

## Design source
The uploaded `or-momentus-preview_1.html` is byte-for-byte equivalent to `design/references/or-momentus-2026-12-11.html` once `<script>` elements are removed (same markup, same ids). It additionally contains an injected host/Firebase configuration script, which is deliberately not committed.

## Cross-screen consistency (`scripts/verify/consistency-audit.mjs`, 22 routes, 1440 px, public-release mode)
- All routes: `dir=rtl`, `lang=he`, body font Heebo, background `#F5F5F5`, no horizontal overflow.
- Fixed this round: page and card headings were weight 650/700 while Or's reference uses Heebo Black/ExtraBold — now 900/800 everywhere; link and focus colour was a blue (`#1d4f9c`) that is not in Or's palette — now the primary ink `#222222` with underline.
- Remaining non-palette colours are neutral greys for secondary text and the functional status colours (urgent red, success green) that the palette audit (`tests/tools/color-audit.mjs`, 34 screens, 0 violations) retains for accessibility.
- Button radius is the pill (999 px) on all screens; heights follow the small/default/large sizes (36/44/48). Card radius 26 px.
- Heading sizes differ by role of the page (landing hero 48, page title 44, auth card 28–30, coach Today greeting 30 per the reference); this is intentional hierarchy, not drift.
- Axe-core: 0 violations on 4 audited pages after the change.
