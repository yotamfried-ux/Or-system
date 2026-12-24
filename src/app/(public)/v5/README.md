# Landing V5

Ported 1:1 from the client-supplied `V5 Preview` HTML (2026-12-20): same markup structure, class names (prefixed `v5-`),
tokens, motion and container queries. Preview-only tooling (iPhone frame, preview bar, JSON editor, toast) was not ported.

- Styles are isolated under `.v5-root` / `v5-*` so `/online`, legal pages and the apps keep their own CSS.
- Images: `public/or/lp/v5/*.webp`, extracted unchanged from the preview's embedded data URIs.
- The large photos are offered as AVIF first (`<picture>`, same sizes as the JPEG, which stays for older browsers). After replacing a JPEG, create the AVIF again with `sharp(file).avif({ quality: 58, effort: 6 })`: a photo of about 200 KB becomes about 40 KB.
- WhatsApp links use the canonical config in `src/content/business.ts` (`wa-links.ts`).
- **Hidden until Or approves** (flags in `sections.tsx`): draft testimonials (`TESTIMONIALS_APPROVED`) and the unsourced
  "+100 מתאמנות מרוצות" figure (`CLIENT_COUNT_VERIFIED`). Flip a flag to publish exactly what V5 shows.
- The public page and the owner preview use the same LandingView. Unedited legacy fields fall back to the V5 copy. Settings control edits, sections, images, SEO and publication. Publication and rollback are independent owner actions.
- The promotion check compares the public projection's version and normalized title with the server-rendered main and heading. A withdrawn page must stay withdrawn. A changed snapshot requires a new check. Never overwrite a draft to make a code release pass.
