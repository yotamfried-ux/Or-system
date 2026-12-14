# Authoritative Source Manifest

Baseline commit: `53a3a713cc4875b9179903d1d2fc70d04ee3f087`

## 1. Binary Originals (`docs/specification/client-source/landing-2026-12-12/originals/`)

| File | Bytes | SHA256 | Retrieval Status | Notes / Mapping |
|---|---:|---|---|---|
| `landing-update-original.docx` | 1,807,440 | `9e88a3b70f67f3f15b1b18a4e5aee1e889b79a3c8d054f357210f36f74958a6a` | `VERIFIED_LOCAL` | 98 text paragraphs, 0 tables, 11 embedded PNGs (`word/media/image1.png`–`image11.png`). |
| `01-dumbbell-mirror.jpeg` | 769,858 | `71f0759d88afe49fd677844b3b3494f477cab474f5390d7ddcd35a7fbee469fd` | `VERIFIED_LOCAL` | Original photo -> `public/or/lp/private-*.webp` |
| `02-mirror-portrait.jpeg` | 438,188 | `a4331a67ed1043cce634bdef6013a1cc5602fca2d7c897626424bc82787f3dc2` | `VERIFIED_LOCAL` | Original photo -> `public/or/lp/final-*.webp` |
| `03-black-white-barbell.jpeg` | 508,710 | `993a4da89d9de3a133264615605516a6d8a4f7299cb5ce7d68d90abcbe900dbd` | `VERIFIED_LOCAL` | Original photo -> `public/or/lp/motivation-*.webp` |
| `04-seated-portrait.jpeg` | 397,524 | `641a9f5ca36b3177cd0fe0197dc115bd04605c47dbf3f0dada5741dddb7c74b4` | `VERIFIED_LOCAL` | Original photo -> `public/or/lp/about-*.webp` |
| `05-side-portrait.jpeg` | 279,155 | `a03d903d7a0ed1dfc45853a385ec79c346a4f2e1a1cbbdfd71538dd4e65f7981` | `VERIFIED_LOCAL` | Original photo (optional/unused derivative) |
| `06-barbell-squat.webp` | 272,516 | `6fd58dd410eaf16292846784cc6e74356bbf7539a65cdf21223754b91520fea9` | `VERIFIED_LOCAL` | Original photo -> `public/or/lp/hero-*.webp` |
| `07-dumbbell-portrait.webp` | 129,118 | `4e7e7c48dbe16b7ecb3ff82016b50dde330bedb0bf19c652c4b26d1276ba063f` | `VERIFIED_LOCAL` | Original photo -> `public/or/lp/online-*.webp` & `online-page-*.webp` |
| `SHA256SUMS.txt` | 727 | `e379f37b4293c1fe776dfe69ec828206200bf32a351f0ffe22caa1e62752a087` | `VERIFIED_LOCAL` | Checksum manifest for the 8 original binaries. |

### Embedded DOCX Visual References (`landing-update-original.docx`)
- `word/media/image9.png` (P6): Section 2 — Initial hook & photo
- `word/media/image10.png` (P16): Section 3 — 3 Strength-training myths (2-col rows with strikethrough quote)
- `word/media/image1.png` (P19): Section 4 — About Or photo placement
- `word/media/image5.png` (P32): Section 5 — 3 Service cards (`ONLINE`, `PRIVATE`, `SHARED`) with photos + icon badges
- `word/media/image4.png` (P37): Section 5 — Service card addition reference
- `word/media/image8.png` (P67): Section 5 — Direct contextual WhatsApp bubble
- `word/media/image6.png` (P82): Section 6 — Fit / Not-fit callout box
- `word/media/image7.png` (P84): Section 7 — Testimonials section reference (intentionally omitted: no approved content)
- `word/media/image3.png` (P92): Section 8 — 4-question fit quiz
- `word/media/image2.png` (P104): Section 9 — FAQ accordion + quick-question textarea + suggestion pills + WhatsApp send
- `word/media/image11.png` (P108): Section 10 — Final CTA

## 2. External Google Docs & Unretrieved Binaries

| Source | Location / ID | Retrieval Status | Notes |
|---|---|---|---|
| Initial website feedback (GDoc) | `https://docs.google.com/document/d/1vnJd-RZq9UQZoFVHt_Z1Jr_i8FD7ArGQcVad8h3NrZM/edit` | `SOURCE_MISSING` | HTTP 401 Unauthorized on export; no authenticated Google Docs connector active. |
| Dec 12 landing requirements (GDoc) | `https://docs.google.com/document/d/1l8co7YfHHtIEJkPE2V_gLMpr6BvhbNduxcDuOzHZARA/edit` | `SOURCE_MISSING` | HTTP 401 Unauthorized on export; local binary DOCX `landing-update-original.docx` verified instead. |
| Measurement guide (GDoc) | `https://docs.google.com/document/d/1OSSm-bOCvTaGJAJyE036QRoZRNYwyRnWQvtB2H7ExdE/edit` | `SOURCE_MISSING` | HTTP 401 Unauthorized on export; local transcription at `docs/specification/client-source/measurement-guide.md`. |
| Updated terms (GDoc) | `https://docs.google.com/document/d/1tU7KL6RmX_jC3JQfa8PqH-g5IshnjUbZshMWLi50aPA/edit` | `SOURCE_MISSING` | HTTP 401 Unauthorized on export; local transcription at `docs/specification/client-source/updated-terms.md`. |
| Dec 11 professional DOCX package | N/A | `SOURCE_MISSING` | Not committed in repository; local transcriptions exist under `docs/specification/client-source/`. |

## 3. Repository Specification Files (`docs/specification/`)

| File | Bytes | SHA256 | Status |
|---|---:|---|---|
| `V1.md` | 98,934 | `02e469a372d2e6e98da05b172d197a61bc204816629924b7677b060d1d85dd9f` | `VERIFIED_LOCAL` |
| `original.md` | 9,969 | `54d29ae16286e7f69cceb015230ba738ea4503945c60a847ef49266e3e195ba` | `VERIFIED_LOCAL` |
| `production-qualification-master.md` | 32,116 | `da294b956dda82bd3d1e19826cdf83a7439e39fa3cd4f95b46f6d926d153a66` | `VERIFIED_LOCAL` |
| `requirements-traceability.md` | 31,665 | `af0fdfa691df80b28dfde27397b18cc98d7383e4ef7664af96ca498e59245479` | `VERIFIED_LOCAL` |
| `business-owner-controls-and-reports.md` | 13,001 | `0990daed2f23a833a082ebeca4f3ac73e3d9d22a21b921a1eb5abf5cdf3ff725` | `VERIFIED_LOCAL` |
| `customer-management-and-excel-export.md` | 8,403 | `09641499d415f096d87894fe1202607a118734c581d2988972d44a3d` | `VERIFIED_LOCAL` |
| `frontend-benchmark-qualification.md` | 20,955 | `25ced772c287c1bf9abf6d9e0037db92ce7052372f4c48083645878c29de3bb6` | `VERIFIED_LOCAL` |
| `content-coverage-audit.md` | 3,349 | `bd704bda36a82b23ca731e84f16947d41b8c4cc0d2e4f50846d9667baa5ff277` | `VERIFIED_LOCAL` |
| `client-source/check-in-specification.md` | 1,717 | `c891532bcd09e1f7c66a3e0e3c2b31af780c28fc7e2348be54d8d69d2c7de6ca` | `VERIFIED_LOCAL` |
| `client-source/feature-specification-part-3.md` | 3,025 | `332ea06ab36e1d440b8e60816252a1217a51db594d0e2b73a3d3176451d4e8c0` | `VERIFIED_LOCAL` |
| `client-source/measurement-guide.md` | 4,898 | `352b034b8483f934ac200bd8902956c2e9359720681e45ef699987b16546bac6` | `VERIFIED_LOCAL` |
| `client-source/onboarding-questionnaire.md` | 15,664 | `a897d7cdf082079d287673b71ee05057ea3f716474eacba0264e0bfee24321fd` | `VERIFIED_LOCAL` |
| `client-source/plans-and-packages-v2.md` | 4,759 | `5f10ea053c24c3fd2d0dd9fa6ecc97c35ac45b9201b1eb2a58ceed6370f4ad5e` | `VERIFIED_LOCAL` |
| `client-source/updated-terms.md` | 5,217 | `92d894e5622116f189470c51fbb5f9048a3d61cf687c370ce1795f24a85b0f09` | `VERIFIED_LOCAL` |
| `client-source/welcome-messages-v2.md` | 3,201 | `07c558da03b51edb868ebe5826c58d3bfa29594cc66a17189d98766a74b7e321` | `VERIFIED_LOCAL` |
| `client-source/landing-2026-12-12/README.md` | 6,324 | `830a5be6ce90d5c694bc43625bd7c8cf424387cd9be1cc06e817ae560acb484a` | `VERIFIED_LOCAL` |
| `client-source/landing-2026-12-12/landing-update-source-text.md` | 9,960 | `7c173134bf58286efa24b094decec5250ffd9e56b92a4924cf2900f9e1825a5e` | `VERIFIED_LOCAL` |
