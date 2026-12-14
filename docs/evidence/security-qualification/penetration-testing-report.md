# Penetration Testing Report (WP-S2)

- **Target:** isolated build of `af8ab88` + branch fixes, served on `127.0.0.1` with a loopback PostgreSQL cluster seeded with synthetic accounts (`review:seed`, test fixtures). `REVIEW_DEPLOYMENT=on`, `LEADS_ENABLED=on` for coverage.
- **Rules of engagement honoured:** no request was sent to production; no real customer data; Or's real account not used (the synthetic owner fixture is named `or` but lives only in the disposable cluster); no DoS beyond bounded local concurrency tests; no external providers contacted (email captured by a loopback receiver).
- **Reproduction detail:** kept at the level needed to verify fixes. Raw scanner output and minted session cookies stayed in the disposable scratch area and are not committed.

## 1. Authentication and sessions

| Test | Expected | Observed |
|---|---|---|
| Forged cookie signature | 401 | 401 |
| Cookie with extended expiry, original signature | 401 | 401 |
| Revoked session reused | 401 | 401 |
| 60 concurrent wrong-password sign-ins (server actions) | uniform message, no 5xx, app responsive | uniform message; p50 980 ms, max 5.2 s; static asset 15 ms |
| Sign-in with legacy-format hash | success, hash upgraded | `/app`, stored hash now `s1.…`; second sign-in OK; wrong password rejected |
| Throttle evasion via rotated `X-Forwarded-For` (leads) | throttled after limit | before fix: unlimited; after fix: 201×5 then 429×3, one source hash |

## 2. Authorization (BOLA/BFLA)

- Differential fuzzer over all 253 callable database functions, six actors: **0 candidates** (details: `role-permission-matrix.md`).
- Private media matrix (10 cases incl. sharing withdrawal and relationship closure): all as expected.
- Upload abuse: HTML disguised as JPEG → 400; SVG → 400; trainee/ungranted coach → landing media 403; professional kind 403; medical document via media API 403; coach uploading as trainee 403; no rows created on rejection.
- Export/privacy job IDs of another user: rejected (code review + integration suite).

## 3. CSRF

Cross-site `Origin` POSTs to 8 state-changing routes → 403 and the victim session stayed valid. Server actions rely on Next.js origin checks plus `SameSite=Lax`.

## 4. Injection and content

- ZAP active scan (anonymous): no SQL injection, XSS, path traversal or command injection alerts.
- Upload content sniffing by magic bytes confirmed.
- XLSX exports neutralise formula prefixes; file names are fixed server-side.

## 5. OWASP ZAP results

### Anonymous (spider + active, isolated)

| Plugin | ZAP risk | Instances | Triage |
|---|---|---|---|
| 10202 Absence of anti-CSRF tokens | Medium | 128 | False positive: Origin checks + SameSite (verified in §3) |
| 10055 CSP `style-src 'unsafe-inline'` | Medium | 95 | Accepted Low (ACC-01); `script-src` is nonce-based |
| 10044 Big redirect | Low | 17 | False positive: body is public shell + redirect marker |
| 10031 User-controllable attribute | Info | 132 | False positive: React-escaped |
| 10027 Suspicious comments | Info | 8 | framework bundles; no secrets |
| 10104 / 10109 / 10111 | Info | — | informational |

### Authenticated (synthetic trainee session)

Spider + active scan with a synthetic trainee session injected by header replacer (session still valid after the scan, so authenticated pages were exercised).

| Plugin | ZAP risk | Instances | Triage |
|---|---|---|---|
| 10202 Absence of anti-CSRF tokens | Medium | 324 | False positive (as above) |
| 10055 CSP `style-src 'unsafe-inline'` | Medium | 207 | Accepted Low (ACC-01) |
| 10044 Big redirect on `/coach/*` | Low | 11 | Expected: trainee redirected away from coach area; body holds no coach data |
| 10058 GET for POST (`/app/account`) | Info | 70 | Not exploitable: server actions replayed as GET with action parameters did **not** execute — synthetic DB checked afterwards, no `ZAP`-valued rows in profiles, onboarding, programs, exercises or leads |
| 10031 / 10027 / 10104 / 10109 | Info | — | as anonymous scan |

No injection, XSS, path-traversal or authorization alerts.

## 6. Not tested

Live production; GCP configuration; email provider; volumetric DoS; coach- and owner-authenticated ZAP crawling (covered instead by fuzzer and HTTP suite).
