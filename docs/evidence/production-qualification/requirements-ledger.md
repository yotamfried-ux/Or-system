# Independent requirements ledger

[Machine-readable records](requirements-ledger.json) • [Current gates](gate-matrix.md) • [Executed subsets](independent-results.md)

The 227 inherited records retain candidate code and test references for investigation. Prior self-attestations are excluded. 793 additional clauses are indexed from the takeover assignment. This is a working inventory. Unmapped fields and unexecuted scenarios stay open. A successful subset cannot qualify a composite requirement.

| ID | Behavior | Status |
|---|---|---|
| R01 | RTL, מאמנת ומתאמן בכל מכשיר | NOT_TESTED |
| R02 | שם, גיל/לידה, אימייל, טלפון, פנייה, עיר, סוג מסלול | NOT_TESTED |
| R03 | טריגר, שגרה, ניסיון קודם | NOT_TESTED |
| R04 | רמת אימון מרובה, 1/2/3/4/5+, 30/45/60/75, מקום וציוד | NOT_TESTED |
| R05 | מטרות והעדפות תרגילים | NOT_TESTED |
| R06 | שאלון רפואי, חתימה מלאה, תאריך, שנתיים, כן→אישור רפואי עד 3 חודשים | PARTIAL_IMPLEMENTATION |
| R07 | Basic/Premium, 3/6 חודשים, חידוש חודשי, 10 ימי עסקים, הקפאה Premium (דוגמת 14/3), זמני מענה | PARTIAL_IMPLEMENTATION |
| R08 | אישי פיזי: 3/6 חודשים, שינוי 24h, ביטול 14 ימי עסקים, הקפאה חריגה עד שבוע, זמינות | NOT_TESTED |
| R09 | תקנון מותאם והבהרת אחריות רפואית/תזונתית | NOT_TESTED |
| R10 | סיווג אימון, תבניות מוכנות ושמירת כל תוכנית כתבנית לשכפול | NOT_TESTED |
| R11 | סטים, חזרות, מנוחה חובה; RPE/RIR והערות רשות | NOT_TESTED |
| R12 | רגיל, סופר, דרופ, ג'ייאנט, קיבוץ ברור | NOT_TESTED |
| R13 | סרטון לכל תרגיל, פרסונה אחידה כשאפשר, פיילוט AI ובקרת תנועה | NOT_TESTED |
| R14 | רשימה אנכית לכל האימון | PARTIAL_IMPLEMENTATION |
| R15 | משקל וחזרות לכל סט, אימון קודם, בוצע מהיר | PARTIAL_IMPLEMENTATION |
| R16 | טיימר מנוחה ידני קבוע, הפעלה/איפוס | PARTIAL_IMPLEMENTATION |
| R17 | חלופה דומה ובונוס שהוגדר מראש | PARTIAL_IMPLEMENTATION |
| R18 | משקל, היקפים, צעדים, אחוז שומן רשות | NOT_TESTED |
| R19 | סט תמונות חודשי פרונט/צד/גב והשוואה | EXPLICITLY_DEFERRED |
| R20 | גנרטור תפריט אופציונלי לפי מדדים, disclaimer | NOT_TESTED |
| R21 | יעד חלבון למתאמנים נבחרים, חובה Premium, רשות/מוסתר Basic | NOT_TESTED |
| R22 | תדירות שבועית/דו-שבועית/חודשית ויום לפי מסלול או אדם | PARTIAL_IMPLEMENTATION |
| R23 | משקל מול קודם, צעדים, אימונים מתוך מתוכנן, חלבון | NOT_TESTED |
| R24 | אנרגיה/שינה, עומס/התאוששות, רעב/שובע/הרגלי תזונה 1–5, 1–2 alert | NOT_TESTED |
| R25 | כאב/אי נוחות/פציעה, התראה מיידית, סרטון טכניקה | NOT_TESTED |
| R26 | שתי שאלות פתוחות | NOT_TESTED |
| R27 | לוח שנה, ביצוע והזזת אימונים | NOT_TESTED |
| R28 | צ'אט עם אזכור תרגיל/אימון | NOT_TESTED |
| R29 | דשבורד שבועי, סיום אימון, מילוי/איחור, חוסר פעילות, סוף/חידוש | PARTIAL_IMPLEMENTATION |
| R30 | מסגרות, התחלה/סיום, יתרה והקפאות | NOT_TESTED |
| N01 | UX מוכוון משימה, פרימיום, סטטוס אנושי, ללא צהוב רפואי | NOT_TESTED |
| N02 | התמדה, מסלול, milestones, מנוחה, משוב, סאונד | NOT_TESTED |
| N03 | Reuse First + סקילים | NOT_TESTED |
| N04 | Google Cloud (Cloud Run + Cloud SQL PostgreSQL 15; היסטורית Supabase/Vercel), הפרדה לוגית, RLS | NOT_TESTED |
| N05 | ניתוק, כפילויות, גירסאות, שחזור | PARTIAL_IMPLEMENTATION |
| N06 | ENV פרטי עם ערכים, inventory והעברה | NOT_TESTED |
| N07 | פרטיות, נגישות, מדידה, מסירה | NOT_TESTED |
| N08 | עיצוב מלא ואישור לפני Frontend | NOT_TESTED |
| LP-P1-01 | LP01, LP07 | NOT_TESTED |
| LP-P1-02 | LP01, LP07 | NOT_TESTED |
| LP-P1-03 | LP01–LP05, LP08, B05 | NOT_TESTED |
| LP-P1-04 | LP01, LP06, LP07 | NOT_TESTED |
| LP-P1-05 | LP01, LP06, LP07 | NOT_TESTED |
| OR-P1-01 | §8, §24, LP01/07 | APPROVAL_REQUIRED |
| OR-P1-02 | LP01–08, SUX01–07 | APPROVAL_REQUIRED |
| OR-P1-03 | V1, SUX01–07, §26 | APPROVAL_REQUIRED |
| OR-P1-04 | LP03/06/07/08 | APPROVAL_REQUIRED |
| OR-P1-05 | B05, LP02–05 | APPROVAL_REQUIRED |
| OR-P1-06 | V1 §2, L01–24 | APPROVAL_REQUIRED |
| OR-P1-07 | V1 §2, §24 | APPROVAL_REQUIRED |
| OR-P1-08 | V1 §4, LP07, B05 | APPROVAL_REQUIRED |
| OR-P1-09 | V1 program builder | APPROVAL_REQUIRED |
| OR-P1-10 | B01–10, L01–24 | APPROVAL_REQUIRED |
| OR-L12-01 | DONE: `originals/` with `SHA256SUMS.txt` | APPROVAL_REQUIRED |
| OR-L12-02 | DONE: `src/app/(public)/page.tsx` | APPROVAL_REQUIRED |
| OR-L12-03 | DONE | APPROVAL_REQUIRED |
| OR-L12-04 | DONE | APPROVAL_REQUIRED |
| OR-L12-05 | DONE | APPROVAL_REQUIRED |
| OR-L12-06 | DONE (biography comes from the CMS JSON) | APPROVAL_REQUIRED |
| OR-L12-07 | DONE (`service-cards.tsx`); no schema or entitlement change | APPROVAL_REQUIRED |
| OR-L12-08 | DONE | APPROVAL_REQUIRED |
| OR-L12-09 | DONE | APPROVAL_REQUIRED |
| OR-L12-10 | DONE (typographic tile) | APPROVAL_REQUIRED |
| OR-L12-11 | DONE | APPROVAL_REQUIRED |
| OR-L12-12 | Section not rendered (`testimonials = []`) | APPROVAL_REQUIRED |
| OR-L12-13 | DONE (`quiz.tsx`) | APPROVAL_REQUIRED |
| OR-L12-14 | DONE | APPROVAL_REQUIRED |
| OR-L12-15 | DONE (plural copy is AUTHORED) | APPROVAL_REQUIRED |
| OR-L12-16 | DONE | APPROVAL_REQUIRED |
| OR-L12-17 | DONE (`src/content/business.ts`) | APPROVAL_REQUIRED |
| OR-L12-18 | DONE | APPROVAL_REQUIRED |
| OR-L12-19 | DONE | APPROVAL_REQUIRED |
| OR-L12-20 | DONE | APPROVAL_REQUIRED |
| OR-L12-21 | DONE | APPROVAL_REQUIRED |
| OR-L12-22 | DONE | APPROVAL_REQUIRED |
| OR-L12-23 | Hero `sizes` corrected; logo WebP 2 KB; Inter not preloaded; hero settle animation desktop-only | APPROVAL_REQUIRED |
| OR-L12-24 | — | APPROVAL_REQUIRED |
| OR-L12-25 | Marked `AUTHORED` in the content files | APPROVAL_REQUIRED |
| OR-L12-26 | Historical `2b177cf` rendered in isolation; A/B/C classification; landing + ONLINE rebuilt (type ramp, rhythm, varied compositions, motion system); rule added to V1 §29, AGENTS.md, CLAUDE.md | APPROVAL_REQUIRED |
| OR-ACC-01 | Accounts only by operator SQL / invitation; `auth.issue_account_link` executable by no runtime role | APPROVAL_REQUIRED |
| OR-ACC-02 | `auth.issue_account_link` (≤72 h, voids open links); migration voids open owner links; `scripts/ops/owner-account.mjs`, `owner-account.yml` | APPROVAL_REQUIRED |
| OR-ACC-03 | `reset/update` (activation vs reset), `PasswordField`, `NewPasswordPair` | APPROVAL_REQUIRED |
| OR-ACC-04 | `/coach/account`; rail, mobile top bar, "עוד"; business settings link to it | APPROVAL_REQUIRED |
| OR-ACC-05 | `account.changePassword` | APPROVAL_REQUIRED |
| OR-ACC-06 | `auth.email_changes`, `auth.apply_email_change`, `/auth/email` | APPROVAL_REQUIRED |
| OR-ACC-07 | `/reset`, `/reset/update` | APPROVAL_REQUIRED |
| OR-ACC-08 | `auth.totp_factors`, `src/server/factor.mjs`, `stepUp` | APPROVAL_REQUIRED |
| OR-ACC-09 | `signOutAction`, `account.signOutOthers` | APPROVAL_REQUIRED |
| OR-ACC-10 | `or_private.release_landing`, `scripts/ops/release-landing.sh`, `deploy.yml` step + content smoke | APPROVAL_REQUIRED |
| OR-REG-01 | `/login` (`login/page.tsx`, `form.tsx`) | APPROVAL_REQUIRED |
| OR-REG-02 | `routeSignedIn`, `safeNext`/`homePath` (`src/lib/auth/next.ts`), `homeFor` | APPROVAL_REQUIRED |
| OR-REG-03 | `auth.begin_registration`, `resend_registration`, `complete_registration`; `/register`, `/register/check`, `/auth/verify` | APPROVAL_REQUIRED |
| OR-REG-04 | `registrationGate()` (`src/server/registration.ts`), `auth.registration_status()` | APPROVAL_REQUIRED |
| OR-REG-05 | `complete_registration` (role trainee, origin `self_registration`, no membership); `require_service_entitlement` trigger; `requireService()` | APPROVAL_REQUIRED |
| OR-REG-06 | `ServicePending` (`/app`), `notify_self_registration_ready`, coach queue `new_signup` | APPROVAL_REQUIRED |
| OR-REG-07 | `src/components/account/*`, `src/server/account-actions.ts`, `/app/account`, `/coach/account` | APPROVAL_REQUIRED |
| OR-REG-08 | `account.changePassword`, `deliverSecurityNotice` | APPROVAL_REQUIRED |
| OR-REG-09 | `auth.complete_factor_login`, `requires_login_factor`, `remove_trainee_factor`; `/login/code` | APPROVAL_REQUIRED |
| OR-REG-10 | `password_expires_at`, `set_initial_password`, `liveCredential` | APPROVAL_REQUIRED |
| OR-REG-11 | `/join`, `coach_trainees.origin` default `invitation` | APPROVAL_REQUIRED |
| OR-REG-12 | V1 §31 | APPROVAL_REQUIRED |
| B01 | Owner settings entry in main navigation, settings hub per category, responsive both roles where relevant. Owner/business profile/contact/locale/timezone, roles, access, notifications/quiet hours, legal docs, privacy and Product Intelligence controls. Coach action scope distinct from owner settings; no trainee access. | PARTIAL_IMPLEMENTATION |
| B02 | Dynamic training booking policies: lead time, allowed cancellation/reschedule window by plan and personal/group/online mode where applicable, availability/horizon, approval/no-show policy, capacity, intervals, exception dates and notification timing; validated numeric units/timezone and legal constraints. Separate workout cancellation from membership cancellation. Existing original 24h etc are source examples pending O03 approval. | PARTIAL_IMPLEMENTATION |
| B03 | Policy editor with draft/review/publish versions, effective dates, preview affected sessions and memberships, clear change reason and audit, rollback by new version not history mutation. Policy snapshots attached to relevant contract/reservation and retained. | PARTIAL_IMPLEMENTATION |
| B04 | Owner may restrict and restore a specific customer's NEW bookings, with scope (business/relationship + action), reason, start/end or until lifted, actor/audit, visible list/search and clear notice. Support manual restriction and approved no-show rules; no automatic sanction based on health/weight or unapproved policy. Not a global auth ban, no deletion, no denial of existing rights/medical access/support/cancellation/refund; existing bookings individually reviewed. | PARTIAL_IMPLEMENTATION |
| B05 | Catalog/manage Basic/Premium/personal/group, price in integer minor units+currency, effective dates, contract length, session count, renewal, freeze, response cadence, entitlements and availability. Preserve signed price/term snapshot; approved publication only, no changing history. | PARTIAL_IMPLEMENTATION |
| B06 | Membership dashboard: active/expiring/expired/frozen/cancelled, start/end, next renewal, remaining days/sessions, upcoming sessions, 7/30-day expiry filters (configurable approved thresholds), low-balance alerts, link to profile and action. Source of truth existing membership result, not browser date arithmetic; distinguish period vs session packages, time-zone and freeze effects. | NOT_TESTED |
| B07 | Independent business reports route (not settings), owner/admin scoped. Date range presets/custom bounded range, period comparison, source/data freshness/unknown labels, filters by plan/training type and safe relevant group. Metrics: active/new/returning customers, package sold/active/expiring, renewal/churn, scheduled/completed/partial/cancelled/no-show sessions, utilization if capacity known, check-ins/adherence local only. Tables and readable graphs with numeric equivalent, empty/loading/error/permission states, drill-down to authorized list. | NOT_TESTED |
| B08 | Financial reports: separate **received payments** (verified settled/authorized manual receipt), gross received minus confirmed refunds = net received before costs, contracted value, outstanding amount and expected future revenue clearly labeled. Report by date and plan, currency, refunds, customer balances, realized vs anticipated; no expenses or net profit. Never infer cash from completed training or active membership. If cash/receipt data missing, show unknown/not recorded, not zero. | PARTIAL_IMPLEMENTATION |
| B09 | Prepare manual external payment capture and provider-neutral ledger/contracts; proposed payment_record/payment_allocation/refund and invoice/document reference schema after architecture review; immutable receipt reference, amount/currency, source, received/confirmed time, authorized confirmer, idempotency, audit corrections/reversals not overwrite. No card data; receipt record is not tax invoice. Future provider adapter for checkout, verified signed webhook, dedupe/reorder, refund/reconciliation, document provider/number/receipt references, OFF until selected and approved O14. No automatic charge/invoice now. | PARTIAL_IMPLEMENTATION |
| B10 | Separate operational owner dashboard from EOS research. Implement direct server-to-server API adapter per A07 and approved export registry. Owner sees exact intended aggregate data, consent coverage, last delivery/failure, stop/revoke; no personal identifiers, per-person histories, raw messages, billing amounts or sensitive semantics leave OR. | PARTIAL_IMPLEMENTATION |
| B11 | Dedicated owner customer management (not duplicate identities): active, invited, frozen, ended, restricted and expiry status; searchable by authorized name/contact, filter by plan/status/expiry, sort by name/last activity/remaining sessions/expiry, bounded pagination with stable order, clear counts and reset, empty/no-result/loading/error/forbidden states. Full-row interaction or clear accessible link for every real row; no misleading sample links. Desktop, tablet, mobile. | PARTIAL_IMPLEMENTATION |
| B12 | Customer business detail: authorized contact/edit, linked coaching profile (not exported health data), contract dates, remaining sessions, verified received/outstanding/refund amounts when available, relevant activity history and restriction/release action. Reuse B04,B06,B08,B09; missing data shown as unknown. Rights requests and legal restrictions remain existing workflow. | PARTIAL_IMPLEMENTATION |
| B13 | Owner-only private customer XLSX export from customer management, with explicit filtered scope and column preview, default columns: name, plan, status, start/end dates, remaining sessions; contact columns excluded by default, separate authorized purpose-specific selection if approved. Export all matching permitted rows (not only current page), explicit bounded size/overflow behavior, stable snapshot, count and timestamp. Single-customer export only when scope explicitly selected and shown; current design profile link opens general scope. No health, measurements, photos, chat, private notes, auth IDs, tokens, card data. | PARTIAL_IMPLEMENTATION |
| B14 | Financial XLSX from separate financial report: Summary, Payments, Refunds, Outstanding sheets; exact same authoritative verified ledger, date/plan filters, timezone, currency/minor units and snapshot as screen. Numeric financial cells; received vs refunded vs net received before costs vs expected vs outstanding distinguished. No expenses/net profit, no inference from membership or attendance, no unverified payments; unknown data labeled. Only necessary business references; no customer contacts by default, no card data or health. | PARTIAL_IMPLEMENTATION |
| B15 | Private generation/ready/download/error/retry state flow, with explicit scope and confirmation before export; no misleading success or download receipt. Backend verifies owner and reauth for sensitive/bulk access as appropriate, server-side generation, no public buckets or browser third-party transmission; authenticated short-lived one-use or equivalent guarded download, recheck permission, no-store, safe Content-Disposition filename/MIME, TTL and deletion of temporary files, audit actor/time/scope/count/outcome without content. Limit size/rate/concurrency; async job if bounded synchronous export is not suitable; cancel/expired/failed states and no partial success. No export to EOS; OR-controlled owner download only. | PARTIAL_IMPLEMENTATION |
| A01 | adopt EOS event registry v1 (45 candidates; map OR-specific allowlisted codes, local purpose, scope, retention), typed schema with strict unknown-field rejection; update data map and DPI/role review | NOT_TESTED |
| A02 | implement three independent choices: local optional measurement, external aggregate research, promotional contact; extend versioned content/consents (existing membership migration), owner allowlist/kill switch/audit and notices. Default off. | PARTIAL_IMPLEMENTATION |
| A03 | local private event ingestion and server transactional event outbox; client events only for UX; server verified account/login/registration/action; no arbitrary roles or payment claims. Supabase private schema/RLS; versioned endpoint/RPC, replay/idempotency, no PHI or tokens, separate operational logs | PARTIAL_IMPLEMENTATION |
| A04 | define source-of-truth joins and metrics: new account, first confirmed payment distinct account, conversion windows, provider/webhook or authorized external-payment receipt; membership activation != paid. Reconcile transactional ledger daily. If unavailable show not measured; no payment launch in this task | PARTIAL_IMPLEMENTATION |
| A05 | local UX/performance instrumentation and dashboard: agreed task codes and outcomes, separate clicks vs input/scroll, durations exclude background/rest or label elapsed, versions, funnel/cohort, error/latency, operational metrics | NOT_TESTED |
| A06 | local aggregate job fixed windows, preapproved metric/segment registry; distinct eligible cohort, minimum k proposed 20 for numerator/complement and per-cell count, complementary suppression, no overlapping releases/differencing. No export if low sample or anonymity not established | PARTIAL_IMPLEMENTATION |
| A07 | EOS outbound export integration only after A01–06 and O17 approval: signed HTTPS, installation scoped secret in Or vault, idempotent/replay protection, destination allowlist, audit receipt, revocation clears queue, independent central receiver contract. No inbound access | PARTIAL_IMPLEMENTATION |
| A08 | separate marketing CRM and attribution on local authorized purpose: opt-in channel, sender identity, offer/campaign, unsubscribe/suppression, no contact export. Owner's other products adopt EOS framework independently | NOT_TESTED |
| A09 | owner report and handover: exact local fields, candidate outgoing reports preview, suppression, consent coverage, destination, journal, revocation, contract and credential rotation, no ongoing dev admin access | PARTIAL_IMPLEMENTATION |
| A10 | human UX study + experiment protocol: instrument task success, first click, error, actual time and actions, optional SEQ/SUS; frozen scenarios and version, synthetic test data, privacy review, sample size and uncertainty | NOT_TESTED |
| L01 | זהות עסק, צרכנות ומס | NOT_TESTED |
| L02 | פרטיות סעיף 11 | NOT_TESTED |
| L03 | תיקון 13 וסיווג | NOT_TESTED |
| L04 | מידע בריאותי ורגיש | NOT_TESTED |
| L05 | גרסאות והסכמות | NOT_TESTED |
| L06 | זכויות | NOT_TESTED |
| L07 | שימור ומחיקה | NOT_TESTED |
| L08 | ספקים והעברות | NOT_TESTED |
| L09 | תקנות אבטחת מידע | NOT_TESTED |
| L10 | אירועי אבטחה | NOT_TESTED |
| L11 | נגישות ישראל | NOT_TESTED |
| L12 | הצהרת נגישות ושירות | NOT_TESTED |
| L13 | הגנת הצרכן | NOT_TESTED |
| L14 | תקנון, חתימה והתקשרות | NOT_TESTED |
| L15 | כשירות רפואית וספורט | NOT_TESTED |
| L16 | קטינים | NOT_TESTED |
| L17 | תזונה ובריאות מקצועית | NOT_TESTED |
| L18 | Cookies ופרטיות מכשיר | NOT_TESTED |
| L19 | שיווק | NOT_TESTED |
| L20 | זכויות יוצרים ו-AI | NOT_TESTED |
| L21 | תשלומים ומס | EXPLICITLY_DEFERRED |
| L22 | מסירה ושירות | NOT_TESTED |
| L23 | שיווק אמין ובטיחות שימוש | NOT_TESTED |
| L24 | חובת שחרור | NOT_TESTED |
| E01 / עכשיו | data inventory לפי כל table, RPC, storage bucket, log, backup, offline cache, support, notification; purpose/fields/subject/roles/recipient/region/retention/legal hold; risk assessment and security classification draft | NOT_TESTED |
| E02 / עכשיו | data-driven draft content registry: privacy notice, terms per tier, storage info, accessibility, contact, notices at collection, version/hash/effective/approval; extend existing content_versions/consents without replacing approved history | NOT_TESTED |
| E03 / עכשיו | separate server-derived identity and server timestamp acceptance evidence; purpose-specific opt-in/withdrawal and reacceptance on material version changes, no unrelated service lockout | NOT_TESTED |
| E04 / עכשיו | DSAR request workflow: authenticated intake and alternative contact; verify identity proportional to sensitivity; scoped export/correction, reasoned deletion request & legal hold; secure delivery and expiration; audit without raw records | NOT_TESTED |
| E05 / עכשיו | retention engine with per-dataset policy version, due date, dry run, hold, job idempotency, DB/file deletion state + reconciliation, backups and tombstones; default no automatic destruction without approved rule | NOT_TESTED |
| E06 / עכשיו | audit sensitive read/download and state changes under least privilege, review permissions and MFA admin/coach access, private media signed short-lived links and relationship revocation, redacted telemetry, incident runbook/drill | NOT_TESTED |
| E07 / עכשיו | configurable membership law/policy model by transaction type with rules effective dates, disclosure snapshot, cancellation request receipt, eligibility, stop future charge, refund record if needed; no live payments | NOT_TESTED |
| E08 / עכשיו | medical policy migration after review: separate certificate issue, submission, admission/acceptance, renewal due, doctor limit, policy version; status separate from clinical judgment; keep current questionable 3-month validity rule inactive | PARTIAL_IMPLEMENTATION |
| E09 / עכשיו | underage eligibility gate and guardian relationship/consent record with no active minor onboarding without approved policy; nutrition templates and AI demonstration gated by review and explicit enablement | NOT_TESTED |
| E10 / עכשיו + frontend | privacy-by-default capability registry, optional category deny by default, separate marketing opt-in/withdrawal/suppression, service notifications purpose and safe payload, no tracking by default | NOT_TESTED |
| E11 / frontend after approval | legal pages accessible pre/post login, legal footer/links, TOC, version, Hebrew RTL, contact, cancellation/rights forms, opt-in preferences, accessible consent/health/terms, readable copies | NOT_TESTED |
| E12 / now + release | vendor register, DPA checklist, role contracts, IP/license register, actual region/backup/log checks, owner handover, incident SOP | NOT_TESTED |
| E13 / now + conditional | payment boundaries and sandbox only when approved; no card storage, signed webhooks, idempotent renew/cancel/refund and tax document adapter; maintain membership independent of charging | NOT_TESTED |
| E14 / release | content/copy honesty, rest and partial workout, non-coercive prompts, accessible alternatives, launch checklist with owner/counsel evidence | NOT_TESTED |
| O01 | שם משפטי מדויק, מעמד עסק, מספר עוסק/חברה ככל שקיים, מען עסק, שם מותג, דוא״ל וערוץ שירות | APPROVAL_REQUIRED |
| O02 | איפה מתקיימים אימונים, מי מפעיל את המקום, אונליין/סטודיו/בית/קבוצה, קהל ומדינות, האם פונה לקטינים, מספר עובדים/מורשי גישה והיקף לקוחות צפוי | APPROVAL_REQUIRED |
| O03 | מחירים, תקופות, מה כל מסלול כולל, זמני מענה, תשלום, חידוש, הקפאה, שינוי אימון וביטול, חגים, חריגים והחזרים | APPROVAL_REQUIRED |
| O04 | תעודות הכשרה/הסמכה רלוונטיות, מסגרת השירות, מי מוסמך לבדוק מסמך רפואי, כיצד מטפלים בדיווח כאב או מגבלה ומתי מפנים לרופא | APPROVAL_REQUIRED |
| O05 | האם השירות מיועד לקטינים; גיל מינימום, תנאי הדרכה, מי מוסר הסכמת הורה וכיצד מאמתים אותה | APPROVAL_REQUIRED |
| O06 | האם תפעיל גנרטור תפריט/חלבון, מהו היקף הליווי התזונתי ומה הכשרתה | APPROVAL_REQUIRED |
| O07 | אישור מטרות האיסוף, שדות חובה/רשות, מי רשאי לראות בריאות/תמונות/צ׳אט ומתי, מי מטפל בזכויות | APPROVAL_REQUIRED |
| O08 | אישור כללי שמירה ומחיקה לכל סוג נתון, מסמכים נדרשים לאחר סיום, legal hold וערוץ פניות | APPROVAL_REQUIRED |
| O09 | מי בעל השליטה והמחזיקים בפועל, פרטי מורשי גישה, נתוני היקף/רגישות ומינוי בעלי תפקידים | APPROVAL_REQUIRED |
| O10 | בעלות על חשבונות, אישור ספקים והסכמי עיבוד/העברה; אם המפתח נשאר נותן שירות — הרשאה וחוזה לפי תפקיד | APPROVAL_REQUIRED |
| O11 | מחזור/מעמד עסק לצורך בדיקת תחולת נגישות, פרטי מקום פיזי, הסדרי נגישות אמיתיים, איש קשר עובד; אישור נוסח הצהרה | APPROVAL_REQUIRED |
| O12 | החלטה אם יהיה שיווק, באילו ערוצים, מי השולח, האם יופעלו אנליטיקה/SDK או פרסום תמונות/עדויות | APPROVAL_REQUIRED |
| O13 | זכות שימוש בלוגו, תמונות, תרגילים, קול/דמות, סרטונים ורישיונות; אישור מקצועי לכל הדגמה, בפרט AI | APPROVAL_REQUIRED |
| O14 | החלטה אם תהיה סליקה באפליקציה, מי גובה כסף, ספק, חשבון מס, החזרים; בדיקת ביטוח מתאים לעסק | EXPLICITLY_DEFERRED |
| O15 | איש קשר תפעולי/פרטיות, גיבוי במקרה היעדרות, טיפול בתלונות, אירועים ותחזוקה, אימות בעלות במסירה | APPROVAL_REQUIRED |
| O16 | אישור סופי למסמכים והמדיניות על בסיס בדיקת תחולה; קבלת תוצרי המומחים לפי צורך | APPROVAL_REQUIRED |
| SEC01 | Threat model/data-flow/trust boundaries, asset inventory, abuse cases, security classification and role matrix (anon, trainee A/B, coach A/B, owner, revoked/expired, service), dependencies including EOS receiver/exports and future provider | NOT_TESTED |
| SEC02 | Static checks: CodeQL or qualified language-appropriate SAST, OSV dependency/SCA, Trivy IaC/container/config, Gitleaks worktree/history, OpenSSF Scorecard where applicable, lockfiles/build/provenance and secret/env boundaries | NOT_TESTED |
| SEC03 | Authentication/session and permission: MFA privileged roles, verified email/invites/replay/expiry, reset, revocation, rate limit, token/cookie handling, server-derived roles, CSRF/session fixation checks where relevant | NOT_TESTED |
| SEC04 | RLS/authorization and object isolation for every table/view/RPC/storage object: profile, relationship, program, health, photos, chat, measurements, memberships, reports, billing, settings, group, alerts. IDOR/BOLA/BFLA, grants/security-definer search path, signed URL revocation/expiry, direct PostgREST not just UI | NOT_TESTED |
| SEC05 | Input/output and web/API attacks: validation, XSS, injection, unsafe file/path/type/size, upload/content handling, SSRF/URL allowlist if applicable, CORS/CSP/security headers, open redirects, mass assignment, rate/resource limits, errors/log redaction | NOT_TESTED |
| SEC06 | Business-logic abuse: policy version rollback/tampering, booking/cancel/freeze/balance, duplicate or conflicting group/individual sessions, restriction bypass, forged receipt/payment/refund/webhook, replay/race/idempotency, terms/medical gate, offline sync and state transitions | NOT_TESTED |
| SEC07 | Privacy/export/telemetry boundaries: unknown/nested properties, sensitive semantics, raw PII, unauthorized analytics before consent, withdrawal, small-n/differencing, signed aggregate API tenant isolation, secret rotation, receiver outage/replay/revocation, cross-project contact linkage | NOT_TESTED |
| SEC08 | Infrastructure and operational security: Vercel/Supabase account/project separation, grants/ENV, least privilege, webhook/cron auth, backup/recovery, incident log and monitoring, rate limits, restore/redeletion, storage/cache/offline clear, handover and credential revocation | NOT_TESTED |
| SEC09 | Independent adversarial test campaign after complete staging app and before release: exercise black-box user journeys and authenticated gray-box API/control checks; scope above, include dependency and configuration review, attempt unauthorized actions only on approved synthetic target | NOT_TESTED |
| SEC10 | Release decision: evidence ledger on exact deployed candidate, severity, coverage and residual risks; all applicable critical controls tested, no open critical/high confirmed vulnerabilities; lower findings explicitly reviewed with owner and deadline; legal L24 and security gates not waived by design approval | NOT_TESTED |
| Q01 | Q01 Source completeness:  | NOT_TESTED |
| Q02 | Q02 Build/schema:  | NOT_TESTED |
| Q03 | Q03 Account lifecycle:  | NOT_TESTED |
| Q04 | Q04 Mail:  | NOT_TESTED |
| Q05 | Q05 Data isolation:  | NOT_TESTED |
| Q06 | Q06 Coach workflows:  | NOT_TESTED |
| Q07 | Q07 Trainee workflows:  | NOT_TESTED |
| Q08 | Q08 Integrity/concurrency:  | NOT_TESTED |
| Q09 | Q09 Private media:  | NOT_TESTED |
| Q10 | Q10 Scheduled work:  | NOT_TESTED |
| Q11 | Q11 Security:  | NOT_TESTED |
| Q12 | Q12 Performance/capacity:  | NOT_TESTED |
| Q13 | Q13 UX regression:  | NOT_TESTED |
| Q14 | Q14 Accessibility:  | NOT_TESTED |
| Q15 | Q15 DR:  | NOT_TESTED |
| Q16 | Q16 Observability:  | NOT_TESTED |
| Q17 | Q17 Release:  | NOT_TESTED |
| Q18 | Q18 Privacy engineering:  | NOT_TESTED |
| Q19 | Q19 Infrastructure governance:  | NOT_TESTED |
| Q20 | Q20 Operational acceptance:  | NOT_TESTED |
| Q21 | Q21 Legal drafts and decisions:  | APPROVAL_REQUIRED |
| Q22 | Q22 Integrated acceptance:  | NOT_TESTED |
| Q23 | Q23 Future client ownership and transferability:  | NOT_TESTED |
| O17 | Product intelligence / EOS aggregate telemetry consent, kill switch, opt-out, and no raw PHI/PII or cross-brand marketing | APPROVAL_REQUIRED |
| P01 | Public landing: 10 sections in Dec12 order, authentic approved images, hero/biography/3 myths, suitability 6+3, three public cards ONLINE/PRIVATE/SHARED with distinct correct interactions, ONLINE page BASIC/PREMIUM, 4 internal tiers; exact FAQ nine Q&A, Q4 three choices + contextual WhatsApp (canonical number, no sensitive payload), plural final CTA. Real approved testimonials only; absence requires content decision, never invent. Preserve prior non-conflicting interactions, responsive/RTL, no temporary/dev/demo labels or public source originals. Versioned owner CMS editing/publication/rollback and approved assets/metadata/OG; no invented pricing/location/frequency. Verify old feedback against new scope; do not restore obsolete carousel/palette contrary to latest design. | NOT_TESTED |
| P02 | Account: one login/registration link and reset; trainee-only registration with email ownership proof and abuse control; existing invitation path; server role and entitlements, never email comparison for owner authorization. Preserve Or first login forced password replacement before any sensitive access, temporary expiry and invalidation, no duplicate owner. Both roles profile/contact/email change, password update, recovery, session revocation/logout and appropriate MFA; owner step-up and independent enrollment/recovery. Existing credentials and sessions preserved except necessary security revocations. Real mail end-to-end per gate Q04. Keep public registration gated until approved data collection/verification. Registered inactive trainees see personal account and honest next steps, not free access to paid services. | NOT_TESTED |
| P03 | Onboarding: exact A–F questionnaire, all fields/options (name, age/DOB, contact, preferred address, location, plan, motivation/routine/prior experience, exercise level multiple selection as applicable, 1/2/3/4/5+, 30/45/60/75 min, location/equipment, goals/preferences/body priorities, limitations, success criteria), health declaration/conditional certificate/signature/date, versioned terms and consent, optional vs required and resume. Review certificate issue/submit/accept/renew policy separately; legal/professional approval required, no autonomous clearance. No real minor intake until approved. Plan-specific welcome once, dismiss/reopen; four-step walkthrough skip/reopen; correct links and no duplicated payment/equipment/date content. Coach invitation and self-service paths both tested. | PARTIAL_IMPLEMENTATION |
| P04 | Coach Today/clients: clickable KPIs to correct filtered targets, attention queue, complete/partial/planned week matrix, low scores/pain/late/inactive/end/renew alerts without duplicates, next follow-up per tier/override, pagination/search/status/expiry/filters, profile and account/relationship distinction, dashboard calculations authoritative and performance under realistic load. Mobile cards/desktop tables, multiple status chips. | PARTIAL_IMPLEMENTATION |
| P05 | Program builder: mandatory sets/reps/rest, optional RPE/RIR/notes, defaults reps/rest incl compound/accessory, optional sets/RIR, per-exercise/set override independent of global defaults; normal/super/drop/giant sets grouped clearly, copy/version/history and save any plan as reusable template. Template library men/women and Full Body, Upper/Lower, PPL, strength/hypertrophy/beginner/home/gym with coach customization. Deload interval per trainee/default plus 1–5 recovery/load, recommendation, draft reducing volume/intensity, explicit approval before publication. Test no silent change to assigned history. | NOT_TESTED |
| P06 | Exercise content: Hebrew + English, muscles/area, execution, cues, common mistakes, video for each approved exercise, rights/reviewer, missing media safe fallback. AI demo persona consistency/pilot and movement accuracy require professional approval, never claim generated media verified. Optional nutrition generator and AI chat adjustment are feasibility/approval-gated; preserve rule-based alternatives with explicit coach review, no external PHI/medical diagnosis. Distinguish optional/approved scope from missing core. | NOT_TESTED |
| P07 | Workout: vertical full list incl grouped sets, per-set weight/reps, accurate previous workout values, quick done without overwriting, partial completion/history, manual persistent bottom timer start/reset (no forced popup), alternative vs predefined bonus, coach updates and trainee history reconciliation, network loss/reconnect/idempotency, calendar shift and status sync. No lost or duplicate sets. Weekly ring proportional, meaningful feedback, rest not failure, optional sound/mute and reduced motion. | PARTIAL_IMPLEMENTATION |
| P08 | Progress: weight, circumference, steps, optional body fat, general feeling/notes, monthly measurement instructions, consistent side/arm/leg, start date, all measurement fields and timestamp, previous comparison, trend graphs, front/profile/back photos with privacy, monthly photo comparison and reminders by plan. Weight weekly where policy approved; no fabricated values. Private GCS read/write/expiry/revocation and metadata/bytes consistency. | PARTIAL_IMPLEMENTATION |
| P09 | Check-ins: monthly required content for appropriate tier; PREMIUM weekly only, daily protein/goal, monthly measurements/photos, 1–5 scores, pain/injury alerts, exact open questions and preparation, 3 technique videos per week boundary (concurrent fourth refused), plan frequency/day and authorized overrides, scheduler/timezone, coach follow-up, idempotency, no medical advice. Verify all weekly/monthly differences and legacy nonconflicting requirements. | PARTIAL_IMPLEMENTATION |
| P10 | Calendar/chat: coach and trainee calendar, personal/shared sessions, availability/interval/capacity/conflict/exception/no-show, booking change and cancel under versioned policy; coach cancellation preserves credit and replacement. Chat familiar message UI, exercise/workout mentions with permission checked, delivery/ordering/retry, no disclosure in notifications. Suggested workout change from pain/difficulty requires coach approval. | NOT_TESTED |
| P11 | Packages/business: BASIC, PREMIUM, PRIVATE, SHARED correct entitlement matrix; 3/6-month rules, balance, upcoming/expiry/freeze/renew/cancel, plan change snapshot and upgrade request; V2 >48h vs <=48h, freeze 7/14 days subject approval, 14 business days termination, local calendar/holidays, coach-initiated change credit preservation, versioned policies and legal rights override. Do not activate unapproved financial/legal policy. B01–15 owner settings, customer restriction/release, scoped search/pagination, operational/financial reports and manual verified ledger only (received/refund/outstanding/expected separate), private XLSX filters/snapshot/count/step-up/expiry/formula safety, no PHI export. Preserve separate role UI. Real billing/provider integration deferred; no charges. | PARTIAL_IMPLEMENTATION |
| P12 | Product intelligence: A01–A10, B10 and O17 evaluate existing local registry/consent/outbox/aggregate suppression, dashboard, independent EOS receiver contract and kill switch, opt-out, no raw PHI/PII or cross-brand marketing. No live external research/marketing without separate lawful approval. Human usability evidence cannot be replaced by simulated scores. Mark approval-gated capabilities rather than silently dropping. | PARTIAL_IMPLEMENTATION |
| P13 | UX: approved #F5F5F5/#222222/#DCE8F8/#D8E95E/#1A1A1A, Heebo/Inter; original HTML plus strongest historical 2b177cf and Dec12 updates, no palette-only redesign. Verify all route states including loading, empty, error, offline, permission, success; 320/375/390/430/768/1024/1440/1920, mobile/desktop/tablet, RTL, inclusive copy, keyboard/reduced motion, real-device Instagram webview; maintain recovered animation and usability. Before/after captures and task outcomes; no self-rated score as human proof. | NOT_TESTED |
| T09-0332 | Required — Connect the actual exercise editing workflow to the authoritative revision mechanism. | PARTIAL_IMPLEMENTATION |
| T09-0333 | Required — Retrieve and propagate the revision. | PARTIAL_IMPLEMENTATION |
| T09-0334 | Required — Require a valid expected revision for modifications. | PARTIAL_IMPLEMENTATION |
| T09-0335 | Required — Distinguish creation from updates. | PARTIAL_IMPLEMENTATION |
| T09-0336 | Required — Prevent legacy RPC paths from bypassing required concurrency protection. | PARTIAL_IMPLEMENTATION |
| T09-0337 | Required — Preserve muscles and all existing exercise fields. | PARTIAL_IMPLEMENTATION |
| T09-0338 | Required — Preserve video, alternatives, archive status and approval metadata. | PARTIAL_IMPLEMENTATION |
| T09-0339 | Required — Preserve existing validation and authorization. | PARTIAL_IMPLEMENTATION |
| T09-0340 | Required — Provide meaningful conflict handling and user-visible recovery. | PARTIAL_IMPLEMENTATION |
| T09-0341 | Required — Prevent partial multi-step exercise updates from silently losing information. | PARTIAL_IMPLEMENTATION |
| T09-0343 | Verify using two actual browser sessions editing the same exercise concurrently. | PARTIAL_IMPLEMENTATION |
| T09-0345 | Include direct RPC negative tests and stale revision tests. | PARTIAL_IMPLEMENTATION |
| T09-0347 | Ensure the protected path is the path actually used by production. | NOT_TESTED |
| T10-0361 | Required — SQL-level bounded search. | PARTIAL_IMPLEMENTATION |
| T10-0362 | Required — Stable database-level pagination. | PARTIAL_IMPLEMENTATION |
| T10-0363 | Required — Bounded video and alternative retrieval. | PARTIAL_IMPLEMENTATION |
| T10-0364 | Required — Efficient aggregate coverage queries. | PARTIAL_IMPLEMENTATION |
| T10-0365 | Required — Appropriate indexed search. | NOT_TESTED |
| T10-0366 | Required — Accurate filtered totals. | PARTIAL_IMPLEMENTATION |
| T10-0367 | Required — No silent database client row-cap truncation. | PARTIAL_IMPLEMENTATION |
| T10-0368 | Required — Preserve active/archived state. | PARTIAL_IMPLEMENTATION |
| T10-0369 | Required — Correct handling of missing professional content. | PARTIAL_IMPLEMENTATION |
| T10-0370 | Required — Correct classification of bodyweight exercises. | PARTIAL_IMPLEMENTATION |
| T10-0371 | Required — Explicit not-applicable alternatives where appropriate. | PARTIAL_IMPLEMENTATION |
| T10-0372 | Required — Loading, empty, error and retry states. | NOT_TESTED |
| T10-0374 | Prove that every eligible exercise remains reachable as the library grows. | PARTIAL_IMPLEMENTATION |
| T11-0388 | Replace this with genuinely bounded authorized retrieval. | PARTIAL_IMPLEMENTATION |
| T11-0390 | Inspect the customer assignment selector for equivalent limitations. | PARTIAL_IMPLEMENTATION |
| T11-0394 | Implement — Searchable exercise selection. | PARTIAL_IMPLEMENTATION |
| T11-0395 | Implement — Server-side pagination or cursor-based retrieval. | PARTIAL_IMPLEMENTATION |
| T11-0396 | Implement — Searchable bounded customer selection. | PARTIAL_IMPLEMENTATION |
| T11-0397 | Implement — Appropriate cache and authorization behavior. | PARTIAL_IMPLEMENTATION |
| T11-0398 | Implement — No full-library hydration. | PARTIAL_IMPLEMENTATION |
| T11-0399 | Implement — Preserved draft and editing state. | PARTIAL_IMPLEMENTATION |
| T11-0400 | Implement — Accessible keyboard and mobile controls. | PARTIAL_IMPLEMENTATION |
| T11-0402 | Test selecting and assigning records outside the first several pages. | PARTIAL_IMPLEMENTATION |
| T12-0422 | Required — One coherent authoritative listing model. | PARTIAL_IMPLEMENTATION |
| T12-0423 | Required — Consistent combined-filter semantics. | PARTIAL_IMPLEMENTATION |
| T12-0424 | Required — Stable pagination and ordering. | PARTIAL_IMPLEMENTATION |
| T12-0425 | Required — Correct filtered counts. | PARTIAL_IMPLEMENTATION |
| T12-0426 | Required — Correct out-of-range page handling. | PARTIAL_IMPLEMENTATION |
| T12-0427 | Required — Explicit reset behavior. | PARTIAL_IMPLEMENTATION |
| T12-0428 | Required — Preservation of all relevant filters. | PARTIAL_IMPLEMENTATION |
| T12-0429 | Required — Export scope parity. | PARTIAL_IMPLEMENTATION |
| T12-0430 | Required — Next follow-up. | NOT_TESTED |
| T12-0431 | Required — Weekly progress. | NOT_TESTED |
| T12-0432 | Required — Latest activity. | PARTIAL_IMPLEMENTATION |
| T12-0433 | Required — Relevant status and alerts. | NOT_TESTED |
| T12-0434 | Required — Accessible desktop tables and mobile cards. | NOT_TESTED |
| T12-0435 | Required — Explicit errors instead of converting failed database queries into empty successful results. | PARTIAL_IMPLEMENTATION |
| T12-0437 | Do not use a second independent count with a different filtering definition. | PARTIAL_IMPLEMENTATION |
| T12-0439 | Test at least 500 actual synthetic customers and larger datasets. | PARTIAL_IMPLEMENTATION |
| T12-0441 | Include every filter, sort, reset, pagination and export interaction. | PARTIAL_IMPLEMENTATION |
| T13-0462 | Required — Explicit and unambiguous customer selection. | PARTIAL_IMPLEMENTATION |
| T13-0463 | Required — No silent reassignment of a pending payment. | PARTIAL_IMPLEMENTATION |
| T13-0464 | Required — Clear selected customer and membership identity. | PARTIAL_IMPLEMENTATION |
| T13-0465 | Required — Cancel or ignore stale search requests. | NOT_TESTED |
| T13-0466 | Required — Correct empty/error/loading states. | PARTIAL_IMPLEMENTATION |
| T13-0467 | Required — Disable unsafe submissions. | PARTIAL_IMPLEMENTATION |
| T13-0468 | Required — Stable idempotency for payments and refunds. | PARTIAL_IMPLEMENTATION |
| T13-0469 | Required — Reconciliation after ambiguous network failures. | PARTIAL_IMPLEMENTATION |
| T13-0470 | Required — Reject reusing an operation identifier with a materially different payload. | PARTIAL_IMPLEMENTATION |
| T13-0471 | Required — Safe concurrent submission behavior. | PARTIAL_IMPLEMENTATION |
| T13-0472 | Required — Clear recovery after confirmed failure. | NOT_TESTED |
| T13-0474 | Test lost responses after commit, retries, browser refresh, changed customer selection, duplicate submission and simultaneous operations. | PARTIAL_IMPLEMENTATION |
| T13-0476 | Verify actual database records and amounts. | PARTIAL_IMPLEMENTATION |
| T14-0492 | Required — Bounded detailed report queries. | PARTIAL_IMPLEMENTATION |
| T14-0493 | Required — Stable pagination. | PARTIAL_IMPLEMENTATION |
| T14-0494 | Required — Appropriate indexed date and membership filtering. | NOT_TESTED |
| T14-0495 | Required — Accurate aggregate summaries. | PARTIAL_IMPLEMENTATION |
| T14-0496 | Required — Bounded historical comparison. | PARTIAL_IMPLEMENTATION |
| T14-0497 | Required — No unbounded JSON aggregation. | NOT_TESTED |
| T14-0498 | Required — No loading of entire financial histories into the client. | PARTIAL_IMPLEMENTATION |
| T14-0499 | Required — Shared authoritative accounting definitions. | NOT_TESTED |
| T14-0503 | Verify — Gross received. | PARTIAL_IMPLEMENTATION |
| T14-0504 | Verify — Confirmed refunds. | PARTIAL_IMPLEMENTATION |
| T14-0505 | Verify — Net received before costs. | PARTIAL_IMPLEMENTATION |
| T14-0506 | Verify — Contracted value. | NOT_TESTED |
| T14-0507 | Verify — Expected future revenue. | NOT_TESTED |
| T14-0508 | Verify — Outstanding active and ended balances. | PARTIAL_IMPLEMENTATION |
| T14-0509 | Verify — Credit. | NOT_TESTED |
| T14-0510 | Verify — Unknown/unrecorded amounts. | PARTIAL_IMPLEMENTATION |
| T14-0511 | Verify — Multi-currency correctness. | PARTIAL_IMPLEMENTATION |
| T14-0512 | Verify — Partial and split payments. | NOT_TESTED |
| T14-0513 | Verify — Refund and reversal integrity. | PARTIAL_IMPLEMENTATION |
| T14-0514 | Verify — Date/timezone boundaries. | PARTIAL_IMPLEMENTATION |
| T14-0515 | Verify — Membership allocation. | NOT_TESTED |
| T14-0516 | Verify — Customer-detail/report/XLSX reconciliation. | NOT_TESTED |
| T14-0518 | Do not introduce expenses, net profit, automated billing or tax invoice issuance. | NOT_TESTED |
| T15-0544 | Required — Authoritative scope and count confirmation. | PARTIAL_IMPLEMENTATION |
| T15-0545 | Required — Stable snapshot or explicit stale-preview reconciliation. | PARTIAL_IMPLEMENTATION |
| T15-0546 | Required — Bind confirmation to the exact intended filters and columns. | PARTIAL_IMPLEMENTATION |
| T15-0547 | Required — Proper idempotent job state machine. | PARTIAL_IMPLEMENTATION |
| T15-0548 | Required — Explicit retry, cancellation, expiry and recovery. | PARTIAL_IMPLEMENTATION |
| T15-0549 | Required — Secure recovery/reissuance where authorized. | PARTIAL_IMPLEMENTATION |
| T15-0550 | Required — One-time download semantics. | PARTIAL_IMPLEMENTATION |
| T15-0551 | Required — Permission recheck. | PARTIAL_IMPLEMENTATION |
| T15-0552 | Required — Bounded memory. | NOT_TESTED |
| T15-0553 | Required — Appropriate financial export limits. | NOT_TESTED |
| T15-0554 | Required — Streaming or asynchronous generation where justified. | NOT_TESTED |
| T15-0555 | Required — Temporary artifact cleanup. | PARTIAL_IMPLEMENTATION |
| T15-0556 | Required — No silent omission. | PARTIAL_IMPLEMENTATION |
| T15-0557 | Required — Clear large-export behavior. | PARTIAL_IMPLEMENTATION |
| T15-0559 | Test actual exports at increasing sizes. | PARTIAL_IMPLEMENTATION |
| T15-0561 | Include failure before generation, after generation, during download and after token consumption. | PARTIAL_IMPLEMENTATION |
| T15-0565 | Verify exact row counts, totals, field allowlists, Hebrew, RTL where applicable, formula injection, leading zeros and XML escaping. | PARTIAL_IMPLEMENTATION |
| T16-0581 | Required — Bounded month and media retrieval. | PARTIAL_IMPLEMENTATION |
| T16-0582 | Required — Efficient available-month listing. | PARTIAL_IMPLEMENTATION |
| T16-0583 | Required — Exact monthly set completeness. | PARTIAL_IMPLEMENTATION |
| T16-0584 | Required — Matching-angle comparison. | PARTIAL_IMPLEMENTATION |
| T16-0585 | Required — Authorized access to legacy photos. | PARTIAL_IMPLEMENTATION |
| T16-0586 | Required — Safe metadata correction or explicit legacy classification. | PARTIAL_IMPLEMENTATION |
| T16-0587 | Required — No silent disappearance of existing user content. | PARTIAL_IMPLEMENTATION |
| T16-0588 | Required — Replacement and authorized deletion. | PARTIAL_IMPLEMENTATION |
| T16-0589 | Required — Correct media/measurement associations. | PARTIAL_IMPLEMENTATION |
| T16-0590 | Required — Preservation of privacy and authorization. | PARTIAL_IMPLEMENTATION |
| T16-0592 | Verify storage-object existence and metadata consistency. | PARTIAL_IMPLEMENTATION |
| T16-0594 | Do not delete legacy media merely because its metadata is incomplete. | PARTIAL_IMPLEMENTATION |
| T17-0604 | Implement or verify — Persistent versioned plan-level cadence. | PARTIAL_IMPLEMENTATION |
| T17-0605 | Implement or verify — Individual trainee override. | PARTIAL_IMPLEMENTATION |
| T17-0606 | Implement or verify — Clear precedence rules. | PARTIAL_IMPLEMENTATION |
| T17-0607 | Implement or verify — Owner/coach management UI. | PARTIAL_IMPLEMENTATION |
| T17-0608 | Implement or verify — Database validation. | PARTIAL_IMPLEMENTATION |
| T17-0609 | Implement or verify — Actual reminder generation. | PARTIAL_IMPLEMENTATION |
| T17-0610 | Implement or verify — Rescheduling. | PARTIAL_IMPLEMENTATION |
| T17-0611 | Implement or verify — Notification delivery. | PARTIAL_IMPLEMENTATION |
| T17-0612 | Implement or verify — Duplicate prevention. | PARTIAL_IMPLEMENTATION |
| T17-0613 | Implement or verify — Quiet hours. | PARTIAL_IMPLEMENTATION |
| T17-0614 | Implement or verify — Israel timezone and DST. | PARTIAL_IMPLEMENTATION |
| T17-0615 | Implement or verify — Membership changes, freezes and cancellation. | PARTIAL_IMPLEMENTATION |
| T17-0616 | Implement or verify — Historical consistency. | NOT_TESTED |
| T17-0618 | Verify default weekly weight and monthly circumference cadence against approved requirements. | PARTIAL_IMPLEMENTATION |
| T17-0620 | Support the complete original measurement guide. | PARTIAL_IMPLEMENTATION |
| T18-0628 | Inspect whether equivalent workflows exist elsewhere. | NOT_TESTED |
| T18-0632 | Implement all missing B01–B15 functionality, including — Business settings. | PARTIAL_IMPLEMENTATION |
| T18-0633 | Implement all missing B01–B15 functionality, including — Owner access and role management. | PARTIAL_IMPLEMENTATION |
| T18-0634 | Implement all missing B01–B15 functionality, including — Notification preferences. | PARTIAL_IMPLEMENTATION |
| T18-0635 | Implement all missing B01–B15 functionality, including — Plan creation and editing. | PARTIAL_IMPLEMENTATION |
| T18-0636 | Implement all missing B01–B15 functionality, including — Price and entitlement versions. | PARTIAL_IMPLEMENTATION |
| T18-0637 | Implement all missing B01–B15 functionality, including — Draft/review/publication. | PARTIAL_IMPLEMENTATION |
| T18-0638 | Implement all missing B01–B15 functionality, including — Effective dates. | PARTIAL_IMPLEMENTATION |
| T18-0639 | Implement all missing B01–B15 functionality, including — Immutable contract snapshots. | PARTIAL_IMPLEMENTATION |
| T18-0640 | Implement all missing B01–B15 functionality, including — Policy preview. | PARTIAL_IMPLEMENTATION |
| T18-0641 | Implement all missing B01–B15 functionality, including — Change reasons. | PARTIAL_IMPLEMENTATION |
| T18-0642 | Implement all missing B01–B15 functionality, including — Audit history. | PARTIAL_IMPLEMENTATION |
| T18-0643 | Implement all missing B01–B15 functionality, including — Versioned rollback. | PARTIAL_IMPLEMENTATION |
| T18-0644 | Implement all missing B01–B15 functionality, including — Renew, freeze, cancel and replace membership. | PARTIAL_IMPLEMENTATION |
| T18-0645 | Implement all missing B01–B15 functionality, including — Upgrade requests. | NOT_TESTED |
| T18-0646 | Implement all missing B01–B15 functionality, including — Booking restrictions and restoration. | PARTIAL_IMPLEMENTATION |
| T18-0647 | Implement all missing B01–B15 functionality, including — Privacy request processing. | PARTIAL_IMPLEMENTATION |
| T18-0648 | Implement all missing B01–B15 functionality, including — Consent withdrawal. | PARTIAL_IMPLEMENTATION |
| T18-0649 | Implement all missing B01–B15 functionality, including — Legal document lifecycle. | PARTIAL_IMPLEMENTATION |
| T18-0651 | Use synthetic approved policies for technical acceptance. | PARTIAL_IMPLEMENTATION |
| T18-0653 | Never activate unapproved terms or commercial policies. | PARTIAL_IMPLEMENTATION |
| T19-0663 | Verify that proposed templates remain clearly unapproved drafts. | PARTIAL_IMPLEMENTATION |
| T19-0667 | Implement or verify — All ten required categories. | PARTIAL_IMPLEMENTATION |
| T19-0668 | Implement or verify — Appropriate editable exercise selection. | NOT_TESTED |
| T19-0669 | Implement or verify — Draft persistence. | PARTIAL_IMPLEMENTATION |
| T19-0670 | Implement or verify — Professional review. | PARTIAL_IMPLEMENTATION |
| T19-0671 | Implement or verify — Explicit approval. | PARTIAL_IMPLEMENTATION |
| T19-0672 | Implement or verify — Publication. | PARTIAL_IMPLEMENTATION |
| T19-0673 | Implement or verify — Version history. | PARTIAL_IMPLEMENTATION |
| T19-0674 | Implement or verify — Assignment. | PARTIAL_IMPLEMENTATION |
| T19-0675 | Implement or verify — Appropriate defaults. | NOT_TESTED |
| T19-0676 | Implement or verify — Exercise substitutions. | PARTIAL_IMPLEMENTATION |
| T19-0677 | Implement or verify — Supersets, drop sets and giant sets. | NOT_TESTED |
| T19-0678 | Implement or verify — Deload workflows. | NOT_TESTED |
| T19-0682 | Prove approval requirements through actual browser and API tests. | PARTIAL_IMPLEMENTATION |
| T19-0684 | Do not invent professionally approved content. | PARTIAL_IMPLEMENTATION |
| T20-0704 | Implement a real deterministic database seeding and workload system. | PARTIAL_IMPLEMENTATION |
| T20-0710 | Include — Accounts. | PARTIAL_IMPLEMENTATION |
| T20-0711 | Include — Profiles. | PARTIAL_IMPLEMENTATION |
| T20-0712 | Include — Memberships and versions. | PARTIAL_IMPLEMENTATION |
| T20-0713 | Include — Program versions. | PARTIAL_IMPLEMENTATION |
| T20-0714 | Include — Assignments. | PARTIAL_IMPLEMENTATION |
| T20-0715 | Include — Calendar workouts. | PARTIAL_IMPLEMENTATION |
| T20-0716 | Include — Workout sessions. | PARTIAL_IMPLEMENTATION |
| T20-0717 | Include — Workout items and sets. | PARTIAL_IMPLEMENTATION |
| T20-0718 | Include — Measurements. | PARTIAL_IMPLEMENTATION |
| T20-0719 | Include — Habits and nutrition tracking. | PARTIAL_IMPLEMENTATION |
| T20-0720 | Include — Check-ins. | PARTIAL_IMPLEMENTATION |
| T20-0721 | Include — Messages. | PARTIAL_IMPLEMENTATION |
| T20-0722 | Include — Notifications. | PARTIAL_IMPLEMENTATION |
| T20-0723 | Include — Media metadata. | PARTIAL_IMPLEMENTATION |
| T20-0724 | Include — Representative media objects. | NOT_TESTED |
| T20-0725 | Include — Payments and refunds. | PARTIAL_IMPLEMENTATION |
| T20-0726 | Include — Audit events. | PARTIAL_IMPLEMENTATION |
| T20-0727 | Include — Consent and privacy records. | PARTIAL_IMPLEMENTATION |
| T20-0728 | Include — Scheduled jobs. | PARTIAL_IMPLEMENTATION |
| T20-0729 | Include — Email outbox. | PARTIAL_IMPLEMENTATION |
| T20-0730 | Include — Export records. | PARTIAL_IMPLEMENTATION |
| T20-0732 | Use realistic relationships, distributions and accumulated histories. | PARTIAL_IMPLEMENTATION |
| T20-0736 | Verify actual persisted records with SQL. | PARTIAL_IMPLEMENTATION |
| T20-0738 | Use deterministic seeds, reproducible manifests, bounded bulk insertion and resumable generation. | PARTIAL_IMPLEMENTATION |
| T20-0740 | Never use production customer data. | PARTIAL_IMPLEMENTATION |
| T21-0746 | S0 mandatory baseline — 500 synthetic trainee accounts. | VERIFIED_COMPLETE |
| T21-0747 | S0 mandatory baseline — At least 100,000 actual meaningful persisted database records. | VERIFIED_COMPLETE |
| T21-0748 | S0 mandatory baseline — Up to 25 concurrent active users. | PARTIAL_IMPLEMENTATION |
| T21-0749 | S0 mandatory baseline — Representative one-year history. | PARTIAL_IMPLEMENTATION |
| T21-0750 | S0 mandatory baseline — At least 30 minutes sustained mixed workload. | PARTIAL_IMPLEMENTATION |
| T21-0754 | S1 growth — 2,000 trainees. | VERIFIED_COMPLETE |
| T21-0755 | S1 growth — Approximately 1 million persisted records. | PARTIAL_IMPLEMENTATION |
| T21-0756 | S1 growth — Up to 100 concurrent users. | PARTIAL_IMPLEMENTATION |
| T21-0757 | S1 growth — Multiple years of history. | PARTIAL_IMPLEMENTATION |
| T21-0758 | S1 growth — Mixed workloads, bursts and recovery. | PARTIAL_IMPLEMENTATION |
| T21-0762 | S2 significant scale — 10,000 trainees. | VERIFIED_COMPLETE |
| T21-0763 | S2 significant scale — Approximately 10 million persisted records. | VERIFIED_COMPLETE |
| T21-0764 | S2 significant scale — Up to 250 concurrent users. | PARTIAL_IMPLEMENTATION |
| T21-0765 | S2 significant scale — Representative three-year history. | PARTIAL_IMPLEMENTATION |
| T21-0766 | S2 significant scale — Approximately 100,000 media metadata records. | VERIFIED_COMPLETE |
| T21-0767 | S2 significant scale — Four-hour soak test where authorized resources permit. | PARTIAL_IMPLEMENTATION |
| T21-0771 | S3 extreme architectural qualification — 100,000 accounts. | VERIFIED_COMPLETE |
| T21-0772 | S3 extreme architectural qualification — Approximately 100 million records. | NOT_TESTED |
| T21-0773 | S3 extreme architectural qualification — Up to 1,000 concurrent users. | NOT_TESTED |
| T21-0774 | S3 extreme architectural qualification — Five-year history. | NOT_TESTED |
| T21-0775 | S3 extreme architectural qualification — Up to one million media metadata records. | VERIFIED_COMPLETE |
| T21-0776 | S3 extreme architectural qualification — Twenty-four-hour soak where authorized resources permit. | NOT_TESTED |
| T21-0778 | Do not conflate manifest estimates with actual inserted records. | PARTIAL_IMPLEMENTATION |
| T21-0780 | Do not label the 161-customer integration scenario S0. | NOT_TESTED |
| T21-0782 | Execute the largest safe feasible tests within existing authorized resources. | PARTIAL_IMPLEMENTATION |
| T21-0784 | Investigate isolated component-level qualification for large datasets instead of treating the small production Cloud SQL tier as a universal blocker. | PARTIAL_IMPLEMENTATION |
| T21-0786 | Do not run scale tests against production. | PARTIAL_IMPLEMENTATION |
| T21-0788 | Do not require additional paid production infrastructure merely to execute isolated database benchmarks. | PARTIAL_IMPLEMENTATION |
| T22-0796 | Inspect every production route, server action, RPC, query, worker, scheduler and data-processing workflow. | NOT_TESTED |
| T22-0800 | Search for — Fixed result limits. | PARTIAL_IMPLEMENTATION |
| T22-0801 | Search for — Silent row truncation. | PARTIAL_IMPLEMENTATION |
| T22-0802 | Search for — Full-table retrieval. | PARTIAL_IMPLEMENTATION |
| T22-0803 | Search for — Fetch-all-then-slice. | NOT_TESTED |
| T22-0804 | Search for — Client-side filtering after incomplete retrieval. | NOT_TESTED |
| T22-0805 | Search for — Large IN clauses. | NOT_TESTED |
| T22-0806 | Search for — N+1 queries. | NOT_TESTED |
| T22-0807 | Search for — Unbounded joins. | NOT_TESTED |
| T22-0808 | Search for — Unbounded aggregates. | PARTIAL_IMPLEMENTATION |
| T22-0809 | Search for — Unbounded JSON. | PARTIAL_IMPLEMENTATION |
| T22-0810 | Search for — Large hydration payloads. | PARTIAL_IMPLEMENTATION |
| T22-0811 | Search for — Full chat history. | NOT_TESTED |
| T22-0812 | Search for — Full workout history. | NOT_TESTED |
| T22-0813 | Search for — Full measurement history. | NOT_TESTED |
| T22-0814 | Search for — Full calendar history. | NOT_TESTED |
| T22-0815 | Search for — Full customer history. | PARTIAL_IMPLEMENTATION |
| T22-0816 | Search for — Large export memory allocation. | NOT_TESTED |
| T22-0817 | Search for — Large synchronous work. | NOT_TESTED |
| T22-0818 | Search for — Connection exhaustion. | NOT_TESTED |
| T22-0819 | Search for — Unbounded queues. | NOT_TESTED |
| T22-0820 | Search for — Excessive polling. | NOT_TESTED |
| T22-0821 | Search for — Stale caches. | NOT_TESTED |
| T22-0822 | Search for — Retry storms. | NOT_TESTED |
| T22-0824 | Do not equate pagination controls in a browser with database-level scalability. | PARTIAL_IMPLEMENTATION |
| T22-0826 | Inspect `or_private.customer_rows_internal`. | PARTIAL_IMPLEMENTATION |
| T22-0834 | Use stable keyset pagination where justified. | NOT_TESTED |
| T22-0836 | Preserve complete searchability and valid filtered counts. | PARTIAL_IMPLEMENTATION |
| T22-0838 | Correct all independently achievable bottlenecks. | PARTIAL_IMPLEMENTATION |
| T23-0850 | Use isolated environments and actual runtime roles. | PARTIAL_IMPLEMENTATION |
| T23-0854 | Inspect — Rows scanned and returned. | PARTIAL_IMPLEMENTATION |
| T23-0855 | Inspect — Sorts and temporary disk usage. | PARTIAL_IMPLEMENTATION |
| T23-0856 | Inspect — Index selectivity. | PARTIAL_IMPLEMENTATION |
| T23-0857 | Inspect — Locking. | PARTIAL_IMPLEMENTATION |
| T23-0858 | Inspect — Hot tables. | PARTIAL_IMPLEMENTATION |
| T23-0859 | Inspect — Write amplification. | PARTIAL_IMPLEMENTATION |
| T23-0860 | Inspect — Table and index bloat. | PARTIAL_IMPLEMENTATION |
| T23-0861 | Inspect — Autovacuum. | PARTIAL_IMPLEMENTATION |
| T23-0862 | Inspect — Connection limits. | PARTIAL_IMPLEMENTATION |
| T23-0863 | Inspect — Large table migration behavior. | PARTIAL_IMPLEMENTATION |
| T23-0864 | Inspect — Partitioning needs. | NOT_TESTED |
| T23-0865 | Inspect — Historical storage growth. | PARTIAL_IMPLEMENTATION |
| T23-0866 | Inspect — Retention. | NOT_TESTED |
| T23-0868 | Produce measured one-, three- and five-year storage models. | NOT_TESTED |
| T23-0870 | Include database storage, indexes, backups, media, temporary exports, audit data and queues. | PARTIAL_IMPLEMENTATION |
| T23-0872 | Do not introduce premature partitioning, microservices or distributed systems without measured justification. | NOT_TESTED |
| T23-0874 | Maintain one authoritative data source. | NOT_TESTED |
| T24-0878 | Test real authenticated workflows rather than only health endpoints. | PARTIAL_IMPLEMENTATION |
| T24-0882 | Include — Login and session validation. | PARTIAL_IMPLEMENTATION |
| T24-0883 | Include — Owner dashboard. | PARTIAL_IMPLEMENTATION |
| T24-0884 | Include — Customer search and filtering. | PARTIAL_IMPLEMENTATION |
| T24-0885 | Include — Program creation and assignment. | PARTIAL_IMPLEMENTATION |
| T24-0886 | Include — Workout execution and set recording. | PARTIAL_IMPLEMENTATION |
| T24-0887 | Include — Measurements and check-ins. | PARTIAL_IMPLEMENTATION |
| T24-0888 | Include — Chat. | PARTIAL_IMPLEMENTATION |
| T24-0889 | Include — Calendar and booking. | PARTIAL_IMPLEMENTATION |
| T24-0890 | Include — Membership operations. | PARTIAL_IMPLEMENTATION |
| T24-0891 | Include — Financial reporting and ledger writes. | PARTIAL_IMPLEMENTATION |
| T24-0892 | Include — XLSX exports. | PARTIAL_IMPLEMENTATION |
| T24-0893 | Include — Media operations. | PARTIAL_IMPLEMENTATION |
| T24-0894 | Include — Workers and reminders. | PARTIAL_IMPLEMENTATION |
| T24-0895 | Include — Product Intelligence generation. | NOT_TESTED |
| T24-0897 | Run read-heavy, write-heavy and mixed workloads. | PARTIAL_IMPLEMENTATION |
| T24-0901 | Include — Bursts. | PARTIAL_IMPLEMENTATION |
| T24-0902 | Include — Gradual ramp-up. | PARTIAL_IMPLEMENTATION |
| T24-0903 | Include — Sustained traffic. | PARTIAL_IMPLEMENTATION |
| T24-0904 | Include — Cold starts. | NOT_TESTED |
| T24-0905 | Include — Large-history customers. | PARTIAL_IMPLEMENTATION |
| T24-0906 | Include — Worker backlog. | PARTIAL_IMPLEMENTATION |
| T24-0907 | Include — Saturation. | PARTIAL_IMPLEMENTATION |
| T24-0908 | Include — Recovery. | PARTIAL_IMPLEMENTATION |
| T24-0910 | Measure p50/p95/p99, throughput, errors, CPU, memory, connections, lock waits, queue age, storage, network and cost. | PARTIAL_IMPLEMENTATION |
| T24-0912 | Use realistic Cloud Run/Cloud SQL topology where authorized. | NOT_TESTED |
| T24-0914 | Record infrastructure configuration and exact tested SHA. | PARTIAL_IMPLEMENTATION |
| T25-0922 | Initial proposed targets within the qualified workload envelope — Standard interactive server reads: p95 <= 750 ms where feasible. | PARTIAL_IMPLEMENTATION |
| T25-0923 | Initial proposed targets within the qualified workload envelope — Standard interactive server writes: p95 <= 1,000 ms. | PARTIAL_IMPLEMENTATION |
| T25-0924 | Initial proposed targets within the qualified workload envelope — Typical warm navigation from Israel: p95 <= 2 seconds. | NOT_TESTED |
| T25-0925 | Initial proposed targets within the qualified workload envelope — Complex bounded dashboards/reports: p95 <= 2.5 seconds where feasible. | PARTIAL_IMPLEMENTATION |
| T25-0926 | Initial proposed targets within the qualified workload envelope — Typical interactive p99 <= 5 seconds. | PARTIAL_IMPLEMENTATION |
| T25-0927 | Initial proposed targets within the qualified workload envelope — Unexpected failure rate below 0.1%. | PARTIAL_IMPLEMENTATION |
| T25-0928 | Initial proposed targets within the qualified workload envelope — Zero confirmed corruption. | PARTIAL_IMPLEMENTATION |
| T25-0929 | Initial proposed targets within the qualified workload envelope — Zero silently lost acknowledged writes. | PARTIAL_IMPLEMENTATION |
| T25-0930 | Initial proposed targets within the qualified workload envelope — Zero duplicate idempotent business effects. | PARTIAL_IMPLEMENTATION |
| T25-0931 | Initial proposed targets within the qualified workload envelope — Zero uncontrolled connection exhaustion. | PARTIAL_IMPLEMENTATION |
| T25-0932 | Initial proposed targets within the qualified workload envelope — Zero OOM crashes within the qualified envelope. | PARTIAL_IMPLEMENTATION |
| T25-0934 | Measure large media and export workloads separately. | PARTIAL_IMPLEMENTATION |
| T25-0936 | Separate intentional validation and rate-limit responses from unexpected failures. | PARTIAL_IMPLEMENTATION |
| T25-0938 | Never weaken correctness to meet performance targets. | NOT_TESTED |
| T25-0940 | Investigate every failed target. | PARTIAL_IMPLEMENTATION |
| T25-0942 | Document justified exceptions and exact capacity limits. | PARTIAL_IMPLEMENTATION |
| T26-0946 | Inspect actual Cloud Run CPU, memory, concurrency, timeouts, maximum instances and database pool sizes. | NOT_TESTED |
| T26-0948 | Prevent autoscaling from exhausting database connections. | NOT_TESTED |
| T26-0950 | Establish maximum safe aggregate pool size. | NOT_TESTED |
| T26-0952 | Implement bounded retries, backpressure, queue limits and controlled overload behavior. | NOT_TESTED |
| T26-0954 | Keep critical interactive workflows available where feasible during noncritical workload saturation. | NOT_TESTED |
| T26-0956 | Do not silently drop accepted operations. | NOT_TESTED |
| T26-0958 | Document future infrastructure upgrade triggers and costs. | NOT_TESTED |
| T26-0960 | Do not change paid production capacity without authorization. | NOT_TESTED |
| T27-0966 | The system must not unintentionally lose training programs, completed workouts, measurements, messages, financial records, memberships or private media. | NOT_TESTED |
| T27-0968 | No acknowledged committed write may silently disappear during ordinary recoverable application failures. | NOT_TESTED |
| T27-0970 | No silent overwrite of concurrent modifications. | NOT_TESTED |
| T27-0972 | No unexplained missing, duplicate or corrupted business records. | PARTIAL_IMPLEMENTATION |
| T27-0974 | Preserve historical program and workout meaning. | NOT_TESTED |
| T27-0976 | Distinguish authorized deletion and approved retention from accidental loss. | NOT_TESTED |
| T27-0978 | Do not adopt permanent retention everywhere merely to avoid deletion risk. | NOT_TESTED |
| T28-0984 | Inspect — Migrations. | NOT_TESTED |
| T28-0985 | Inspect — RPCs. | NOT_TESTED |
| T28-0986 | Inspect — API routes. | NOT_TESTED |
| T28-0987 | Inspect — Server actions. | NOT_TESTED |
| T28-0988 | Inspect — Workers. | NOT_TESTED |
| T28-0989 | Inspect — Scheduled maintenance. | NOT_TESTED |
| T28-0990 | Inspect — Retention jobs. | NOT_TESTED |
| T28-0991 | Inspect — CMS updates. | NOT_TESTED |
| T28-0992 | Inspect — Administrative operations. | NOT_TESTED |
| T28-0993 | Inspect — Relationship termination. | NOT_TESTED |
| T28-0994 | Inspect — Account closure. | NOT_TESTED |
| T28-0995 | Inspect — Membership changes. | NOT_TESTED |
| T28-0996 | Inspect — Media cleanup. | NOT_TESTED |
| T28-0997 | Inspect — Cascading foreign keys. | NOT_TESTED |
| T28-0999 | Identify unrestricted DELETE, unsafe CASCADE, destructive replacement, stale writes, incomplete transactions and inappropriate upserts. | NOT_TESTED |
| T29-1032 | Then — Edit the program. | PARTIAL_IMPLEMENTATION |
| T29-1033 | Then — Publish a new version. | PARTIAL_IMPLEMENTATION |
| T29-1034 | Then — Reassign. | PARTIAL_IMPLEMENTATION |
| T29-1035 | Then — Archive. | PARTIAL_IMPLEMENTATION |
| T29-1036 | Then — Edit the exercise library. | PARTIAL_IMPLEMENTATION |
| T29-1037 | Then — Change membership. | PARTIAL_IMPLEMENTATION |
| T29-1038 | Then — Freeze. | PARTIAL_IMPLEMENTATION |
| T29-1039 | Then — Renew. | PARTIAL_IMPLEMENTATION |
| T29-1040 | Then — Cancel. | PARTIAL_IMPLEMENTATION |
| T29-1041 | Then — Close authorized relationships where appropriate. | PARTIAL_IMPLEMENTATION |
| T29-1043 | Verify old workout values and historical snapshots remain correct. | PARTIAL_IMPLEMENTATION |
| T29-1045 | Verify new workouts use intended versions. | PARTIAL_IMPLEMENTATION |
| T29-1047 | Verify completed and partial workouts remain accessible where authorized. | PARTIAL_IMPLEMENTATION |
| T29-1049 | Verify program and exercise deletion cannot silently damage historical records. | PARTIAL_IMPLEMENTATION |
| T29-1051 | Test through actual browser workflows and independent SQL assertions. | PARTIAL_IMPLEMENTATION |
| T30-1055 | Inspect all critical write paths. | NOT_TESTED |
| T30-1057 | Require appropriate atomicity, revision checks, locking and stable operation identities. | PARTIAL_IMPLEMENTATION |
| T30-1061 | Cover — Program publication. | PARTIAL_IMPLEMENTATION |
| T30-1062 | Cover — Assignment. | PARTIAL_IMPLEMENTATION |
| T30-1063 | Cover — Workout completion. | PARTIAL_IMPLEMENTATION |
| T30-1064 | Cover — Set recording. | PARTIAL_IMPLEMENTATION |
| T30-1065 | Cover — Payments. | PARTIAL_IMPLEMENTATION |
| T30-1066 | Cover — Refunds. | PARTIAL_IMPLEMENTATION |
| T30-1067 | Cover — Ledger reversals. | PARTIAL_IMPLEMENTATION |
| T30-1068 | Cover — Booking. | NOT_TESTED |
| T30-1069 | Cover — Capacity. | NOT_TESTED |
| T30-1070 | Cover — Membership renewal. | NOT_TESTED |
| T30-1071 | Cover — Session credit consumption. | NOT_TESTED |
| T30-1072 | Cover — Media reservations. | PARTIAL_IMPLEMENTATION |
| T30-1073 | Cover — Check-ins. | NOT_TESTED |
| T30-1074 | Cover — Consent changes. | NOT_TESTED |
| T30-1075 | Cover — Email token issuance. | NOT_TESTED |
| T30-1076 | Cover — Export generation. | PARTIAL_IMPLEMENTATION |
| T30-1078 | Test multiple independent database connections and actual authenticated users. | PARTIAL_IMPLEMENTATION |
| T30-1080 | Include stale writes, duplicate requests, conflicting requests, out-of-order operations and retries after ambiguous responses. | PARTIAL_IMPLEMENTATION |
| T30-1082 | Do not label sequential stale-revision checks a comprehensive concurrency workload test. | NOT_TESTED |
| T31-1086 | Implement isolated deterministic failure simulations. | PARTIAL_IMPLEMENTATION |
| T31-1090 | Cover — Application process termination. | PARTIAL_IMPLEMENTATION |
| T31-1091 | Cover — Database connection interruption. | PARTIAL_IMPLEMENTATION |
| T31-1092 | Cover — Temporary database unavailability. | PARTIAL_IMPLEMENTATION |
| T31-1093 | Cover — Timeout before commit. | PARTIAL_IMPLEMENTATION |
| T31-1094 | Cover — Lost response after commit. | PARTIAL_IMPLEMENTATION |
| T31-1095 | Cover — Worker termination. | PARTIAL_IMPLEMENTATION |
| T31-1096 | Cover — Duplicate delivery. | PARTIAL_IMPLEMENTATION |
| T31-1097 | Cover — Deadlock and rollback. | PARTIAL_IMPLEMENTATION |
| T31-1098 | Cover — Storage interruption. | PARTIAL_IMPLEMENTATION |
| T31-1099 | Cover — Partial upload. | PARTIAL_IMPLEMENTATION |
| T31-1100 | Cover — Export failure. | PARTIAL_IMPLEMENTATION |
| T31-1101 | Cover — Queue backlog. | PARTIAL_IMPLEMENTATION |
| T31-1102 | Cover — Expired leases. | PARTIAL_IMPLEMENTATION |
| T31-1103 | Cover — Rate limiting. | PARTIAL_IMPLEMENTATION |
| T31-1104 | Cover — Memory pressure. | NOT_TESTED |
| T31-1105 | Cover — Failed migration. | PARTIAL_IMPLEMENTATION |
| T31-1106 | Cover — Failed deployment. | PARTIAL_IMPLEMENTATION |
| T31-1107 | Cover — Rollback. | PARTIAL_IMPLEMENTATION |
| T31-1108 | Cover — Mixed application versions. | PARTIAL_IMPLEMENTATION |
| T31-1110 | Verify correct user-visible errors, recovery, authorization, data integrity and resource cleanup. | NOT_TESTED |
| T31-1112 | Do not run these tests on production. | PARTIAL_IMPLEMENTATION |
| T32-1124 | Include — Counts by entity. | PARTIAL_IMPLEMENTATION |
| T32-1125 | Include — Stable identifiers. | PARTIAL_IMPLEMENTATION |
| T32-1126 | Include — Historical versions. | PARTIAL_IMPLEMENTATION |
| T32-1127 | Include — Workout and set values. | PARTIAL_IMPLEMENTATION |
| T32-1128 | Include — Membership balances. | NOT_TESTED |
| T32-1129 | Include — Booking capacity. | NOT_TESTED |
| T32-1130 | Include — Financial ledger totals. | PARTIAL_IMPLEMENTATION |
| T32-1131 | Include — Media object and metadata consistency. | NOT_TESTED |
| T32-1132 | Include — Consent and audit state. | NOT_TESTED |
| T32-1133 | Include — Referential integrity. | NOT_TESTED |
| T32-1134 | Include — Deterministic checksums where appropriate. | PARTIAL_IMPLEMENTATION |
| T32-1138 | Use property-based and randomized reproducible operation sequences for critical state machines. | PARTIAL_IMPLEMENTATION |
| T32-1142 | Do not rely on HTTP 200 or success banners. | PARTIAL_IMPLEMENTATION |
| T33-1152 | Test — Empty database. | PARTIAL_IMPLEMENTATION |
| T33-1153 | Test — Previous supported schema. | PARTIAL_IMPLEMENTATION |
| T33-1154 | Test — Populated synthetic database. | PARTIAL_IMPLEMENTATION |
| T33-1155 | Test — Large accumulated historical dataset. | PARTIAL_IMPLEMENTATION |
| T33-1156 | Test — Interrupted migrations. | PARTIAL_IMPLEMENTATION |
| T33-1157 | Test — Repeated execution where applicable. | PARTIAL_IMPLEMENTATION |
| T33-1158 | Test — Concurrent activity. | PARTIAL_IMPLEMENTATION |
| T33-1159 | Test — Application version compatibility. | PARTIAL_IMPLEMENTATION |
| T33-1160 | Test — Rollback compatibility. | PARTIAL_IMPLEMENTATION |
| T33-1166 | Do not modify historical applied migrations unsafely. | PARTIAL_IMPLEMENTATION |
| T33-1168 | Use new corrective migrations. | PARTIAL_IMPLEMENTATION |
| T33-1170 | Verify exact historical data preservation, grants, constraints and schema integrity. | PARTIAL_IMPLEMENTATION |
| T34-1176 | Refresh actual live configuration through authorized read-only access. | NOT_TESTED |
| T34-1180 | Verify — Backup schedule. | NOT_TESTED |
| T34-1181 | Verify — Retention. | NOT_TESTED |
| T34-1182 | Verify — Available recovery points. | NOT_TESTED |
| T34-1183 | Verify — Encryption. | NOT_TESTED |
| T34-1184 | Verify — Access controls. | NOT_TESTED |
| T34-1185 | Verify — PITR availability. | NOT_TESTED |
| T34-1186 | Verify — GCS versioning/recovery. | NOT_TESTED |
| T34-1187 | Verify — Secret and configuration recovery. | NOT_TESTED |
| T34-1191 | Perform actual isolated restore drills where authorized. | PARTIAL_IMPLEMENTATION |
| T34-1193 | Measure RPO and RTO. | NOT_TESTED |
| T34-1195 | Verify restored training, workout, membership, financial and media state. | PARTIAL_IMPLEMENTATION |
| T34-1201 | Proposed managed recovery objective where supported — RPO <= 5 minutes. | NOT_TESTED |
| T34-1202 | Proposed managed recovery objective where supported — RTO <= 60 minutes for representative current workload. | NOT_TESTED |
| T34-1204 | Distinguish ordinary committed-write durability from infrastructure disaster recovery. | NOT_TESTED |
| T34-1206 | Do not claim zero disaster-related loss with daily backups only. | NOT_TESTED |
| T34-1212 | Never restore over production. | NOT_TESTED |
| T35-1218 | Verify all original and updated landing requirements. | PARTIAL_IMPLEMENTATION |
| T35-1222 | Cover — Authentic hero. | PARTIAL_IMPLEMENTATION |
| T35-1223 | Cover — Initial CTA. | PARTIAL_IMPLEMENTATION |
| T35-1224 | Cover — Three myths. | PARTIAL_IMPLEMENTATION |
| T35-1225 | Cover — Biography. | PARTIAL_IMPLEMENTATION |
| T35-1226 | Cover — ONLINE, PRIVATE and SHARED cards. | PARTIAL_IMPLEMENTATION |
| T35-1227 | Cover — Dedicated online page. | PARTIAL_IMPLEMENTATION |
| T35-1228 | Cover — BASIC/PREMIUM comparison. | PARTIAL_IMPLEMENTATION |
| T35-1229 | Cover — Flip animations. | PARTIAL_IMPLEMENTATION |
| T35-1230 | Cover — Contextual WhatsApp. | PARTIAL_IMPLEMENTATION |
| T35-1231 | Cover — Suitability section. | PARTIAL_IMPLEMENTATION |
| T35-1232 | Cover — Questionnaire. | PARTIAL_IMPLEMENTATION |
| T35-1233 | Cover — Nine FAQ questions. | PARTIAL_IMPLEMENTATION |
| T35-1234 | Cover — Quick-question input. | PARTIAL_IMPLEMENTATION |
| T35-1235 | Cover — Closing CTA. | PARTIAL_IMPLEMENTATION |
| T35-1236 | Cover — Inclusive Hebrew. | PARTIAL_IMPLEMENTATION |
| T35-1237 | Cover — Responsive behavior. | PARTIAL_IMPLEMENTATION |
| T35-1238 | Cover — Metadata. | NOT_TESTED |
| T35-1239 | Cover — Approved visual assets. | PARTIAL_IMPLEMENTATION |
| T35-1240 | Cover — Versioned CMS editing, publication and rollback. | PARTIAL_IMPLEMENTATION |
| T35-1242 | Preserve the approved SHARED tile adaptation. | PARTIAL_IMPLEMENTATION |
| T35-1244 | Do not invent testimonials or photographs. | PARTIAL_IMPLEMENTATION |
| T35-1246 | Compare actual rendered screenshots with authoritative visual references. | PARTIAL_IMPLEMENTATION |
| T36-1252 | Complete and verify — Unified login. | PARTIAL_IMPLEMENTATION |
| T36-1253 | Complete and verify — Trainee-only self-registration. | PARTIAL_IMPLEMENTATION |
| T36-1254 | Complete and verify — Invitations. | PARTIAL_IMPLEMENTATION |
| T36-1255 | Complete and verify — Email ownership verification. | PARTIAL_IMPLEMENTATION |
| T36-1256 | Complete and verify — Account activation. | PARTIAL_IMPLEMENTATION |
| T36-1257 | Complete and verify — Temporary password replacement. | PARTIAL_IMPLEMENTATION |
| T36-1258 | Complete and verify — Password recovery. | PARTIAL_IMPLEMENTATION |
| T36-1259 | Complete and verify — MFA. | PARTIAL_IMPLEMENTATION |
| T36-1260 | Complete and verify — Email change. | PARTIAL_IMPLEMENTATION |
| T36-1261 | Complete and verify — Profile editing. | NOT_TESTED |
| T36-1262 | Complete and verify — Session and device revocation. | PARTIAL_IMPLEMENTATION |
| T36-1263 | Complete and verify — Role isolation. | PARTIAL_IMPLEMENTATION |
| T36-1264 | Complete and verify — Entitlement enforcement. | NOT_TESTED |
| T36-1265 | Complete and verify — Inactive-account experience. | NOT_TESTED |
| T36-1266 | Complete and verify — Account closure. | NOT_TESTED |
| T36-1267 | Complete and verify — Privacy access. | PARTIAL_IMPLEMENTATION |
| T36-1269 | Preserve Or's existing account. | NOT_TESTED |
| T36-1271 | Compare onboarding A–F against original questionnaire sources. | PARTIAL_IMPLEMENTATION |
| T36-1273 | Verify all fields, choices, optional/required status, professional approvals, health declaration, conditional medical certificate, versioned terms, consent, signatures and dates. | PARTIAL_IMPLEMENTATION |
| T36-1275 | Verify membership-specific welcome and guided walkthrough. | PARTIAL_IMPLEMENTATION |
| T36-1277 | Keep public registration closed until real email delivery and necessary approvals. | NOT_TESTED |
| T37-1285 | Coach — Dashboard. | PARTIAL_IMPLEMENTATION |
| T37-1286 | Coach — Clickable KPIs. | PARTIAL_IMPLEMENTATION |
| T37-1287 | Coach — Attention queue. | PARTIAL_IMPLEMENTATION |
| T37-1288 | Coach — Weekly activity matrix. | PARTIAL_IMPLEMENTATION |
| T37-1289 | Coach — Customer management. | PARTIAL_IMPLEMENTATION |
| T37-1290 | Coach — Follow-ups. | PARTIAL_IMPLEMENTATION |
| T37-1291 | Coach — Program creation. | PARTIAL_IMPLEMENTATION |
| T37-1292 | Coach — Exercise library. | PARTIAL_IMPLEMENTATION |
| T37-1293 | Coach — Program assignment. | PARTIAL_IMPLEMENTATION |
| T37-1294 | Coach — Training history. | PARTIAL_IMPLEMENTATION |
| T37-1295 | Coach — Measurements. | PARTIAL_IMPLEMENTATION |
| T37-1296 | Coach — Progress photos. | NOT_TESTED |
| T37-1297 | Coach — Check-ins. | PARTIAL_IMPLEMENTATION |
| T37-1298 | Coach — Calendar. | PARTIAL_IMPLEMENTATION |
| T37-1299 | Coach — Chat. | PARTIAL_IMPLEMENTATION |
| T37-1300 | Coach — Membership management. | PARTIAL_IMPLEMENTATION |
| T37-1301 | Coach — Financial reporting. | PARTIAL_IMPLEMENTATION |
| T37-1302 | Coach — XLSX exports. | PARTIAL_IMPLEMENTATION |
| T37-1303 | Coach — Business administration. | PARTIAL_IMPLEMENTATION |
| T37-1307 | Trainee — Account. | PARTIAL_IMPLEMENTATION |
| T37-1308 | Trainee — Onboarding. | PARTIAL_IMPLEMENTATION |
| T37-1309 | Trainee — Weekly training overview. | PARTIAL_IMPLEMENTATION |
| T37-1310 | Trainee — Assigned workouts. | PARTIAL_IMPLEMENTATION |
| T37-1311 | Trainee — Historical values. | PARTIAL_IMPLEMENTATION |
| T37-1312 | Trainee — Per-set weight and reps. | PARTIAL_IMPLEMENTATION |
| T37-1313 | Trainee — Alternatives. | PARTIAL_IMPLEMENTATION |
| T37-1314 | Trainee — Bonus exercises. | PARTIAL_IMPLEMENTATION |
| T37-1315 | Trainee — Persistent timer. | PARTIAL_IMPLEMENTATION |
| T37-1316 | Trainee — Partial completion. | PARTIAL_IMPLEMENTATION |
| T37-1317 | Trainee — Offline/reconnect. | PARTIAL_IMPLEMENTATION |
| T37-1318 | Trainee — Progress charts. | NOT_TESTED |
| T37-1319 | Trainee — Measurements. | PARTIAL_IMPLEMENTATION |
| T37-1320 | Trainee — Monthly photos. | PARTIAL_IMPLEMENTATION |
| T37-1321 | Trainee — Technique videos. | NOT_TESTED |
| T37-1322 | Trainee — Weekly and monthly check-ins. | PARTIAL_IMPLEMENTATION |
| T37-1323 | Trainee — Habits and protein goals. | NOT_TESTED |
| T37-1324 | Trainee — Chat. | PARTIAL_IMPLEMENTATION |
| T37-1325 | Trainee — Calendar. | PARTIAL_IMPLEMENTATION |
| T37-1326 | Trainee — Booking. | NOT_TESTED |
| T37-1327 | Trainee — Membership upgrade request. | PARTIAL_IMPLEMENTATION |
| T37-1328 | Trainee — Account settings. | PARTIAL_IMPLEMENTATION |
| T37-1330 | Verify all four membership types and entitlement boundaries. | PARTIAL_IMPLEMENTATION |
| T37-1332 | Run integrated coach-to-trainee-to-coach workflows with actual persisted data. | PARTIAL_IMPLEMENTATION |
| T38-1338 | Verify the authoritative updated terms, subject to approved legal/business activation — More than 48 hours' notice for relevant personal-session cancellation. | PARTIAL_IMPLEMENTATION |
| T38-1339 | Verify the authoritative updated terms, subject to approved legal/business activation — Correct treatment at and below 48 hours. | PARTIAL_IMPLEMENTATION |
| T38-1340 | Verify the authoritative updated terms, subject to approved legal/business activation — Coach cancellation preserves credit. | PARTIAL_IMPLEMENTATION |
| T38-1341 | Verify the authoritative updated terms, subject to approved legal/business activation — Three-month package freeze limit of seven days. | PARTIAL_IMPLEMENTATION |
| T38-1342 | Verify the authoritative updated terms, subject to approved legal/business activation — Six-month package freeze limit of fourteen days. | PARTIAL_IMPLEMENTATION |
| T38-1343 | Verify the authoritative updated terms, subject to approved legal/business activation — Fourteen business days before renewal for termination. | PARTIAL_IMPLEMENTATION |
| T38-1344 | Verify the authoritative updated terms, subject to approved legal/business activation — Correct Israel timezone, holidays and business-day calculation. | PARTIAL_IMPLEMENTATION |
| T38-1346 | Test exact boundaries, concurrency, effective dates and historical policy snapshots. | PARTIAL_IMPLEMENTATION |
| T38-1348 | Do not retroactively rewrite signed terms. | PARTIAL_IMPLEMENTATION |
| T38-1350 | Keep unapproved policies inactive. | PARTIAL_IMPLEMENTATION |
| T39-1354 | Verify A01–A10, B10 and O17. | PARTIAL_IMPLEMENTATION |
| T39-1362 | Verify — Consent. | PARTIAL_IMPLEMENTATION |
| T39-1363 | Verify — Eligibility. | PARTIAL_IMPLEMENTATION |
| T39-1364 | Verify — Exact aggregate preview. | PARTIAL_IMPLEMENTATION |
| T39-1365 | Verify — Small-group suppression. | PARTIAL_IMPLEMENTATION |
| T39-1366 | Verify — Field allowlists. | PARTIAL_IMPLEMENTATION |
| T39-1367 | Verify — Report history. | PARTIAL_IMPLEMENTATION |
| T39-1368 | Verify — Delivery state. | PARTIAL_IMPLEMENTATION |
| T39-1369 | Verify — Retry. | PARTIAL_IMPLEMENTATION |
| T39-1370 | Verify — Kill switch. | PARTIAL_IMPLEMENTATION |
| T39-1371 | Verify — Withdrawal. | PARTIAL_IMPLEMENTATION |
| T39-1372 | Verify — Queued-work revocation. | PARTIAL_IMPLEMENTATION |
| T39-1373 | Verify — Receiver contract. | PARTIAL_IMPLEMENTATION |
| T39-1374 | Verify — Failure isolation. | PARTIAL_IMPLEMENTATION |
| T39-1375 | Verify — Bounded large-scale processing. | NOT_TESTED |
| T39-1379 | Never transmit raw health, financial, personal, message or individual coaching history to Engineering-OS or other research systems. | PARTIAL_IMPLEMENTATION |
| T40-1407 | Required — Discover all relevant production routes. | VERIFIED_COMPLETE |
| T40-1408 | Required — Authenticate isolated synthetic coach and trainee accounts. | VERIFIED_COMPLETE |
| T40-1409 | Required — Audit every applicable screen. | PARTIAL_IMPLEMENTATION |
| T40-1410 | Required — Audit significant interactive states. | PARTIAL_IMPLEMENTATION |
| T40-1411 | Required — Verify dynamic content. | PARTIAL_IMPLEMENTATION |
| T40-1412 | Required — Resolve all applicable accessibility violations. | PARTIAL_IMPLEMENTATION |
| T40-1413 | Required — Document genuine false positives or inapplicable criteria individually. | PARTIAL_IMPLEMENTATION |
| T40-1414 | Required — Do not globally ignore lower-impact violations. | VERIFIED_COMPLETE |
| T40-1415 | Required — Do not claim conformance based solely on automated scans. | PARTIAL_IMPLEMENTATION |
| T41-1419 | Inspect current authoritative Israeli legal and technical requirements using official government and Standards Institution sources. | PARTIAL_IMPLEMENTATION |
| T41-1423 | Map — Equal Rights for Persons with Disabilities legislation. | PARTIAL_IMPLEMENTATION |
| T41-1424 | Map — Applicable Accessibility Adjustments to Services Regulations. | PARTIAL_IMPLEMENTATION |
| T41-1425 | Map — Regulation 35 and related applicable provisions. | PARTIAL_IMPLEMENTATION |
| T41-1426 | Map — SI 5568 Part 1. | PARTIAL_IMPLEMENTATION |
| T41-1427 | Map — SI 5568 Part 2 where applicable to digital documents. | PARTIAL_IMPLEMENTATION |
| T41-1428 | Map — Current applicable revisions. | PARTIAL_IMPLEMENTATION |
| T41-1429 | Map — Accessibility statement and contact obligations. | PARTIAL_IMPLEMENTATION |
| T41-1430 | Map — Applicable digital-service and media requirements. | PARTIAL_IMPLEMENTATION |
| T41-1432 | Do not assume an exemption. | PARTIAL_IMPLEMENTATION |
| T41-1434 | Use WCAG 2.2 AA as an additional engineering target. | PARTIAL_IMPLEMENTATION |
| T41-1436 | Distinguish Israeli legal requirements from the additional WCAG target. | PARTIAL_IMPLEMENTATION |
| T41-1438 | Do not claim legal or professional certification without the required evidence. | PARTIAL_IMPLEMENTATION |
| T42-1442 | Test every relevant public, coach and trainee route, including loading, empty, error, offline, modal, confirmation, permission and success states. | PARTIAL_IMPLEMENTATION |
| T42-1446 | Verify — Keyboard navigation. | PARTIAL_IMPLEMENTATION |
| T42-1447 | Verify — Focus order and visibility. | PARTIAL_IMPLEMENTATION |
| T42-1448 | Verify — Skip links. | PARTIAL_IMPLEMENTATION |
| T42-1449 | Verify — Focus restoration. | PARTIAL_IMPLEMENTATION |
| T42-1450 | Verify — Accessible names. | PARTIAL_IMPLEMENTATION |
| T42-1451 | Verify — Semantic structure. | PARTIAL_IMPLEMENTATION |
| T42-1452 | Verify — Form labels and errors. | PARTIAL_IMPLEMENTATION |
| T42-1453 | Verify — Screen-reader announcements. | NOT_TESTED |
| T42-1454 | Verify — Contrast. | PARTIAL_IMPLEMENTATION |
| T42-1455 | Verify — Non-color status communication. | NOT_TESTED |
| T42-1456 | Verify — Zoom and reflow. | PARTIAL_IMPLEMENTATION |
| T42-1457 | Verify — Hebrew RTL and bidi. | PARTIAL_IMPLEMENTATION |
| T42-1458 | Verify — Touch targets. | PARTIAL_IMPLEMENTATION |
| T42-1459 | Verify — Reduced motion. | PARTIAL_IMPLEMENTATION |
| T42-1460 | Verify — Animation controls. | PARTIAL_IMPLEMENTATION |
| T42-1461 | Verify — Carousels and flip cards. | PARTIAL_IMPLEMENTATION |
| T42-1462 | Verify — Authentication. | PARTIAL_IMPLEMENTATION |
| T42-1463 | Verify — Calendars. | PARTIAL_IMPLEMENTATION |
| T42-1464 | Verify — Booking interfaces. | NOT_TESTED |
| T42-1465 | Verify — Workout timer. | NOT_TESTED |
| T42-1466 | Verify — Charts and alternative data tables. | NOT_TESTED |
| T42-1467 | Verify — Financial tables. | PARTIAL_IMPLEMENTATION |
| T42-1468 | Verify — Progress photos. | NOT_TESTED |
| T42-1469 | Verify — Video controls and applicable captions. | NOT_TESTED |
| T42-1470 | Verify — Digital documents. | PARTIAL_IMPLEMENTATION |
| T42-1476 | Include 200% text resizing and applicable 400% reflow behavior. | PARTIAL_IMPLEMENTATION |
| T42-1478 | Use NVDA, VoiceOver and TalkBack where actually available. | NOT_TESTED |
| T42-1480 | Distinguish real manual tests from simulations. | PARTIAL_IMPLEMENTATION |
| T43-1488 | Prepare or complete the accessibility statement and accessible contact mechanism. | PARTIAL_IMPLEMENTATION |
| T43-1490 | Use only approved accurate contact information. | PARTIAL_IMPLEMENTATION |
| T43-1492 | Do not invent accessibility coordinator details. | PARTIAL_IMPLEMENTATION |
| T43-1494 | Record actual adjustments and genuine limitations. | PARTIAL_IMPLEMENTATION |
| T43-1496 | Include ongoing regression checks in CI/CD. | PARTIAL_IMPLEMENTATION |
| T43-1498 | Produce a criterion-by-criterion accessibility matrix. | PARTIAL_IMPLEMENTATION |
| T44-1504 | Preserve approved visual language — #F5F5F5 | NOT_TESTED |
| T44-1505 | Preserve approved visual language — #222222 | NOT_TESTED |
| T44-1506 | Preserve approved visual language — #DCE8F8 | NOT_TESTED |
| T44-1507 | Preserve approved visual language — #D8E95E | NOT_TESTED |
| T44-1508 | Preserve approved visual language — #1A1A1A | NOT_TESTED |
| T44-1509 | Preserve approved visual language — Heebo | PARTIAL_IMPLEMENTATION |
| T44-1510 | Preserve approved visual language — Inter | PARTIAL_IMPLEMENTATION |
| T44-1514 | Use authoritative later decisions. | PARTIAL_IMPLEMENTATION |
| T44-1516 | Do not unnecessarily redesign the application. | PARTIAL_IMPLEMENTATION |
| T44-1518 | Verify current responsive behavior, typography, visual hierarchy, navigation, animation and microinteractions. | PARTIAL_IMPLEMENTATION |
| T44-1520 | Perform fresh screenshot comparisons on the final implementation. | PARTIAL_IMPLEMENTATION |
| T44-1522 | Verify real-device and Instagram WebView behavior where available. | NOT_TESTED |
| T44-1524 | Do not use outdated screenshots or AI-generated scores as complete acceptance evidence. | PARTIAL_IMPLEMENTATION |
| T45-1530 | Refresh all Claude findings and security PRs. | PARTIAL_IMPLEMENTATION |
| T45-1534 | Verify no authorization regressions from new owner customer APIs or service-role Product Intelligence calls. | NOT_TESTED |
| T45-1538 | Inspect — Runtime role grants. | PARTIAL_IMPLEMENTATION |
| T45-1539 | Inspect — SECURITY DEFINER functions. | PARTIAL_IMPLEMENTATION |
| T45-1540 | Inspect — New RPC grants. | PARTIAL_IMPLEMENTATION |
| T45-1541 | Inspect — Default PUBLIC execution. | PARTIAL_IMPLEMENTATION |
| T45-1542 | Inspect — RLS. | PARTIAL_IMPLEMENTATION |
| T45-1543 | Inspect — Cross-account access. | PARTIAL_IMPLEMENTATION |
| T45-1544 | Inspect — Cross-role access. | PARTIAL_IMPLEMENTATION |
| T45-1545 | Inspect — IDOR. | PARTIAL_IMPLEMENTATION |
| T45-1546 | Inspect — Session handling. | PARTIAL_IMPLEMENTATION |
| T45-1547 | Inspect — CSRF. | PARTIAL_IMPLEMENTATION |
| T45-1548 | Inspect — MFA. | NOT_TESTED |
| T45-1549 | Inspect — Authentication abuse. | NOT_TESTED |
| T45-1550 | Inspect — Rate limiting. | NOT_TESTED |
| T45-1551 | Inspect — Secret handling. | PARTIAL_IMPLEMENTATION |
| T45-1552 | Inspect — Export privacy. | PARTIAL_IMPLEMENTATION |
| T45-1553 | Inspect — Cache isolation. | PARTIAL_IMPLEMENTATION |
| T45-1554 | Inspect — Media authorization. | PARTIAL_IMPLEMENTATION |
| T45-1555 | Inspect — Data deletion. | PARTIAL_IMPLEMENTATION |
| T45-1556 | Inspect — Dependency and container security. | PARTIAL_IMPLEMENTATION |
| T45-1560 | Verify Docker base-image digest pinning. | VERIFIED_COMPLETE |
| T45-1562 | Verify GitHub Action commit pinning. | VERIFIED_COMPLETE |
| T45-1566 | Assess residual risk independently. | PARTIAL_IMPLEMENTATION |
| T45-1568 | Prefer actual least-privilege job separation where feasible. | PARTIAL_IMPLEMENTATION |
| T45-1570 | Resolve all mandatory critical/high findings. | NOT_TESTED |
| T45-1572 | Verify CodeQL licensing and use appropriate authorized alternatives if needed. | PARTIAL_IMPLEMENTATION |
| T45-1574 | Preserve autonomous routine releases while establishing stronger controls for sensitive migrations, IAM and destructive operations. | PARTIAL_IMPLEMENTATION |
| T45-1576 | Do not mark SECURITY_COMPLETE while mandatory security findings remain open. | PARTIAL_IMPLEMENTATION |
| T46-1580 | Refresh actual GCP Scheduler state. | NOT_TESTED |
| T46-1584 | Implement or verify — Email outbox. | PARTIAL_IMPLEMENTATION |
| T46-1585 | Implement or verify — Measurement reminders. | PARTIAL_IMPLEMENTATION |
| T46-1586 | Implement or verify — Follow-ups. | PARTIAL_IMPLEMENTATION |
| T46-1587 | Implement or verify — Check-ins. | PARTIAL_IMPLEMENTATION |
| T46-1588 | Implement or verify — Retention. | PARTIAL_IMPLEMENTATION |
| T46-1589 | Implement or verify — Media reconciliation. | PARTIAL_IMPLEMENTATION |
| T46-1590 | Implement or verify — Export cleanup. | PARTIAL_IMPLEMENTATION |
| T46-1591 | Implement or verify — Approved aggregate processing. | PARTIAL_IMPLEMENTATION |
| T46-1595 | Test — Duplicate invocation. | PARTIAL_IMPLEMENTATION |
| T46-1596 | Test — Missed execution. | PARTIAL_IMPLEMENTATION |
| T46-1597 | Test — Delayed execution. | PARTIAL_IMPLEMENTATION |
| T46-1598 | Test — Leases. | PARTIAL_IMPLEMENTATION |
| T46-1599 | Test — Worker crashes. | PARTIAL_IMPLEMENTATION |
| T46-1600 | Test — Backoff. | PARTIAL_IMPLEMENTATION |
| T46-1601 | Test — Retry. | PARTIAL_IMPLEMENTATION |
| T46-1602 | Test — Backlog. | PARTIAL_IMPLEMENTATION |
| T46-1603 | Test — Bounded processing. | PARTIAL_IMPLEMENTATION |
| T46-1604 | Test — Idempotency. | PARTIAL_IMPLEMENTATION |
| T46-1605 | Test — Timezone. | PARTIAL_IMPLEMENTATION |
| T46-1606 | Test — DST. | PARTIAL_IMPLEMENTATION |
| T46-1607 | Test — Quiet hours. | PARTIAL_IMPLEMENTATION |
| T47-1619 | Cover — Availability. | NOT_TESTED |
| T47-1620 | Cover — Latency. | NOT_TESTED |
| T47-1621 | Cover — Errors. | NOT_TESTED |
| T47-1622 | Cover — Resource saturation. | NOT_TESTED |
| T47-1623 | Cover — Database connections. | PARTIAL_IMPLEMENTATION |
| T47-1624 | Cover — Lock waits. | PARTIAL_IMPLEMENTATION |
| T47-1625 | Cover — Storage. | NOT_TESTED |
| T47-1626 | Cover — Queue depth. | PARTIAL_IMPLEMENTATION |
| T47-1627 | Cover — Oldest job age. | PARTIAL_IMPLEMENTATION |
| T47-1628 | Cover — Scheduler freshness. | PARTIAL_IMPLEMENTATION |
| T47-1629 | Cover — Email backlog. | PARTIAL_IMPLEMENTATION |
| T47-1630 | Cover — Worker failures. | PARTIAL_IMPLEMENTATION |
| T47-1631 | Cover — Export failures. | PARTIAL_IMPLEMENTATION |
| T47-1632 | Cover — Media failures. | PARTIAL_IMPLEMENTATION |
| T47-1633 | Cover — Backup status. | PARTIAL_IMPLEMENTATION |
| T47-1634 | Cover — Data integrity indicators. | PARTIAL_IMPLEMENTATION |
| T47-1635 | Cover — Cost and quota. | PARTIAL_IMPLEMENTATION |
| T47-1637 | Use redacted structured logs. | PARTIAL_IMPLEMENTATION |
| T47-1639 | Do not expose personal or medical information. | PARTIAL_IMPLEMENTATION |
| T47-1643 | Verify controlled alert delivery and recovery. | PARTIAL_IMPLEMENTATION |
| T47-1645 | Separate implemented monitoring from monitoring that is actually enabled and verified. | PARTIAL_IMPLEMENTATION |
| T48-1651 | Inspect failed GitHub Actions runs and verify the budget restriction. | NOT_TESTED |
| T48-1657 | If implementing a supported alternative qualification or release path, preserve — Exact source SHA. | NOT_TESTED |
| T48-1658 | If implementing a supported alternative qualification or release path, preserve — Immutable artifact identity. | NOT_TESTED |
| T48-1659 | If implementing a supported alternative qualification or release path, preserve — Build provenance. | NOT_TESTED |
| T48-1660 | If implementing a supported alternative qualification or release path, preserve — All mandatory test coverage. | NOT_TESTED |
| T48-1661 | If implementing a supported alternative qualification or release path, preserve — Security scanning. | NOT_TESTED |
| T48-1662 | If implementing a supported alternative qualification or release path, preserve — Accessibility. | NOT_TESTED |
| T48-1663 | If implementing a supported alternative qualification or release path, preserve — Migration safety. | NOT_TESTED |
| T48-1664 | If implementing a supported alternative qualification or release path, preserve — Integration tests. | NOT_TESTED |
| T48-1665 | If implementing a supported alternative qualification or release path, preserve — Candidate validation. | NOT_TESTED |
| T48-1666 | If implementing a supported alternative qualification or release path, preserve — Production promotion. | NOT_TESTED |
| T48-1667 | If implementing a supported alternative qualification or release path, preserve — Rollback. | NOT_TESTED |
| T48-1668 | If implementing a supported alternative qualification or release path, preserve — Auditability. | NOT_TESTED |
| T48-1670 | Do not bypass account billing limits, permissions or organization controls. | NOT_TESTED |
| T48-1672 | Do not enable new paid resources without authorization. | NOT_TESTED |
| T48-1676 | Do not claim the new code is live. | NOT_TESTED |
| T49-1680 | Preserve build-once, verify and promote the exact same immutable artifact. | PARTIAL_IMPLEMENTATION |
| T49-1686 | Verify — Caching. | NOT_TESTED |
| T49-1687 | Verify — Pinned environments. | PARTIAL_IMPLEMENTATION |
| T49-1688 | Verify — Parallelism. | NOT_TESTED |
| T49-1689 | Verify — Playwright sharding. | NOT_TESTED |
| T49-1690 | Verify — Serialized production mutations. | PARTIAL_IMPLEMENTATION |
| T49-1691 | Verify — Safe migrations. | PARTIAL_IMPLEMENTATION |
| T49-1692 | Verify — Stale-release prevention. | PARTIAL_IMPLEMENTATION |
| T49-1693 | Verify — Candidate no-traffic validation. | PARTIAL_IMPLEMENTATION |
| T49-1694 | Verify — Post-promotion checks. | PARTIAL_IMPLEMENTATION |
| T49-1695 | Verify — Rollback. | PARTIAL_IMPLEMENTATION |
| T49-1696 | Verify — Diagnostic artifacts. | PARTIAL_IMPLEMENTATION |
| T49-1700 | Targets where feasible — PR verification: 3–5 minutes. | NOT_TESTED |
| T49-1701 | Targets where feasible — Merge-to-live: 5–8 minutes. | NOT_TESTED |
| T49-1703 | Do not reduce required coverage to achieve these targets. | NOT_TESTED |
| T49-1705 | Separate routine tests from deep qualification, soak and large-dataset tests. | PARTIAL_IMPLEMENTATION |
| T49-1707 | Ensure required deep tests cannot be silently skipped for a release that depends on them. | PARTIAL_IMPLEMENTATION |
| T50-1713 | Verify future transferability of — GCP project. | NOT_TESTED |
| T50-1714 | Verify future transferability of — Cloud Run. | NOT_TESTED |
| T50-1715 | Verify future transferability of — Cloud SQL. | NOT_TESTED |
| T50-1716 | Verify future transferability of — GCS. | NOT_TESTED |
| T50-1717 | Verify future transferability of — Artifact Registry. | NOT_TESTED |
| T50-1718 | Verify future transferability of — Secret Manager. | NOT_TESTED |
| T50-1719 | Verify future transferability of — IAM. | NOT_TESTED |
| T50-1720 | Verify future transferability of — WIF. | NOT_TESTED |
| T50-1721 | Verify future transferability of — GitHub. | NOT_TESTED |
| T50-1722 | Verify future transferability of — Domain and DNS. | NOT_TESTED |
| T50-1723 | Verify future transferability of — Monitoring. | NOT_TESTED |
| T50-1724 | Verify future transferability of — Backups. | NOT_TESTED |
| T50-1725 | Verify future transferability of — Resend. | NOT_TESTED |
| T50-1729 | Prepare and, where authorized, verify an isolated alternative configuration. | NOT_TESTED |
| T50-1731 | Preserve existing accounts and data. | NOT_TESTED |
| T50-1733 | Do not execute actual ownership, billing or IAM transfer. | NOT_TESTED |
| T51-1737 | Prepare complete Hebrew review materials. | NOT_TESTED |
| T51-1741 | Cover — Privacy. | NOT_TESTED |
| T51-1742 | Cover — Website terms. | NOT_TESTED |
| T51-1743 | Cover — Application terms. | NOT_TESTED |
| T51-1744 | Cover — All membership terms. | NOT_TESTED |
| T51-1745 | Cover — Health declaration. | NOT_TESTED |
| T51-1746 | Cover — Medical-document workflow. | NOT_TESTED |
| T51-1747 | Cover — Photo consent. | NOT_TESTED |
| T51-1748 | Cover — Accessibility statement. | NOT_TESTED |
| T51-1749 | Cover — Cookies. | NOT_TESTED |
| T51-1750 | Cover — Retention. | NOT_TESTED |
| T51-1751 | Cover — Privacy rights. | NOT_TESTED |
| T51-1752 | Cover — Data processors. | NOT_TESTED |
| T51-1753 | Cover — International transfers. | NOT_TESTED |
| T51-1754 | Cover — Incident response. | NOT_TESTED |
| T51-1755 | Cover — Minors. | NOT_TESTED |
| T51-1756 | Cover — Marketing and research consent. | NOT_TESTED |
| T51-1757 | Cover — O01–O17 decisions. | NOT_TESTED |
| T51-1759 | Do not claim legal or professional approval. | NOT_TESTED |
| T51-1761 | Use synthetic approved fixtures to test all technical controls. | NOT_TESTED |
| T51-1763 | Do not use pending approval to conceal missing software functionality. | NOT_TESTED |
| T52-1771 | Required — EMAIL_PROVIDER=resend. | PARTIAL_IMPLEMENTATION |
| T52-1772 | Required — RESEND_API_KEY. | PARTIAL_IMPLEMENTATION |
| T52-1773 | Required — EMAIL_FROM. | PARTIAL_IMPLEMENTATION |
| T52-1774 | Required — RESEND_WEBHOOK_SECRET. | PARTIAL_IMPLEMENTATION |
| T52-1775 | Required — Secret Manager. | NOT_TESTED |
| T52-1776 | Required — Hebrew RTL HTML templates. | PARTIAL_IMPLEMENTATION |
| T52-1777 | Required — Plain-text templates. | PARTIAL_IMPLEMENTATION |
| T52-1778 | Required — All authentication email flows. | PARTIAL_IMPLEMENTATION |
| T52-1779 | Required — Secure signed webhooks. | PARTIAL_IMPLEMENTATION |
| T52-1780 | Required — Replay protection. | PARTIAL_IMPLEMENTATION |
| T52-1781 | Required — Out-of-order event handling. | PARTIAL_IMPLEMENTATION |
| T52-1782 | Required — Atomic outbox. | PARTIAL_IMPLEMENTATION |
| T52-1783 | Required — Idempotency. | PARTIAL_IMPLEMENTATION |
| T52-1784 | Required — Lease ownership. | PARTIAL_IMPLEMENTATION |
| T52-1785 | Required — Fencing. | PARTIAL_IMPLEMENTATION |
| T52-1786 | Required — Backoff. | PARTIAL_IMPLEMENTATION |
| T52-1787 | Required — Retry. | PARTIAL_IMPLEMENTATION |
| T52-1788 | Required — Dead-letter handling. | PARTIAL_IMPLEMENTATION |
| T52-1789 | Required — Crash recovery. | PARTIAL_IMPLEMENTATION |
| T52-1790 | Required — Monitoring. | NOT_TESTED |
| T52-1791 | Required — Activation runbook. | PARTIAL_IMPLEMENTATION |
| T52-1793 | Test controlled synthetic mail bursts. | VERIFIED_COMPLETE |
| T52-1795 | Never send load-test emails to real recipients. | NOT_TESTED |
| T52-1801 | Do not ask Or to open her Resend account until all independently achievable engineering work is completed. | NOT_TESTED |
| T52-1803 | Keep public registration closed. | NOT_TESTED |
