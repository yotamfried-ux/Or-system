# Design lint renders — not product code

These static HTML files exist only so that HTML-based design checks (Hallmark `sloplint`, Impeccable `detect`, Playwright width sweep) can run against the chosen Figma direction. They are **not** the frontend, are not imported anywhere, and must not be shipped. Frontend development waits for Or's explicit approval.

- `workout.html` — trainee workout execution (390 reference) in the Wellness Fusion system.
- `landing.html` — public landing page in the same system.

Content is placeholder copy taken from the Figma file; no prices, testimonials or qualifications are invented.
