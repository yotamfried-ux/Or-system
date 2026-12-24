# מטריצת עקיבות V1 — דרישות, משימות וראיות
סטטוס כל השורות: PLANNED / NOT TESTED במערכת. מזהים יציבים לשימוש בכרטיסי עבודה, Figma, בדיקות ו-PR. אין להסיק מימוש מאב-טיפוס. מספרי סעיפים מתייחסים למקור שנשמר ב-V1.
| ID | סעיף מקור | דרישה | מסך/מודול | בדיקת קבלה עתידית |
|---|---|---|---|---|
| R01 | 1 | RTL, מאמנת ומתאמן בכל מכשיר | Shell + nav | שני תפקידים; 320–1920; Android/iOS; כיוון/מקלדת; ללא חיתוך |
| R02 | 2א | שם, גיל/לידה, אימייל, טלפון, פנייה, עיר, סוג מסלול | Onboarding identity | שמירת כל שדה ופתיחה חוזרת; אין גישה לאחר |
| R03 | 2א | טריגר, שגרה, ניסיון קודם | Onboarding motivation | שמירת תשובות ושליפה מורשית (24.12.2026: הוסר מהטופס, נעשה בטלפון) |
| R04 | 2א | רמת אימון מרובה, 1/2/3/4/5+, 30/45/60/75, מקום וציוד | Preferences | כל האפשרויות המקוריות; ריבוי בחירה נשמר (24.12.2026: הוסר מהטופס, נעשה בטלפון) |
| R05 | 2א | מטרות והעדפות תרגילים | Goals | כל קטגוריות המקור ועריכה (24.12.2026: הוסר מהטופס, נעשה בטלפון) |
| R06 | 2ב | שאלון רפואי, חתימה מלאה, תאריך, שנתיים, כן→אישור רפואי עד 3 חודשים | Health | בדיקות תאריך גבול, כן/לא, אישור חסר/פג לפי מדיניות מאושרת; פרטיות |
| R07 | 2ב | Basic/Premium, 3/6 חודשים, חידוש חודשי, 10 ימי עסקים, הקפאה Premium (דוגמת 14/3), זמני מענה | Membership online | חישוב חידוש/ביטול/הקפאה לפי התקנון המאושר, Basic אינו זכאי |
| R08 | 2ב | אישי פיזי: 3/6 חודשים, שינוי 24h, ביטול 14 ימי עסקים, הקפאה חריגה עד שבוע, זמינות | Membership physical | מועדי גבול, חגים לפי מדיניות, זכאות והחרגות |
| R09 | 2ב | תקנון מותאם והבהרת אחריות רפואית/תזונתית | Consent | חתימה, version snapshot, קריאה לפני אישור |
| R10 | 3 | סיווג אימון, תבניות מוכנות ושמירת כל תוכנית כתבנית לשכפול | Program builder/library | שכפול לא משנה מקור; היסטוריה לא משתנה |
| R11 | 3 | סטים, חזרות, מנוחה חובה; RPE/RIR והערות רשות | Exercise editor | שמירה ועריכה עם/בלי שדות רשות |
| R12 | 3–4 | רגיל, סופר, דרופ, ג'ייאנט, קיבוץ ברור | Set groups | כל ארבעת הסוגים מופיעים ומקושרים נכון |
| R13 | 3 | סרטון לכל תרגיל, פרסונה אחידה כשאפשר, פיילוט AI ובקרת תנועה | Exercise video | הרשאה, נגן, חלופה בכשל, בדיקת מומחה לפני פרסום |
| R14 | 4 | רשימה אנכית לכל האימון | Workout | כל התרגילים נגישים ללא wizard כפוי |
| R15 | 4 | משקל וחזרות לכל סט, אימון קודם, בוצע מהיר | Set logging | ערך קודם מדויק; עריכה, סימון, מניעת כפילות, history |
| R16 | 4 | טיימר מנוחה ידני קבוע, הפעלה/איפוס | Timer | זמן מוגדר, reset, לא נפתח בכפייה, אינו מכסה תוכן |
| R17 | 4 | חלופה דומה ובונוס שהוגדר מראש | Swap | שני נתיבים מובחנים; אין גישה לתרגיל לא מורשה |
| R18 | 5 | משקל, היקפים, צעדים, אחוז שומן רשות | Progress metrics | עם/בלי אחוז שומן; היסטוריה וגרף נכון |
| R19 | 5 | סט תמונות חודשי פרונט/צד/גב והשוואה | Progress photos | שלוש זוויות, השוואת חודשים, העלאה חוזרת, גישה אסורה נחסמת |
| R20 | 5 | גנרטור תפריט אופציונלי לפי מדדים, disclaimer | Nutrition | feature toggle, הבהרה בולטת, כללים מאושרים |
| R21 | 5–6 | יעד חלבון למתאמנים נבחרים, חובה Premium, רשות/מוסתר Basic | Protein + check-in | זכאות וחובה נאכפות גם בצד שרת לפי הגדרות |
| R22 | 6 | תדירות שבועית/דו-שבועית/חודשית ויום לפי מסלול או אדם | Check-in schedule | שינוי תדירות, זמן מקומי, override, מניעת כפילות |
| R23 | 6 | משקל מול קודם, צעדים, אימונים מתוך מתוכנן, חלבון | Check-in form | השוואה נכונה לנתונים קודמים ולתוכנית |
| R24 | 6 | אנרגיה/שינה, עומס/התאוששות, רעב/שובע/הרגלי תזונה 1–5, 1–2 alert | Check-in scores | 1 ו-2 מעלים התראה, 3–5 לא עקב כלל זה |
| R25 | 6 | כאב/אי נוחות/פציעה, התראה מיידית, סרטון טכניקה | Health alert/media | דיווח מתועד, התראה מורשית אחת, כשל וריטריי |
| R26 | 6 | שתי שאלות פתוחות | Check-in notes | תשובות ועריכה לפי מדיניות; פרטיות |
| R27 | 6 | לוח שנה, ביצוע והזזת אימונים | Calendar | הזזה מורשית, תאריך מקומי, ללא אובדן או שכפול |
| R28 | 6 | צ'אט עם אזכור תרגיל/אימון | Chat | קישור פותח יעד מורשה; יעד חסר/אסור לא חושף מידע |
| R29 | 6 | דשבורד שבועי, סיום אימון, מילוי/איחור, חוסר פעילות, סוף/חידוש | Coach today | כל סוג אירוע, תיעדוף, תור מלא וריק, אין כפל |
| R30 | 6 | מסגרות, התחלה/סיום, יתרה והקפאות | Membership | יתרת זמן/אימון, שינוי והיסטוריה, תנאים לפי מסלול |
| N01 | 7–8 | UX מוכוון משימה, פרימיום, סטטוס אנושי, ללא צהוב רפואי | Design system / all | בדיקת הבנה, visual review, text+icon; מצבים אמיתיים |
| N02 | 8 | התמדה, מסלול, milestones, מנוחה, משוב, סאונד | Progress + workout | מנוחה אינה כישלון, חלקי אינו מלא, mute/reduced-motion, opt-in |
| N03 | 9 | Reuse First + סקילים | Tooling / CI | רשומת מקור ורישיון, התקנה מאומתת, בדיקות קוד ממוחזר |
| N04 | 9 | Google Cloud (Cloud Run + Cloud SQL PostgreSQL 15; היסטורית Supabase/Vercel), הפרדה לוגית, RLS | Auth/DB/API | גישה מוצלבת חסומה ב-API/DB/Storage/Realtime; role spoof נכשל |
| N05 | 9 | ניתוק, כפילויות, גירסאות, שחזור | Sync/jobs/data | reconnect בלי אובדן, idempotency, backup restore |
| N06 | 9 | ENV פרטי עם ערכים, inventory והעברה | Ops | אין ערכים ב-Git/client/logs; התאמת מלאי בלי הדפסה; rotation |
| N07 | 7–10 | פרטיות, נגישות, מדידה, מסירה | QA/operations | axe + ידני, בדיקת consent, ללא PHI telemetry, שחזור נקי והעברה |
| N08 | 10 | עיצוב מלא ואישור לפני Frontend | Figma / gates | כל המסכים והמצבים, מכשירים, אישור מתועד; Backend עצמאי מותר לפני אישור UI; אין Frontend לפני אישור |

## מוסכמות
כל דרישה מקבלת ביישום קישורי Figma, קוד, בדיקה וראיית ריצה. כל קבוצת מסכים תכלול happy path + loading/empty/error/offline/permissions/success לפי רלוונטיות. לא כל שורה היא מסך יחיד; הגדרת זרימות מלאה בשלב ד/ה. נוסחי מדיניות ודוגמאות מספריות שהמקור מציג כדוגמאות לא הופכים לכלל משפטי סופי ללא אישור.

## דרישות משפטיות נוספות
כל 24 מזהי L01–L24, מימוש ובדיקת קבלה מפורטים ב[מטריצה המשפטית](../legal/master-spec.md#2-מטריצת-דרישות-ובדיקות). כולם NOT_TESTED ב-OR עד ראיה. [מיפוי Backend](../legal/backend-handoff.md). שער N07/N08 כולל L11–L12; שחרור מותנה L24.

## הרחבת מדידה והעברת עיצוב
[A01–A10](../design/product-intelligence-implementation.md) — מדידה, תפעול, המרה, שיווק מורשה, פרטיות, אגרגציה ושיתוף לאחר מסירה; כולן NOT_STARTED עד ראיית מימוש. N01,N07,N08: [מדידות UX](../design/ux-task-paths.json), [מניפסט](../design/figma-handoff-manifest.json), [חוזה Frontend](../design/figma-to-frontend-handoff.md). אין הוכחת שימושיות/עמידה מלאה מאב-טיפוס. L02–L10,L18–L20,L22,L24 ↔ O17,E15,A01–A10.

## Business / cyber / design expansion
B01–B10 [requirements and tests](business-owner-controls-and-reports.md) extend R07–08,R27,R29,R30,N01,N04,N07,L13–14,L21,A01–A10; state NOT_IMPLEMENTED except pre-existing backend primitives and prototype surface evidence (no runtime tests in this turn). SEC01–SEC10 [security plan](../security/security-qualification-plan.md) extend N04,N07,L03–L10,L20,L22,L24 and A07/B10; NOT_TESTED. [133-screen manifest](../design/figma-handoff-manifest.json) / [business measurement](../design/business-design-validation.json) / [learning](../design/ui-ux-learning.md) / [frontend handoff](../design/figma-to-frontend-handoff.md) are evidence for design structure only. A07/B10 direct EOS API synthetic integration mandatory; live approval pending O17.

## Customer/Excel extension
[B11–B15](customer-management-and-excel-export.md) extend B04,B06–B09,A01–A10,L03–L10,L24 and SEC04/05/07/09. Design coverage [evidence](../design/customer-excel-ux-validation.json), implementation NOT_STARTED; 36 new frames and 49 graph paths, no runtime export or human usability evidence.

## V4 information architecture and simplicity
[SUX01–SUX07](../design/workspace-v4.md#יעדי-קבלה-מוצעים-מחייבים-לבדיקה) cross-cut R01,R10–17,R22–30,N01–02,N04,N07–08,B01–B15,A01–A10,L01–L24,SEC01–SEC10. All prior requirements retained. [Map](../design/workspace-v4-manifest.json) covers all 198 previous frames as contexts/reference and 53 new coach states. Status: structural review candidate; [active inventory](../design/workspace-v4-review-inventory.json), 425/425 reachable, no named unwired or invalid targets; human/task/runtime acceptance NOT_TESTED.

Backend branch-specific historical evidence: [verification](../architecture/verification.md). No new backend test execution in design review.

## Implementation status — 2026-12-01
B01–B06, B07 (query logic), B08, B09 (manual ledger), B11–B15: implemented and PROVEN on local disposable Supabase with synthetic fixtures; see [verification](../architecture/verification.md#b-series-backend--2026-12-01-branch-claudegreat-johnson-p2etui--f03453e-local-docker-supabase) for evidence and open gaps (operating hours, no-show policy, intervals, double-booking definition, contact export approval, O03 decision on hard-coded notice examples). B10, A01–A10, E02–E10: NOT IMPLEMENTED (next). Frontend: none (design approval pending). Hosted: NOT TESTED.

## Public landing page — LP01–LP08
[Canonical V1 §23](V1.md#23-דף-הנחיתה-הציבורי-של-אור--הרחבת-v1-01122026). New requirements PLANNED / NOT TESTED in software; no real publication or lead processing. LP01 public RTL and device access; LP02 approved plan projection; LP03 owner editor; LP04 versioned publication/rollback; LP05 private lead inbox and abuse controls; LP06 consent/legal/content; LP07 SEO/accessibility/privacy-safe measurement; LP08 isolated backend/RLS/storage. Each acceptance criterion is in §23; link exact code, Figma frames, tests and evidence before any PASS. Existing requirements retained.


## Landing client feedback — P1 (2026-12-07)

Canonical acceptance and scope: [V1 §26](V1.md#landing-client-feedback-p1). Next implementation batch; all OPEN / NOT TESTED for this revision. Earlier PR #10 test evidence is baseline only, not proof of the new requirements.

| ID | Parent | Target / evidence required |
|---|---|---|
| LP-P1-01 | LP01, LP07 | PlansCarousel + landing CSS: centered snap, two neighbor peeks where available, RTL/touch/keyboard/reduced motion; before/after and Playwright width/edge tests. |
| LP-P1-02 | LP01, LP07 | Stable per-plan palette tokens, visual comparison, color audit and contrast; Or's palette sign-off separate. |
| LP-P1-03 | LP01–LP05, LP08, B05 | Published catalog completeness (online Basic/Premium and physical weekly frequency), owner editor and snapshot/lead consistency; synthetic fixtures, API/DB/Playwright evidence; missing business values pending Or, no invention. |
| LP-P1-04 | LP01, LP06, LP07 | Hero image treatment, contrast/CTA/crop/header/performance and responsive screenshots; Or review. |
| LP-P1-05 | LP01, LP06, LP07 | Alternative about photo compositions, responsive screenshots and approved/temporary asset handling; Or review. |

Implementation must reconcile main with PR #10 without overriding unrelated work; no production release, no real customer data or payment activation. Status updates require actual revision-specific test evidence.


## P1 — Or authoritative design and professional content (2026-12-11)

Canonical requirements: [V1 §27](V1.md#or-authoritative-design-content). Newest source package supersedes earlier conflicting requirements; retain all non-conflicting functionality, security and release gates. Earlier LP-P1 work is subordinate where inconsistent. All new rows OPEN / NOT TESTED.

| ID | Existing scope | Required implementation and evidence |
|---|---|---|
| OR-P1-01 | §8, §24, LP01/07 | Authoritative HTML design tokens, native reusable components; reference vs rendered screenshot comparison, updated color audit, contrast. |
| OR-P1-02 | LP01–08, SUX01–07 | Landing and coach Today fidelity, live data and actions; visual and E2E evidence. |
| OR-P1-03 | V1, SUX01–07, §26 | Full route/component inventory, coherent styling and non-regression of separate coach/trainee flows. |
| OR-P1-04 | LP03/06/07/08 | Asset manifest, supplied logo, six image placeholder replacements or explicit missing assets, licensing, image load tests. |
| OR-P1-05 | B05, LP02–05 | Four tiers, approved offerings/public snapshots, correct content/lead selection, no invented prices or weekly frequency. |
| OR-P1-06 | V1 §2, L01–24 | Exact onboarding fields and content; versioned consents, health gate, privacy and completion tests. |
| OR-P1-07 | V1 §2, §24 | Plan-specific welcome, once-only/dismiss/reopen, skippable repeatable walkthrough, entitlements and links. |
| OR-P1-08 | V1 §4, LP07, B05 | Monthly/weekly check-in distinction, Premium-only weekly and video limit, private measurements and photos, graphs, alerts, data integrity/RLS. |
| OR-P1-09 | V1 program builder | Defaults and overrides, template copy, configurable Deload recommendation and coach-approved draft; persistence and permission tests. |
| OR-P1-10 | B01–10, L01–24 | V2 terms and response-window source, 48h/7d/14d boundaries, versioning, no retroactive application, legal approval before activation. |

Source: [sanitized HTML reference](../../design/references/or-momentus-2026-12-11.html), [Or's original review](https://docs.google.com/document/d/1vnJd-RZq9UQZoFVHt_Z1Jr_i8FD7ArGQcVad8h3NrZM/edit), and the eight-file professional ZIP supplied by Yotam on 2026-12-11 (full originals must be available to implementing agent). Record per-source fields and evidence before closing any row. Prior tests from PR #10 are baseline only.

## OR-P1 implementation status (branch `claude/or-p1-completion`, verified locally on PG16 without GCS)

Statuses: IMPLEMENTED (code exists), VERIFIED (revision-specific automated evidence), PARTIAL, BLOCKED (needs infrastructure owned by Antigravity), CLIENT_APPROVAL_PENDING. PG15, GCS-backed media, screen readers and the Instagram in-app browser are NOT TESTED here.

| ID | Status | Evidence / what remains |
|---|---|---|
| OR-P1-01 | IMPLEMENTED, side-by-side checked by eye at 1440 and 390; automated pixel diff NOT DONE | Tokens in `src/styles/ds.css`; consistency audit over 22 routes (`scripts/verify/consistency-audit.mjs`); colour audit 0 violations; axe 0 violations on 4 pages |
| OR-P1-02 | IMPLEMENTED, VERIFIED functionally | Landing and Coach Today in native React; E2E U16, T29, oracle-weekly pass; lead flow (journey A) passes |
| OR-P1-03 | PARTIAL | All coach/trainee/auth routes styled and swept at 320–1920; width sweep covers 32 screenshots; no full-route visual regression suite |
| OR-P1-04 | IMPLEMENTED (Dec 12), CLIENT_APPROVAL_PENDING | The landing page now uses Or's own photos (7 originals, SHA-256 verified; WebP derivatives with metadata stripped; manifest in `client-source/landing-2026-12-12/README.md`). The AI scene images are no longer used. Or must approve the selection and the OG image |
| OR-P1-05 | PARTIAL, CLIENT_APPROVAL_PENDING | Four tiers and approved texts in app; no prices invented; landing content and plans must be published by Antigravity; WhatsApp-hours conflict (09:00–19:00 vs 10:00–22:00) awaits Or |
| OR-P1-06 | VERIFIED functionally | Onboarding E2E (U15, activation); health declaration and V2 terms flow; legal text is a draft until legal and Or approve |
| OR-P1-07 | VERIFIED functionally | `journeys-bd.spec.ts` journey B: the welcome shows once (10:00/22:00/14:00, not 09:00) and `welcome_seen` is set; the 4-step walkthrough runs once (`tour_seen`) and does not return after reload; the first workout opens |
| OR-P1-08 | PARTIAL | Check-in (U07) and measurement (U08) VERIFIED; weekly-only fields, technique video and photos BLOCKED (need real GCS) |
| OR-P1-09 | VERIFIED functionally | `program-publish.spec.ts`: publish, assign, Deload gated by explicit approval; package change `package-change.spec.ts` |
| OR-P1-10 | PARTIAL | V2 terms displayed with versioning; 48h/7d/14d boundary logic is database-side and needs Antigravity's PG15 run |

Cross-cutting: access control, logout, session expiry and owner TOTP are VERIFIED (`access-control.spec.ts`, `owner-totp.spec.ts`); public-release indicator scan PASS (86 route/viewport combinations).

## Dec 12 landing update (OR-L12)

Source: `client-source/landing-2026-12-12/originals/landing-update-original.docx` (SHA-256 9e88a3b7…). Evidence was gathered on branch `claude/gallant-mccarthy-x84096`, with a production build (`next start`), local PostgreSQL 16 and synthetic data. Statuses use the project vocabulary. Implementation status and verification status are listed separately.

| ID | Requirement | Implementation | Verification |
|---|---|---|---|
| OR-L12-01 | Originals preserved byte-for-byte | DONE: `originals/` with `SHA256SUMS.txt` | PASS: 8/8 locally and 8/8 re-downloaded from the remote |
| OR-L12-02 | Ten sections in Or's order | DONE: `src/app/(public)/page.tsx` | PASS: `landing-dec12.spec.ts` checks the section order (mobile and desktop) |
| OR-L12-03 | Hero: photo 06, WhatsApp CTA, login link | DONE | PASS: E2E (hero WhatsApp message = general) and screenshots at 8 widths |
| OR-L12-04 | Motivation (photo 03 and page-1 text) | DONE | PASS: content-completeness and screenshots |
| OR-L12-05 | Three misconceptions with Or's explanations | DONE | PASS: E2E counts 3; text matches verbatim |
| OR-L12-06 | About: "נעים להכיר, אני אור.", photo 04, full biography | DONE (biography comes from the CMS JSON) | PASS: E2E heading; completeness verbatim |
| OR-L12-07 | Three public categories; four internal packages unchanged | DONE (`service-cards.tsx`); no schema or entitlement change | PASS: E2E; pgTAP 674/674 unchanged |
| OR-L12-08 | ONLINE card links to `/online` | DONE | PASS: E2E navigation and back link (found and fixed a doubled-hash bug in the back link) |
| OR-L12-09 | PRIVATE and SHARED flip cards (smooth; keyboard and touch; accessible; reduced motion; no clipping) | DONE | PASS: E2E (Enter, focus moves, `aria-expanded`, hidden face `aria-hidden`, card-surface click, back face within card bounds); axe 0 with both cards turned. Real touch device: PENDING |
| OR-L12-10 | SHARED does not imply that a solo portrait shows a group | DONE (typographic tile) | PASS: E2E asserts no `img` in the SHARED card |
| OR-L12-11 | Suitability: 6 yes, 3 no, CTA | DONE | PASS: E2E counts |
| OR-L12-12 | Testimonials: genuine only | Section not rendered (`testimonials = []`) | PASS: E2E asserts the section is absent. Content: CLIENT_APPROVAL_PENDING |
| OR-L12-13 | Questionnaire: question 4 with 3 exact options; recommendation leads to WhatsApp | DONE (`quiz.tsx`) | PASS: E2E for all three answers (online/frontal/undecided → message prefix); no sensitive data in the URL |
| OR-L12-14 | FAQ: nine exact questions and answers in an accessible accordion | DONE | PASS: E2E compares all 9 questions and answers verbatim |
| OR-L12-15 | Final section: "הצעד הראשון הוא מילה אחת.", plural copy, photo 02, WhatsApp | DONE (plural copy is AUTHORED) | PASS: E2E message "כוח". Copy: CLIENT_APPROVAL_PENDING |
| OR-L12-16 | `/online`: intro steps, BASIC and PREMIUM, comparison, contextual WhatsApp, back link, no prices | DONE | PASS: E2E (2 cards, comparison rows, basic/premium messages, no ₪) |
| OR-L12-17 | One canonical WhatsApp number; visitor-initiated messages | DONE (`src/content/business.ts`) | PASS: E2E checks every `wa.me` link (number, `_blank`, `noopener`); 12 links on `/`, no auto-send |
| OR-L12-18 | Images: WebP, responsive, metadata stripped, OG; AI imagery replaced | DONE | PASS: Pillow metadata check; hash cross-check found no originals in `public/` |
| OR-L12-19 | Originals and DOCX not reachable through public routes | DONE | PASS: `check:indicators` MUST_404 list includes source paths; 88 combinations PASS |
| OR-L12-20 | Palette and no cream/brown/navy | DONE | PASS: colour audit 36 screens, 0 violations |
| OR-L12-21 | Widths 320–1920, RTL | DONE | PASS: 16 captures (`/` and `/online` × 8 widths), 0 horizontal overflow |
| OR-L12-22 | Accessibility (WCAG 2.2 AA rule set) | DONE | PASS (automated): axe-wide 72 audits, 0 violations, including flips, quiz and FAQ states. Manual screen reader and real device: PENDING. No legal-compliance claim |
| OR-L12-23 | Performance: mobile LCP ≤2.5 s, CLS ≤0.1, performance ≥95 | Hero `sizes` corrected; logo WebP 2 KB; Inter not preloaded; hero settle animation desktop-only | PARTIAL: CLS 0 and desktop 100 PASS; mobile `/` performance 95–96 PASS, LCP 2.66–2.79 s locally (target not met); `/online` 98 / 2.28 s. Re-measure on Cloud Run: PENDING |
| OR-L12-24 | Instagram in-app browser | — | PENDING: real-device checklist in `instagram-ready-report.md` |
| OR-L12-25 | Authored copy flagged for review | Marked `AUTHORED` in the content files | CLIENT_APPROVAL_PENDING |
| OR-L12-26 | UI/UX quality non-regression (owner, 12.12): recover the strongest earlier quality without the old palette/content | Historical `2b177cf` rendered in isolation; A/B/C classification; landing + ONLINE rebuilt (type ramp, rhythm, varied compositions, motion system); rule added to V1 §29, AGENTS.md, CLAUDE.md | IMPLEMENTED; verified locally: E2E 61/1 skipped, landing 6/6, axe 0/72, 16 widths 0 overflow. Evidence: `docs/design/quality-recovery-2026-12-12/`. Expert rubric score is not user evidence |

## Coach account lifecycle (13.12.2026, V1 §30)

| ID | Requirement | Implementation | Verification |
|---|---|---|---|
| OR-ACC-01 | No visitor can create a coach account (trainee self-registration: see OR-REG-*) | Accounts only by operator SQL / invitation; `auth.issue_account_link` executable by no runtime role | PASS (local): E2E role isolation; pgTAP grants unchanged |
| OR-ACC-02 | Fresh single-use, expiring owner link; earlier and exposed links voided | `auth.issue_account_link` (≤72 h, voids open links); migration voids open owner links; `scripts/ops/owner-account.mjs`, `owner-account.yml` | PASS (local): E2E (valid, expired, reused, superseded, 72 h cap); ops script against a scratch DB. Production issuance: PENDING (main-only workflow) |
| OR-ACC-03 | Hebrew activation screen: set and confirm password, validation, then sign in and reach `/coach` | `reset/update` (activation vs reset), `PasswordField`, `NewPasswordPair` | PASS (local): `account-lifecycle.spec.ts` mobile + desktop |
| OR-ACC-04 | Account settings entry in coach navigation; no duplicate settings page | `/coach/account`; rail, mobile top bar, "עוד"; business settings link to it | PASS (local): E2E navigation |
| OR-ACC-05 | Password change: current re-verified, other sessions revoked, current rotated, old password rejected | `account.changePassword` | PASS (local): E2E (wrong current, second browser signed out, old rejected, new accepted) |
| OR-ACC-06 | Email change only after verification of the new mailbox | `auth.email_changes`, `auth.apply_email_change`, `/auth/email` | IMPLEMENTED. Delivery needs Resend; NOT TESTED end-to-end against a real mailbox |
| OR-ACC-07 | Forgotten password: neutral, expiring, single use | `/reset`, `/reset/update` | PASS (local): E2E. Production email delivery: BLOCKED until Resend is configured and verified |
| OR-ACC-08 | Owner authenticator: enrol, verify, replace with step-up; exposed shared seed retired | `auth.totp_factors`, `src/server/factor.mjs`, `stepUp` | PASS (local): E2E enrolment + step-up on mobile and desktop |
| OR-ACC-09 | Sessions: logout, sign out other devices, expiry; unauthorized users kept out of coach routes | `signOutAction`, `account.signOutOthers` | PASS (local): E2E expiry, logout, trainee to `/coach` refused |
| OR-ACC-10 | Approved landing content published by the release, versioned and idempotent | `or_private.release_landing`, `scripts/ops/release-landing.sh`, `deploy.yml` step + content smoke | PASS (local): changed→new version, same→no version, runtime roles refused. Production: PENDING deploy |

Verification of the account-lifecycle candidate (local isolated PG15 + production build, 13.12.2026):

| Check | Result |
|---|---|
| typecheck | PASS |
| build | PASS |
| vitest | 57/57 PASS |
| `test:review` | 11/11 PASS |
| `check:inventory` | PASS (79 tables, 127 public functions) |
| pgTAP | 700/700 PASS, 20 files, including `j0_account_lifecycle` |
| Playwright, mobile + desktop | 78 passed, 0 skipped. The 2 "private photos use real GCS" runs are BLOCKED locally because there is no bucket; they run in the Cloud Build FULL tier of `deploy.yml` |
| axe-wide | 78 audits, 0 violations, including `/coach/account`, password-error state and the expired-link page |
| width sweep | 32 captures |
| development-indicator scan | 90 combinations, PASS |
| PR CI on the pushed SHA | secret-scan, fast-and-build, postgres-and-integration all PASS |

Production results are recorded after the deploy run.


## Self-service registration and account experience (V1 §31, 13.12.2026)

The trainee rule "invitation only" is superseded, subject to the release gates (OR-REG-04). Evidence: local isolated PostgreSQL 15 + production build. "integration" means `tests/integration/self-registration.mjs`.

| ID | Requirement | Implementation | Verification |
|---|---|---|---|
| OR-REG-01 | One login for coach and trainees: email, password, show/hide, forgot, registration link, back to landing | `/login` (`login/page.tsx`, `form.tsx`) | PASS (local): integration, E2E |
| OR-REG-02 | Routing from server-side role; `next` limited to the user's own area; signed-in visitor on `/login` redirected | `routeSignedIn`, `safeNext`/`homePath` (`src/lib/auth/next.ts`), `homeFor` | PASS (local): vitest `auth-next.test.ts`; integration (`next=/coach` ignored for trainee, `//evil` rejected) |
| OR-REG-03 | Trainee self-registration with email verification: neutral answers, single-use 24 h link, resend voids earlier link, no account before verification, existing-account notice, honeypot, rate limits | `auth.begin_registration`, `resend_registration`, `complete_registration`; `/register`, `/register/check`, `/auth/verify` | PASS (local): pgTAP `j2_self_registration`; integration (incl. concurrent verification → one account) |
| OR-REG-04 | Server-side release gate, default closed: switch, email configured, approved privacy notice, one owner | `registrationGate()` (`src/server/registration.ts`), `auth.registration_status()` | PASS (local): integration (closed without notice, open after). Production: CLOSED (`PUBLIC_REGISTRATION` unset; email not configured) |
| OR-REG-05 | Registration grants no coach/owner privilege and no paid service | `complete_registration` (role trainee, origin `self_registration`, no membership); `require_service_entitlement` trigger; `requireService()` | PASS (local): pgTAP (PT403 on chat/metrics), integration (coach routes refused, owner export API refused, service pages gated) |
| OR-REG-06 | Designed state for non-entitled trainees; Or notified once when onboarding completes | `ServicePending` (`/app`), `notify_self_registration_ready`, coach queue `new_signup` | PASS (local): integration, pgTAP |
| OR-REG-07 | "החשבון שלי" for both roles: name, contact, email change with verification, password change, devices, sign out others, authenticator | `src/components/account/*`, `src/server/account-actions.ts`, `/app/account`, `/coach/account` | PASS (local): integration (trainee), E2E `account-lifecycle` (coach) |
| OR-REG-08 | Password change: current required, confirmation, other sessions revoked, old password rejected, security email | `account.changePassword`, `deliverSecurityNotice` | PASS (local): integration |
| OR-REG-09 | Optional trainee authenticator with replay protection; owner factor untouched | `auth.complete_factor_login`, `requires_login_factor`, `remove_trainee_factor`; `/login/code` | PASS (local): pgTAP, integration |
| OR-REG-10 | Temporary password (PR #29): 72 h expiry, forced replacement, expired one refused and ends sessions, re-issue only after expiry; 7-day grace for an existing one at deploy | `password_expires_at`, `set_initial_password`, `liveCredential` | PASS (local): pgTAP, integration, `first-password.mjs` |
| OR-REG-11 | Existing coach invitation flow preserved | `/join`, `coach_trainees.origin` default `invitation` | PASS (local): E2E `activation`/`journeys` |
| OR-REG-12 | Subscriptions/payments: specification only, no provider, no prices | V1 §31 | NOT APPLICABLE (spec only) |

Verification of the self-registration candidate (local isolated PG15 + production build of the PR head, 13.12.2026):

| Check | Result |
|---|---|
| typecheck, build | PASS |
| vitest | 16 files / 65 tests PASS |
| pgTAP | 22 files / 793 tests PASS (`j2_self_registration`: 79) |
| `check:inventory` | PASS (79 tables, 128 public functions) |
| integration | owner-exports + first-password 7/7 PASS; self-registration 3/3 PASS |
| Playwright mobile + desktop (`LEADS_ENABLED=on`) | 78 passed. The 2 "private photos use real GCS" runs are BLOCKED locally (no bucket), same as before |
| `scripts/verify/account-audit.mjs` | 13 screens/states × 8 widths: no horizontal overflow, RTL, axe WCAG 2.1 A/AA 0 violations at 390 and 1440; 2x screenshots in `docs/frontend/evidence/account-2026-12-13/` |
| Lighthouse | NOT TESTED for the new screens in this candidate |
