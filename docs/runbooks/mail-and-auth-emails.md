# Transactional mail operations

Keep `PUBLIC_REGISTRATION=off` and `EMAIL_PROVIDER=disabled` until the separate release decisions. A disabled transport is an intentional no-op. An incomplete explicit Resend configuration fails the scheduled delivery heartbeat. A green heartbeat alone never demonstrates inbox delivery.

## Release sequence

1. Review the migration on a populated copy. Drain older workers and disable scheduling during the cutover. An older binary lacks conditional acknowledgement and cannot safely share active leases. Deploy the additive lease column and functions before switching the workers. For rollback, stop all new attempts first and reconcile uncertain receipts before switching back. Preserve the outbox and migrations.
2. When the external activation is authorized, use a dedicated verified sending domain and sending-only key. Store the sending and webhook credentials in separate versioned Secret Manager secrets. Bind specific versions to the service identity. Verify the runtime origin is the approved HTTPS origin, then configure `EMAIL_PROVIDER=resend`, `EMAIL_FROM`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` and `APP_ORIGIN`. `production-ops` → `email` sets these with fixed secret versions. Leave both test flags and the endpoint override unset. Never use another project's sender. The explicit legacy transports are outside the production activation procedure.
3. Subscribe the signed HTTPS endpoint at `/api/v1/webhooks/resend` to sent, delivered, delivery_delayed, failed, bounced and complained email events. Use the isolated database and loopback cases first. Only after authorization use a designated controlled mailbox and a provider test address for adverse events. Verify a single use of the link, redacted logs, receipt reconciliation, retry and rotation. Keep registration closed throughout.
4. Isolate incidents by disabling the transport and stopping the scheduled trigger. Revoke a compromised credential, deploy a replacement version and verify old access has ended. Rotate the webhook secret in coordination with the endpoint. Replay verified provider events missed during the cutover. Record time bounds, aggregate outcomes and the release SHA.

## Delivery and recovery

Registration, verification resend, password reset, activation and email-change challenges stage their messages in the identity transaction when delivery is enabled. Registration requires a configured provider. Direct sends target their own key after commit. Standalone security notices remain best effort. The scheduled worker also backfills otherwise unqueued valid recovery tokens. An accepted message may later bounce. No local transaction can guarantee exactly one side effect outside PostgreSQL.

Each claim gets a new UUID with a five-minute lease. The worker checks status, lease and expiration again on completion. The last expired attempt becomes a dead letter. A transient error is retried with exponential backoff, jitter and a bounded numeric Retry-After. A permanent rejection ends attempts. Provider retries reuse the original idempotency key. Never infer non-delivery solely from an expired lease.

Use a restricted database role in the approved operational environment. Keep email bodies, addresses, challenge IDs, webhook signatures and keys out of incident reports.

```sql
select status, delivery_status, last_error_class, count(*),
       min(next_attempt_at) filter (where status in ('queued','failed')) as oldest_due,
       count(*) filter (where status='sending' and locked_until<now()) as expired
from auth.email_outbox
group by 1,2,3 order by 1,2,3;
```

For expired final attempts, compare the provider receipt and event history before deciding on any reissue. Suppress further sends to complained or invalid addresses. Correct configuration before attempting a fresh challenge. Never requeue entire classes of messages, reuse expired links or force a sent status. Use the user-initiated resend or recovery flow for a new challenge. Inspect the aggregate `email_queue` log and heartbeat for delayed, dead, expired and adverse counts.

A coach's invitation is sent as soon as it is created (kind `invite`, key `invitation:<id>`). Its link opens `/auth/invitation` with a proof that exists only in the message, so the invited person continues straight to choosing a password without a second message. The coach also sees a plain `/join` link, which carries no proof and still asks for a confirmation message. If the message cannot be sent, the screen says so and offers that link.

## Reminders and changed workouts

The `email_delivery` job also queues and sends two more kinds, with no schedule of their own. `reminder` tells a trainee about a workout (at each of the times that the coach chose), a questionnaire that waits and a measurement that is due. `workout_change` tells about workouts that the coach moved, cancelled or put back. While the job is paused neither is queued or sent.

- The row waits without a text. `auth.reminder_content` answers what is still true when it is claimed, and the text is written then. A message with nothing left to say is `cancelled`.
- Up to five reminders before a workout, for everyone (`or_private.reminder_settings.workout_leads`) or for one trainee (`or_private.trainee_reminders`), as ISO 8601 durations. `P1D` is 09:00 on the day before. `PT2H` is two hours before, and when that is at night, two hours before the night begins.
- A reminder that could not leave in time is dropped, not sent late: after half of its hours, after its day when it belongs to an earlier day, or once the next reminder of that workout is nearer (`or_private.workout_reminder_times`). This also holds for a workout that was booked late.
- `or_private.mail_items` allows each reminder of a workout time, questionnaire and measurement once per person, so a job that runs twice changes nothing.
- A change leaves five minutes after the coach's last change to that trainee, as one message. A change that was undone, a new booking and the trainee's own change are not told.
- Nothing is queued or claimed in the quiet hours (22:00 to 08:00 in Israel, unless other hours were published).
  One exception: a workout change goes out at night, after the usual five minutes, when the workout begins (old or new time) by two hours after the quiet hours end (10:00). That message holds all of the person's waiting changes. A workout without a clock time never counts.
- An address with a complaint, or with a bounce and no later delivery, gets neither kind. A trainee who turned reminders off gets no `reminder`, and still gets `workout_change`.
- Reminders carry `List-Unsubscribe` with one-click `POST /api/v1/mail/reminders`. The link in the text opens `/reminders`. Both hold a code signed with `SESSION_SECRET`: rotating it ends the links in older messages, and the account page still works.
- The previous application version claims through `auth.claim_email_batch`, which leaves these kinds alone. The current one uses `auth.claim_mail`, and sends account messages first.

## Local verification

On a new disposable loopback database run `npx vitest run -c vitest.database.config.ts` with the runtime role. For browser verification start the built application with `OR_EPHEMERAL=1`, `EMAIL_PROVIDER=test_loopback`, `EMAIL_API_URL_LOOPBACK=http://127.0.0.1:3199/emails`, synthetic sender, local origin and synthetic webhook secret. Enable the registration gate only in that isolated process. Run `node --test --test-concurrency=1 tests/integration/{self-registration,first-password,resend-webhook}.mjs`. Never configure a real provider for this test.

## Design and links

Every message uses one template, `src/server/email-template.mjs`. The plain text is the source: a line `label: https://…` is a link, the first link becomes the button, and what follows it is secondary. The header image is `public/or/mail-header.png`, served to other origins on purpose. The sender's name is `Or Zandbank`.

`tests/integration/self-registration.mjs` presses the button of the registration, repeated registration, invitation, password reset and address change messages in the built application, and checks the links of the existing-account notice. Keep click tracking off for the domain in Resend: it would replace these one-use links with redirects through another host.
