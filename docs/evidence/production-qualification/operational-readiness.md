# Worker and monitoring evidence • December 17, 2026

## Scope

Isolated loopback PostgreSQL 15.18, Node 24, synthetic accounts, Next production mode for HTTP, a private storage double and an in-process mail transport. No live scheduler, alert routing, external research export, provider delivery or cloud resource change. The shared two-core executor also ran a separately isolated S2 database workload. Wall times are observations under contention.

## Export expiry and recovery

* Before bd2daed, a synthetic SQL transaction loaded 300 overdue exports. One cleanup call took all 300. The corrective migration adds two partial indexes and caps a transaction at 50 expired downloads plus 50 abandoned preparations. It skips locked work, removes expired file content, filters and access token digests, and leaves unrelated jobs available.
* Clean bd2daedd4ea599d48bd49bb1bff1809de9cb4065, fresh database. `npm run db:reset`, `npm run types:db`, `npm run test:db` checked 73 migrations, 436 projected columns, 136 public procedures, 1,035 assertions in 28 files in 7 s. `node --test tests/integration/export-purge.mjs` passed 1/1 in 0.289 s. Two workers processed 157 expired and 143 abandoned jobs. A third connection held a lock and disconnected before commit. Recovery drained the remaining work and preserved both current jobs.
* [Populated upgrade](runs/upgrade-export-cleanup.json). `PGOPTIONS="-c jit=off" node scripts/verify/rehearse-upgrade.mjs` on 500 synthetic relationships, initially 819,995 business rows across the 28 S0 load tables. The script compared 101 non-system tables including the migration ledger. Only that ledger changed. The migration took 153.503 ms, a second run applied zero files, no invalid indexes. The manifest records counts and two aggregate checksums per table. These detect drift without constituting an exact row-by-row comparison.
* The first combined run exposed test pollution from 302 retained fixtures. Cleanup was added to the test, preserving the assertions that a subsequent worker starts with empty queues.

## Scheduling and health

Clean bfd0b1118567cc10dc31fcc38b3cf668a73ee7a0, another fresh database at the same migration level. No failures or skips on the commands below.

| Command | Result | Boundary |
| --- | --- | --- |
| `npm run test:review` | 29/29 in 6.674 s | Offline CLI double. Inventory failure stops writes, missing jobs use create, existing jobs update, credentials stay out of arguments and output. |
| `npm run test:db` | 1,035/1,035 in 7 s | Includes winter, summer and both Israel clock transitions, quiet hours, delayed check-ins, consent and retention holds. |
| `node --test --test-concurrency=1 tests/integration/{migration-runner,operational-signals,export-purge}.mjs` | 4/4 in 7.050 s | Migration failures, lock contention, export worker loss and a local log consumer. |
| `npm run build` then `npm run test:integration` | 28/28 in 40.711 s for tests | Job authentication, duplicate HTTP POST under a held advisory lock, storage access, mail leases, approved synthetic aggregate to loopback reference receiver and disabled export. |

A busy engagement invocation returned 202 without replacing the running worker's heartbeat. A later run succeeded. With 51 expired files, 21 due messages and an unhealthy heartbeat, the monitor emitted failure and recovery records. After the first 50 expiries, the depth threshold cleared while the oldest file still triggered an age alert. Missing external telemetry never yielded a green result. 29 signals are implemented. No Cloud Monitoring uptime check, billing alarm, alert channel or notification receipt was verified in GCP.

### Deployment decisions still open

The default scheduler command only prints a plan. The proposed Jerusalem schedule runs mail every five minutes, engagement and export cleanup every ten minutes, membership hourly at minute 15, media cleanup hourly and retention at 03:30. Hourly membership avoids relying on a skipped 02:15 spring slot. More frequent membership and purge calls can increase invocation and database costs. Keep paid provisioning and schedule changes pending approval. The plan excludes EOS. Retention requires approved policy rows and respect for holds.

The executor has no gcloud binary, local gcloud configuration or connected Scheduler inventory. This leaves the actual inventory, enabled state, service identity, retries, job costs, recent delivery, failed invocation recovery and alert routing unverified. A read-only project inventory and execution logs are needed before any change. Applying a schedule additionally requires approval of the target, invocation cost and timing. No inference of absent jobs from missing access.

## Queue and delivery exercise

On b6c819c51f04d71ddd9ad5d72e2824201af96176, a fresh 73-migration database passed the same 1,035 pgTAP assertions in 22 s and the four combined Node cases in 13.598 s. `npx vitest run -c vitest.database.config.ts` passed 1/1 in 5.71 s. 120 concurrent enqueues with 60 distinct keys produced 60 unique synthetic deliveries through six workers. Cases covered rollback of a token and message together, stale success and failure after a replacement lease, final-attempt expiry, HTTP 429 backoff, successful retry, early webhook arrival, duplicate and out-of-order events and complaint precedence. No provider key or real delivery. This demonstrates database and synthetic transport behavior only.

## Delayed and missed questionnaires

On a fresh synthetic database at migration 73, the first fixture drafts had invalid inactive-relationship metadata, a missing freeze ID and an untyped time. Once the fixture loaded, a transactional pgTAP run failed six of fourteen checks. Of 508 relationships, three with personal schedules produced forms while frozen, outside the membership end boundary or without membership. Their notices and the escalation of a fourth newly frozen relationship were also incorrect. The initial queue contained 507 instead of 504 forms. A personal schedule had bypassed the service eligibility check.

37010a741fd1273709d41f4e90e0d62d4aef43af uses the job's Jerusalem date to join valid memberships and exclude current freezes at both stages. A disabled personal schedule takes priority over the default for its tier. Historical records and forms pending at the time of freeze remain intact. Two indexed schedule lookups replace the per-row tier disjunction.

The prospective migration and original regression test passed 14/14 in a rolled-back transaction in 8.454 s. The first 500 and last four eligible forms were followed by zero duplicates. An interrupted batch left neither forms nor notices. A simulated 25-hour delay escalated 500 + 3 forms. Weekly and monthly forms on the same day remained separate.

[Populated upgrade](runs/upgrade-engagement.json) on the same isolated S0 database, same rehearsal command, clean SHA. 425.957 ms for migration 74, zero on replay, zero invalid indexes. Counts and both checksums matched on all application tables. Two no-work calls to the private engagement routine before and after in rollback-only transactions with JIT off took 115.519 and 77.485 ms, then 25.173 and 22.226 ms. There were 500 schedules. Different cache conditions and competing work preclude a reliable speedup estimate.

A separate clean installation at 37010a7 passed all 74 migrations, 436 column and 136 procedure checks, 1,050 pgTAP assertions in 29 files (42 s), the four Node migration, monitoring and expiry tests (11.565 s) and the synthetic mail case (3.77 s). No failures or skips. Same commands as above. The final 15-check engagement fixture adds an authenticated-role denial for the private membership projection and gives the disabled override an otherwise eligible tier schedule.
