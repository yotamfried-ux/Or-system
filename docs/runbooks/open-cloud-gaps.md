# Open gaps

Everything still open in OR-system, updated 2026-12-30 (added [C1](#asked-for-by-the-coach-not-built-yet), RPE on the main screen of a program). Live commit when written: `365fa93` (`production-ops` → `status`, run 51843465610 on 2026-12-25, confirmed it, and that `or-email-delivery` is `PAUSED`). The rows of the cloud table were otherwise last read on 2026-12-22 (run 51149837323) after the work in the [findings report](../evidence/cloud-gaps-findings.md). Items marked "report" come from that report and were not read again. Policies that nobody has written yet are listed under [policies not written yet](#policies-not-written-yet).

**With cloud permissions, work on 1, 4, 7, 8 and 10, in that order.** The [ready prompt](../handoff/cloud-gaps-agent-prompt.md) has the steps and what counts as proof. The other open items need a person and are listed below the cloud table.

## Cloud

| # | Gap | State | What is left |
|---|---|---|---|
| 1 | Scheduled jobs | **Closed (2026-12-28).** All six jobs are `ENABLED`. `or-email-delivery` was resumed on 2026-12-27T15:50Z; `production-ops` run `52289556384` (2026-12-28T11:55Z) shows `email_delivery` `succeeded` (`00:00:02`), 4 delivered emails, 0 queued, 0 failed. | |
| 2 | Point-in-time recovery | **Closed.** On, seven days of logs. | |
| 3 | On-demand backup during deployment | **Closed.** Deployment 51006101889 created one before its migrations. | |
| 4 | Restore drill | **Closed (2026-12-27).** Run `52133130653` cloned to `or-drill-52133130653-1` at `2026-12-27T15:52:17Z`, ready in 1,095s, and verified `113 tables matched exactly, 0 changed during the reading`. Clone was manually deleted after a 409/protection cleanup failure; temporary `roles/cloudsql.admin` was removed. `scripts/ops/restore-drill.sh` now retries cleanup. | |
| 5 | Deletion protection | **Closed.** On. | |
| 6 | Email provider | **Closed.** The application sends through Resend from `app.orzandbank.com` since 2026-12-23. The keys are in Secret Manager, and real messages were delivered and confirmed by the webhook. `or-email-delivery` is now enabled (gap 1). Owner confirmed (2026-12-29) that plan limit measurement is not needed at the expected small trainee scale. | |
| 7 | Alerts | **Closed (2026-12-29).** All 10 policies are enabled (2 pre-existing log alerts, 2 pre-existing equivalents, 6 created on 2026-12-27). Existing channel `Momentus Ops Email` (`8587810202344822017`) matches the owner's email. Temp alert `0.ogpkflacxoud` opened (`2026-12-27T21:29:28Z`), closed (`2026-12-28T06:57:10Z`), and policy deleted. Owner confirmed receiving the `2026-12-28` temp test email. | |
| 8 | Runtime permissions | **Closed (2026-12-29).** `or-system` runs 100% on `or-system-runtime` (passed 3 full `deploy.yml` releases and 24+ hours with `0` permission errors). `or-review-staging` runs on `or-demo-runtime` (`database: ok`). All 4 legacy Cloud Run Jobs re-pointed to `or-system-runtime`. Cloud Build run `6058ae5a` succeeded on `or-cloud-builder`. **`roles/editor` was removed** from `127461815212-compute@developer.gserviceaccount.com` (only `roles/secretmanager.secretAccessor` remains), and both prod and demo report `database: ok`. | |
| 9 | Old candidate addresses | **Closed.** Deployment 51173843808 closed all of them (`status` run 51180746636 shows one address). Each deployment closes any that a failed release leaves. | |
| 10 | Real invitation | **Open.** Test mail was delivered from production, and the invitation flow passes in the test environment. An invitation sent from the live site has not been followed to an inbox. | The coach invites a mailbox the owner names. `production-ops` → `status` must then show one more `sent` / `delivered` message, and its link must open the password page. |
| 19 | Videos of the coach's own exercises | **Storage verified (2026-12-28); UI upload not yet tried.** CORS for `https://app.orzandbank.com` is set on `or-review-professional-media`. Synthetic upload (`200`), `signBlob` (`OK`), signed GET (`200`, bytes match, CORS header present), and delete (`204`) succeeded as `or-system-runtime`. | The coach uploads one short video in the exercise editor and plays it as a trainee. |
| 20 | How much mail the provider allows | **Unknown.** Reminders and questionnaire mails add several messages a week for each trainee. | The owner of the Resend account reads the daily and monthly limit of the plan and compares it with about five messages a week for each trainee. The repeat job sends at most 20 in one run. |

**Links in mails that were already sent.** The link that turns reminders off is signed with `SESSION_SECRET`. Replacing that secret signs everybody out and breaks the links in earlier mails. The setting in the account keeps working.

**Custom domain.** `Custom Domain (operator)` (`.github/workflows/domain-setup.yml`) with `records` prints the DNS records of the address, and `connect` proves ownership to Google and maps it to `or-system`. `app.orzandbank.com` was mapped on 2026-12-23. The deployment account needs the custom role `orDomainMapper` for that. After the address answers over HTTPS, `production-ops` → `address` makes it the application's own (`APP_ORIGIN`). The earlier address stays accepted through `APP_ORIGIN_PREVIOUS`, so existing links keep working. It was switched on 2026-12-23 (run 51326694530). `production-ops` → `indexing` lets search engines list the published landing page (`LANDING_INDEXING=on`), as the owner asked on 2026-12-23. **The bare domain is not a gap:** on 2026-12-24 the owner decided that `app.orzandbank.com` is the main address and that `orzandbank.com` stays as it is. It does not open, because its DNS does not point to Cloud Run. `orzandbank.com` and `www.orzandbank.com` were mapped on 2026-12-24 (runs 51553745573 and 51553971494) and that mapping can stay unused. If this changes, `records` prints the DNS records to add, and the application redirects both to `app.orzandbank.com` (`bareDomainTarget` in `src/server/app-origin.ts`). `address`, `email` and `indexing` check a new revision before it gets traffic and restore the previous one on failure.

## Needs a person, not cloud permissions

| # | Gap | Who | Action |
|---|---|---|---|
| 11 | Follow-up questionnaires for everyone | Coach | Save "שאלוני מעקב לכולן" once in the settings. Until then they are not sent automatically. |
| 12 | Exercise demonstrations | Coach | Review the 18 that were assembled from other drawings. They are listed in [exercise demos](../content/exercise-demos.md). |
| 13 | Two-step sign-in | Coach | Confirm that it is on for the coach account. |
| 18 | Medical certificate after a "yes" | Client | Built as the client's document asks: the trainee attaches a certificate from the last three months, and the coach reads the declaration and the certificate on the client page. What happens around it is not in the document; see [the procedures that are missing](#procedures-missing-from-the-clients-document). |
| 14 | Real iPhone | Owner | Go through joining, a workout, a check-in and messages on a physical iPhone. Only emulation was tested. |
| 15 | Mail key | Resend account owner | Replace the Resend key if it was ever sent in a chat, store the new one in Secret Manager, deploy, send one test message, then revoke the old key. Remove copies kept outside Secret Manager. |
| 16 | Protection of `main` | Repository admin | Require a pull request and the CI checks before merging. Confirm that `auto-merge.yml` still works. |
| 17 | Old draft pull requests | Owner | Decide whether to close #73 and #74. |

## Procedures missing from the client's document

The client's intake document (parts ד and ו) says three things about certificates: a "yes" needs one, it must be from the last three months, and it must approve physical activity. The declaration is valid for two years. The rest is not written anywhere. The application therefore decides nothing on its own: it shows the coach what was filled in and attached, and blocks nobody. Each row needs an answer from the client, and possibly from a lawyer.

| # | Question without an answer | What the application does until then |
|---|---|---|
| M1 | May a trainee start or go on training before the certificate arrives? Part ו speaks of "the required approvals" before the start without naming them. | Training is open. The trainee sees an open task, and the coach sees that no certificate was attached. |
| M2 | Who checks the certificate, and against what? | The coach can open it. No approval is recorded. |
| M3 | What happens when a certificate is unsuitable, unclear or limits the activity? | The coach writes to the trainee in the chat. |
| M4 | What happens when a trainee does not attach one, and after how long? | The task stays open. No reminder is sent. |
| M5 | Does a certificate have to be renewed during the two years of the declaration? | It is not asked for again until a new declaration is signed. |
| M6 | What happens when something changes in the middle, such as an injury, a pregnancy or a new medicine? | The trainee reports pain or writes in the chat. A new declaration is not requested. |
| M7 | How long are certificates kept after the coaching ends, and who may ask for them? | They are kept with the declaration. The general retention decision is O08. |

## Policies not written yet

The code can enforce a policy only after a person has decided it. Until then the system does what the third column says and invents nothing. **Partly** means that the client's terms of 2026-12-24 answer a part. The O numbers are the [owner's checklist](../legal/or-owner-actions.md), where the legal side of each decision is described. A draft in the [draft package](../legal/draft-package.md) is not a policy.

| # | Policy | What the system does now | What has to be decided or written | Checklist |
|---|---|---|---|---|
| P1 | Privacy policy | `/privacy` says that the text is being prepared. A structure is drafted. | The legal name and contact of the business, the purposes, the recipients, the final text and its approval. | O01, O07, O10 |
| P2 | Terms of use of the site | `/terms` says that the text is being prepared. The coaching terms that trainees sign are complete and in use. | A text for site visitors, approved. | O01, O03, O16 |
| P3 | Notices where data is collected | Text exists only where it was approved and published in the settings. | One approved sentence for each kind of data: why it is asked, whether it is required, who sees it. | O07 |
| P4 | How long data is kept | Nothing about a trainee is deleted by age. Every row of the [data inventory](../legal/data-inventory.md) says "pending O08". | A period for each kind: contact details, training history, measurements, photos, health declarations, certificates, messages, payments, audit records. Also the backups and what a legal hold stops. | O08 |
| P5 | After coaching ends | Access closes and the history stays. | What the trainee may still see, for how long, and when the data is deleted. | O08 |
| P6 | Privacy requests | A trainee can send a request, and the coach sees it. | Who answers, within how many days, how identity is checked, and what may be refused. | O07, O08, O15 |
| P7 | Who may see sensitive data | Only the coach sees health answers, certificates and photos that were shared with her. There is no role for an assistant. | Whether an assistant or a substitute may ever have access, and to what. | O07, O09 |
| P8 | Medical procedure | See M1 to M7 above. | The seven answers there, with a professional where needed. | O04 |
| P9 | Pain and injury reports | The report reaches the coach at once with a call to stop and to seek help in an emergency. | How fast the coach reacts, when training stops, who approves a return, and what is written down. | O04 |
| P10 | Minimum age | Joining is blocked under 18, unless a guardian's consent is recorded. No screen records one. | Whether minors are ever accepted, and how a parent agrees. | O05 |
| P11 | Refunds | **Partly.** The terms allow a refund only in exceptional cases, at the coach's discretion. A refund is recorded by hand. | What counts as exceptional, how an amount is worked out, how a trainee asks, and a check against consumer law. | O03, O14 |
| P12 | Ending early | **Partly.** The terms ask for 14 business days before renewal. The system does not offer an earlier end. | What happens to paid sessions, who may end during a package, and what "does not keep the terms" means in practice. | O03 |
| P13 | Changing package in the middle | Follows the signed terms. The balance after a change is shown as unknown. | How money already paid and unused sessions move to the new package. | O03, O14 |
| P14 | Freezing | **Partly.** Up to 7 days in three months and 14 in six, at the coach's discretion. | Whether a freeze can be split or repeated, and who may ask for it afterwards. | O03 |
| P15 | Group sessions | The database has groups. | Smallest and largest group, waiting list, late cancellation, and what happens when too few come. The 48-hour rule of the terms speaks of personal training. | O03 |
| P16 | When the coach is away | Answers are promised within 48 hours on working days. | Who replaces her in a holiday, an illness or reserve duty, and what trainees are told. | O15 |
| P17 | Nutrition | The menu generator is off. Protein is only recorded. | How far the nutrition support in PREMIUM goes and who is qualified to give it. | O06 |
| P18 | Marketing and publishing results | No marketing is sent. Nothing is published from the application. | Whether there will be any, the form of consent for a photo or a quote, and how consent is withdrawn. The site has a place for quotes from trainees, and it stays empty until real ones are approved. | O12, O13 |
| P19 | Measuring use | No outside analytics. | Whether to measure, what, and who receives it. | O12, O17 |
| P20 | Payment provider, receipts and tax | Payments are recorded by hand. | The provider, who issues receipts, and what the trainee gets. | O14 |
| P21 | Accessibility statement | `/accessibility` describes what was done and what is still being checked. | A named contact, whether the duty applies in full, and an approved statement. | O11 |
| P22 | Security incident | A [runbook](incident-and-restore.md) for the technical side. | Who decides, who informs the authority and the trainees, and the contact details. | O09, O15 |
| P23 | Suppliers | Google Cloud and Resend are in use. | The agreements with them in the name of the business, and the countries where data is kept. | O10 |
| P24 | Who owns the accounts | Written up in the [transfer guide](../handoff/client-infrastructure-transfer.md). | When the accounts move to the client, and what access the developer keeps. | O10, O15 |
| P25 | Complaints | A trainee can write in the chat or on WhatsApp. | Where a complaint goes, how fast it is answered, and what is recorded. | O15 |
| P26 | A price that changes around the day of joining | An invitation names no price. The price is the one in force on the first day of the membership. It is copied to the membership and stays on renewal, so a later change of the price list does not touch it. If the price changes between the invitation and the first day, the new price counts, and nobody is warned. | A trainee was invited at one price, and the coach raised or lowered it before the trainee joined: which price counts, until when an offer holds, whether a trainee who joined shortly before a reduction gets anything back, and how the trainee is told. | O03, O14 |

**First, before real trainees join:** P1, P3, P4, P6 and P8.

## Choices the application made, for the coach to confirm

Built and working. Each has a sensible default that nobody has approved yet, so a "no" means a small change.

| # | Question | What the application does now |
|---|---|---|
| D1 | Which finished workouts should wait on the coach's home page? | Every completed or partial workout, for 14 days. Review after two weeks of real use. |
| D2 | Is a message that was read but not answered still work to do? | No. Reading it takes it off the list. |
| D3 | When should the application ask "is this weight right?" | More than twice the last workout and at least 20 kg above it, more than three times the other sets of today, or above 300 kg. It asks once and never blocks. |
| D4 | Which measurements look unusual? | Limits that catch typing mistakes. They are not medical limits and are not shown as such. |
| D5 | How often are weight, circumferences and photos asked for? | Weight every week, the others every month, until the coach chooses otherwise for everyone or for one trainee. |
| D6 | May a trainee take a wrong measurement out for good? | Yes. That it happened is recorded, not what was measured. |
| D7 | Who sees a new photo at first? | Only the trainee, until sharing is switched on. |
| D8 | Should the coach see how hard each set really was (RPE), or a trainee's note on a set? | Not collected. |
| D9 | Must circumferences say which side was measured? | The trainee picks one side that stays fixed. It is a preference and is not kept with each measurement. |
| D10 | How many trainees fit in a group session? | Up to 40, a technical limit. No screen changes it, and a limit that was stored earlier still applies. The rules themselves are P15. |
| D11 | Do the booking rules hold for the coach as well? | No. Working hours, notice times and closed days bind trainees only. The coach is warned about a closed day and may book on it. |
| D12 | May two different programs be active for the same trainee? | No longer. Sending a program replaces what is active now, and workouts that are already booked move to the new one. |
| D13 | Is a payment without a reference acceptable for the books? | Yes, the reference is optional (approved by the owner on 2026-12-24). An accountant should confirm. |
| D14 | What stays on a phone after sign-out? | Sets that were not sent yet: ids and numbers only, so that a workout is not lost. Everything else is removed. |
| D15 | May coaching be ended while a package is still running? | Yes, after a dialog that says what happens. Nothing is cancelled or refunded by itself (see P11 and P12). |
| D16 | What happens to workouts that were already scheduled when coaching ends? | They stay on the calendar, and the dialog warns about them. |
| D17 | Is the two-week questionnaire right as built? | It replaces the monthly one, without measurements or photos. PREMIUM stays weekly and monthly. |
| D18 | A trainee turned reminders off. Which mails still arrive? | A workout that the coach moved or cancelled. Reminders, questionnaires and measurements stop. |
| D19 | Was a period paid? | Not guessed, for old and new periods alike (user's decision, 2026-12-28). The sum is worked out from the price of the package and its dates, shows under "לאימות", and counts nowhere until the coach answers. |
| D20 | When does a trainee appear under "כדאי לפנות אליהם"? | By fixed rules that the screen explains under "למה הם מופיעים כאן?". To be reviewed after two weeks of real use. |

| D21 | What are the coach's working hours, workout length and closed days? | None are invented. Until they are saved in the settings, a trainee may move a workout to any free hour, a workout lasts an hour, and holidays are work days. |
| D22 | Does a workout that a trainee does alone use one of the paid sessions? | No. Only a workout with the coach does. |
| D23 | Can a late cancellation that was charged be taken back? | No. The calendar does not restore it. |
| D24 | How long is an unfinished program kept? | Until it is sent or deleted. It is not part of a trainee's data export, because the trainee never received it. |
| D25 | After how many weeks should a new program or a light week be suggested? | Never by time alone. Nothing is flagged until a number is chosen. |
| D26 | Old prices that never said "per month" or "for the whole term" | They are read as the price of the whole term. A price of 0 that was never saved in the new form reads "עוד לא נקבע מחיר". |
| D27 | A debt or a credit that is left when a package changes in the middle | It stays with the old package and is not moved to the new one (see P13). |

## Asked for by the coach, not built yet

These wait for nobody and can be built now.

| # | Requirement | What she asked for (2026-12-30, voice message and screenshot) | What the application does now |
|---|---|---|---|
| C1 | R11 | RPE on the main screen of building a program, beside sets, repetitions, rest and the note, each time she builds one. | RPE can be filled in only under the three dots of an exercise, in "שניות, טווח, מאמץ וסטים שונים". The main screen shows it as text once it is filled in. |

**C1, what to change** in `src/app/(coach)/coach/programs/for/[id]/`:

- `day.tsx`, `Exercise`: an RPE field open on the exercise itself, which writes to all its sets. Like the field in `details.tsx` it accepts 1 to 10 with a decimal ("8.5" and "8,5"), and it stays optional.
- When RPE differs between the sets, the field becomes a button that opens the sets, as repetitions and rest do today. It never hides a difference.
- The line under the exercise no longer repeats an RPE that already stands in the field.
- A wrong value is marked at the field itself (`data-f="rpe"`, `wrongField`).
- `for.css`: `.pp-nums` has three columns today. A fourth value has to stay readable at 320 px, also with a range of repetitions.
- The three dots keep seconds, a range, a drop set, sets that differ and RIR. She did not ask to move RIR.
- The database, the saved data and the trainee's screens need no change: `rpe` is already saved, checked and shown there.

**C1 is done when:** the coach fills in RPE without opening a menu, on a phone and on a computer; it is still there after the draft is opened again and after the program is sent, and the trainee sees it; a program without RPE can still be sent. Extend `tests/e2e/coach-programs.spec.ts`, which fills in RPE through the menu today, and compare before and after at the widths in `AGENTS.md`. In the same change, correct the two places that say effort sits in the menu: [owner feedback of 28.12](../design/owner-feedback-2026-12-28.md) ("Building a program") and the [coach side plan](../design/coach-side-plan.md) (part 5).

## Not built yet

| # | What is missing | Why it waits |
|---|---|---|
| B1 | Deleting a trainee's data after a request, including photo files | Needs the periods of P4 and an approved way to carry it out. A request is recorded and shown today. |
| B2 | A recurring group session, and renaming a group | Needs the rules of P15. Sessions are created one by one. |
| B6 | A screen for editing the texts and pictures of the public site | The owner's site editor was taken out of the settings. The published texts stay as they are, and a change is made by the developer. |
| B3 | iPhone photo format (HEIC) on a real device | Needs a physical iPhone, together with gap 14. |
| B4 | A check with real screen readers (VoiceOver, TalkBack) | Needs physical devices. Automated accessibility checks pass. |
| B5 | A try-out of the new coach screens with the coach herself | Five tasks on her own phone, listed in the [coach side plan](../design/coach-side-plan.md). |

## Owner decisions, closed on purpose

- **Payments:** recorded by hand until a payment provider is chosen.
- **Contact form on the landing page:** off (`LEADS_ENABLED`). Enquiries arrive through WhatsApp.
- **Self-registration:** off (`PUBLIC_REGISTRATION`). It also depends on legal approval.
- **Database tier:** stays as it is.

## Granting access for the restore drill

A project owner runs this once in Cloud Shell. `DEPLOYER_EMAIL` is the account stored in the `GCP_DEPLOYER_SA` GitHub secret. `roles/cloudsql.admin` can delete databases, so remove it as soon as the drill ends.

```bash
SA=DEPLOYER_EMAIL
gcloud projects add-iam-policy-binding or-review-client --member="serviceAccount:$SA" --role=roles/cloudsql.admin --condition=None
# after the drill
gcloud projects remove-iam-policy-binding or-review-client --member="serviceAccount:$SA" --role=roles/cloudsql.admin --condition=None
```

Record the measured recovery time in [incident and restore](incident-and-restore.md), then update this page, `INFRASTRUCTURE.md` and `docs/infrastructure/manifest.json`.
