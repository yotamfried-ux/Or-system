# WP-S1 · Control coverage and role expectations

This supplement updates the [historical model](../../security/threat-model.md) for the GCP architecture at `de1f88972bbd95e534471e99d6d9f2eafc0198b9`. Apply the [master contract](../../specification/production-qualification-master.md) and [SEC01–10](../../security/security-qualification-plan.md). Baseline versions selected for this review are OWASP ASVS 5.0.0 L2, WSTG 4.2 and API Security Top 10 2023. Prioritize stronger controls for health, private media, identity recovery, owner access and financial exports. No certification or full control mapping is implied.

## Data flow and threat model

The browser sends a signed session cookie to Next.js on Cloud Run. Route handlers and server actions must derive identity and check origin where applicable. Cloud SQL holds sessions and grants. The pooled runtime sets a transaction-local role and claims before accessing PostgreSQL via scoped queries, RLS and RPCs. The operator separately manages owner grants. Identity, health, private conversations, medical files and financial exports require restricted handling.

Media writes go through authorization, reservation, Storage and a database receipt before finalization. Downloads require a fresh authorization decision before the service signs a short-lived GET. The object response has a separate cache policy from the application response. Revoking sharing should deny new links immediately. An issued URL may remain usable until expiry. Cache directives cannot recall saved copies.

Scheduled work uses a separate service context for retention, deletion, membership, engagement, export purge and aggregate reporting. Mail delivery uses a transactional outbox. The synthetic EOS receiver handles only approved aggregate payloads. Production provider settings and actual dispatch remain unverified. GitHub Actions, WIF, Artifact Registry, Cloud Build, Cloud Run identity, Secret Manager and Cloud SQL are distinct administrative trust boundaries.

| STRIDE concern | Invariant and reference | Evidence on this branch | Remaining work |
|---|---|---|---|
| Spoofing | Server validates sessions and activation. SEC03, ASVS V6/V7, API2, WSTG-ATHN | auth unit tests, first-password, self-registration, access-control | Full recovery, abuse and provider lifecycle |
| Tampering | Reject conflicting operations and preserve successful retries. SEC06, Q08, API6 | backend workout revision, outbox lease and parallel registration checks | Concurrent booking, freeze and media quotas |
| Repudiation | Record privileged operations and job results without payloads. SEC08, ASVS V16 | job heartbeat and owner export flows | Live audit retention, redaction and alerts |
| Information disclosure | Restrict files to approved recipients. SEC04/05/07, ASVS V5/V14, API1/API3, WSTG-ATHZ | 20_progress, k0_private_media_runtime, private-storage, owner-exports, xlsx | Real isolated GCS, older objects, medical file lifecycle and holds |
| Denial of service | Bound requests and expensive operations. SEC03/05, API4 | isolated auth tests and existing policy tests | Independent capacity and quota evidence. No live load test |
| Elevation of privilege | Check roles and current grants for each operation. SEC04, ASVS V8, API5 | 00_identity, 60_owner, e0_security_catalog, revoked owner and relationship tests | Single-connection reuse passed in runtime-pool. Broader revocation and operator coverage remain |

## Inventory and verification limits

Tracked Next.js modules comprise 18 route files, 41 page files and 21 files beginning a line with a quoted use-server directive. The last count is by module, not individual actions. The inventory checker covers 79 tables and 128 public functions. Counts describe structure only. The following groups account for all 18 handlers. Direct coverage credits only explicit requests in the indicated suites. Positive and negative coverage varies within each group.

| Handler group | Files | Direct evidence or gap |
|---|---:|---|
| Health and scheduled work | 2 | backend and isolation-suite check health, headers and job authentication |
| Export creation, status, download and approved privacy export | 4 | owner-exports checks authorization, delivery, replay and revocation |
| Private upload and download | 2 | backend with synthetic storage, plus pgTAP and mocked signing |
| Sign-out | 1 | backend and access-control check logout and invalidation |
| Verification, exchange and email confirmation | 3 | lifecycle flows exercised, individual handler coverage not credited |
| Landing media, professional demos and leads | 3 | independent handler checks outstanding |
| Review switch, review shots and crawler text | 3 | independent handler checks outstanding |

Conservative direct evidence covers 9/18 handlers, including two with simulated storage. This is a lower bound for request execution and says nothing about exhaustive permissions. No complete action, RPC or role-pair denominator has been established.

## Expected role boundaries

| Operation | Visitor | Pending | Trainee A | Unrelated trainee B | Coach | Owner |
|---|---|---|---|---|---|---|
| Registration and verification | Gated | Own proof | Account flow | Account flow | Account flow | Account flow |
| A's shared progress photo | Deny | Deny | Own | Deny | Active link and sharing | No grant from ownership alone |
| A's medical document | Deny | Deny | Own | Deny | Deny via coaching | No grant from ownership alone |
| A's approved personal export | Deny | Deny | Requester only | Deny | Deny | Deny as non-requester |
| Business export | Deny | Deny | Deny | Deny | Deny without owner grant | Active owner |
| Scheduled jobs | Deny | Deny | Deny | Deny | Deny | Separate service authorization |

These are expectations. Database tests cover A/B, the assigned coach and sharing transitions. Owner-export integration checks the current approved live-owner rule without an extra TOTP challenge, superseding the historical model for this operation. Independent coverage for every pending, revoked, second-coach and worker combination is outstanding. Preserve the registration gate in [#35](https://github.com/yotamfried-ux/Or-system/issues/35).
