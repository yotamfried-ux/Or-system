# OR V1 — תוכנית תכנון ומימוש
> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox syntax for tracking.

**Goal:** למסור את כל V1 לפי האפיון, ללא דחיית מודולים.
**Architecture:** modular monolith, גבולות Frontend/Backend נפרדים, **Google Cloud SQL (PostgreSQL 15)** כמקור נתונים ו-**Google Cloud Run** לפריסה (החליף את Supabase ו-Vercel; ראו [INFRASTRUCTURE.md](../../INFRASTRUCTURE.md)).
**Tech Stack:** Google Cloud Run, Cloud SQL (PostgreSQL 15), Secret Manager, Cloud Build; Next.js, React, TypeScript, Vitest, pgTAP, Playwright ו-axe.
**Global constraints:** [V1](../specification/V1.md), [traceability](../specification/requirements-traceability.md), [anti-slop](../design/anti-slop-workflow.md). Backend ותשתיות פיתוח/בדיקה מותרים לאחר תכנון וביקורת אבטחה; שום פיתוח Frontend לפני אישור כל המסכים. אין שחרור חלקי או נתונים אמיתיים לפני אישור שחרור. כל נתיבי הקוד העתידיים מוצעים, לא קיימים. התוכנית היא מפת עבודה לפני תכנון מפורט, לא הוראה להתחיל מימוש.

## שערי תכנון ומסלולי פיתוח
- [ ] ב: לאמת פרטיות הריפו, לסקור מקורות ולתעד רישיון/גרסה, להריץ setup/status של Engineering OS על host מורשה; לא להכריז READY בלי ראיות.
- [ ] ג: להפיק docs/architecture/overview.md (מוצע), דיאגרמת זרימות נתונים ומודולים, גבולות trust, ADRs; לאשר scope, roles, provider decisions.
- [ ] ד: להפיק docs/architecture/frontend.md, backend.md, data-model.md, api-contracts.md, docs/design/screen-inventory.md, status-copy.md (מוצעים). לכל R/N: חוזה נתונים, הרשאות, side effects, מצבי כשל, בדיקות. סגור החלטות סעיף 11 החיוניות לבקאנד או השאר מדיניות לא מאושרת מבודדת ולא פעילה; אין לעכב יחידות עצמאיות.
- [ ] ד׳2: לאחר תכנון Backend, הקם תשתיות מבודדות, ממש ובדוק כל יחידה בלתי תלויה ב-UI; כתוב חוזי API, fixtures וראיות. אל תפתח Frontend.
- [ ] ה (במקביל לד׳2): Figma variants, tokens, רכיבים, כל זרימות וחריגים בכל מכשיר; בדיקת שימושיות, visual critique עם סקילים, physical-device evidence; אישור בעלים ולקוחה בכתב.
- [ ] ו: לפני כל מסלול, להמיר את המפה לתוכנית מפורטת של קבצים/חוזים/בדיקות/פקודות אמיתיות ולבצע TDD. Frontend ואינטגרציה מלאה רק לאחר אישור ה.

## סדר עבודה עתידי (כל השורות נדרשות לשחרור אחד)
| יחידה | בעלות/גבולות מוצעים | תוצר ומבחן ממוקד | מזהים |
|---|---|---|---|
| Foundation | src/app, src/lib/auth, supabase/migrations, tests/security | shell, auth ו-RLS; ניסיון גישה מוצלבת ו-role spoof נכשל | R01,N03,N04 |
| Onboarding & consent | src/features/onboarding, health, memberships | versioned consent, אישור רפואי, זכאות/ימים; בדיקת גבולות ותנאים | R02–R09,R30 |
| Programs & exercise media | src/features/programs, exercises | template snapshots, set groups, videos; שכפול אינו משנה היסטוריה, 4 סוגי סטים | R10–R13,R17 |
| Workout & sync | src/features/workouts, sync | set log, prior performance, timer, partial completion; duplicate/reconnect tests | R14–R17,N05 |
| Metrics & nutrition | src/features/progress, nutrition | metrics, private 3-angle photos, optional menu/protein; entitlement/storage negative tests | R18–R21 |
| Check-in & notifications | src/features/check-ins, notifications | scheduler, alerts, scores, videos, retry/dedupe; threshold 1–2, pain alerts | R22–R26,R29 |
| Calendar & communication | src/features/calendar, chat | move workout, mention access, coach agenda; no duplicates or unauthorized deep links | R27–R29 |
| Motivation & polish | src/features/adherence, design-system | approved weekly plan, rest, safe milestones, sound opt-in, adaptive UI; no overtraining reward | N01,N02 |
| Release & handover | tests/e2e, ops, docs/security | full matrix, secret scans, backup restore, accessibility, physical devices, transfer drill | N04–N08 |

לכל יחידה אחרי אישור: כתיבת בדיקה ממוקדת נכשלת → הרצת כשל צפוי → מימוש מינימלי לפי חוזה מאושר → מעבר הבדיקה → integration/regression → commit קטן עם ראיות. פקודות, גרסאות ונתיבים סופיים ייקבעו בשלב ד ולא יומצאו כעת. אין טענה שבוצעה בדיקת תוכנה. אין להפוך את סדר העבודה לשחרור חלקי.

## Legal workstream (L01–L24)
- [ ] לפני שינויי Backend רלוונטיים: [תחולה, data inventory והנחיות](../legal/master-spec.md), [מיפוי פערים](../legal/backend-handoff.md). לתקן חוזי נתונים ומנגנוני פרטיות, לבחון מדיניות רפואית/צרכנית, להריץ בדיקות. אין להפעיל מדיניות לא מאושרת.
- [ ] לפני אישור UI: מסכי §3, נגישות ותנאי שירות/פרטיות, בקשות מידע וביטול; בדיקה מול הלקוחה ומומחה מתאים.
- [ ] לפני שחרור: L24, evidence matrix, ספקים, נוהל אירוע, ביקורת נגישות בפועל ואישורים. אין פרסום או נתונים אמיתיים עד מעבר.

### Legal ownership and execution
- [ ] Collect [O01–O16](../legal/or-owner-actions.md) from Or and relevant professionals; team prepares materials; track each individually.
- [ ] Execute [E01–E14](../legal/engineering-completion.md), reuse Tori when suitable, test backend now and frontend only after UI approval; [draft package](../legal/draft-package.md) remains draft until approved. Close L24 before launch.

## Product Intelligence and Figma handoff
- [ ] Backend-first A01–A10 as applicable in isolated development: purpose gates, trusted events, local conversion metrics, aggregation/export skeleton, synthetic tests. No live collection, sharing, billing or outreach before approvals.
- [ ] O17/E15 legal and owner controls; separate project-owned data and EOS anonymous research. EOS receiver deployment separate.
- [ ] Complete design quality gates and [handoff manifest](../design/figma-handoff-manifest.json); [frontend workflow](../design/figma-to-frontend-handoff.md) only after design approval. Repeat 22 task-path checks, then human usability timing and actual device tests.

## Additional owner requirements (2026-12-01)
- [ ] B01–B10: implement dynamic versioned settings, booking restriction, package expiration/balance, independent reports and verified-payment ledger/contracts using Tori reuse where appropriate; no live payment or expenses/profit. [Specification](../specification/business-owner-controls-and-reports.md).
- [ ] Design: complete 133-screen component/state/adaptive handoff, actual semantic controls, old hotspot and 24 cross-width review, report filters/chart/error and editable settings; owner/client approval before frontend. [Learning](../design/ui-ux-learning.md).
- [ ] Mandatory direct EOS API integration A07/B10 with synthetic end-to-end tests; live export separate O17 and anonymity review. Central service not deployed.
- [ ] [SEC01–SEC10](../security/security-qualification-plan.md): incremental boundary tests on built code; independent authorized staging pen-test and remediation/retest on final candidate before release; no test on mockup.

- [ ] [B11–B15](../specification/customer-management-and-excel-export.md): owner CRM, private filtered XLSX customer and financial data, scoped audited download, reuse Tori code/tests, independent workbook parsing, authorization and export security. No live collection or frontend before approvals.

## Current milestone — 2026-12-01
V4 [design review candidate](../design/workspace-v4.md) is available for owner/client review. Approval, usability feedback and final requirements remain open. Backend in `feat/v1-backend` proceeds independently; [verification](../architecture/verification.md) is scoped to recorded branch evidence. No frontend or production gate waived.

## Landing page expansion (LP01–LP08)
- [ ] Backend-first: model publication snapshots, public projection of approved plans, owner-only drafts/version history and leads, upload isolation, validation/idempotency/rate limits, synthetic RLS/API/storage/rollback tests. Coordinate with B01–B15 and A01–A10 rather than duplicating business tables. Read V1 §23 before changes.
- [ ] Design: Brand public landing / Operate owner editor; mobile-first Instagram entry, preview and all error/success/unpublished states; obtain Or's approved real copy/photos/prices/contact details and owner sign-off.
- [ ] Frontend after full design approval; actual accessibility/browser/mobile/release and L24 checks. No public deployment or live leads before approval.
