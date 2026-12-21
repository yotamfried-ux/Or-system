# Performance & Capacity Load Report (`Q12`)

> Historical record only. Refer to the [independent execution record](independent-results.md) and [current gates](gate-matrix.md) for this candidate. Earlier completion labels and configuration snapshots are unverified.

- **Date:** 2026-12-14
- **Cloud Build Run:** `8829390d-6dcd-4077-ad23-7d130fdc2691` (`E2_HIGHCPU_8`, `or-verify-base`, ephemeral PostgreSQL 15, Next.js 16.4.6 production build, `tests/load/production-suite.mjs`)
- **Dataset:** Progressive **25 → 100 → 500 synthetic trainees** with active memberships, onboarding records, and published landing page
- **Important Caveat:** Measurements are from an isolated single-container Cloud Build environment (`127.0.0.1:3100`), NOT production Cloud Run + `db-f1-micro` Cloud SQL (`or-review-pg`) or Israel-origin RTT.

## 1. Historical vs Current 500-Trainee Coach Dashboard (`c=15`, 75 requests)

| Stage | p95 Latency | Improvement vs Baseline |
|---|---|---|
| Baseline (unbounded queries) | 19,821 ms | — |
| 1st optimization (initial indexes) | 17,810 ms | -10.1% |
| 2nd optimization (JS slice) | 8,161 ms | -58.8% |
| **Current (SQL `LIMIT`/`OFFSET` + bounded aggregates + `idx_coach_trainees_coach_active_created`)** | **2,186.47 ms** | **-89.0% (-73.2% vs 2nd opt)** |

## 2. Tiered Capacity Benchmarks (`8829390d-6dcd-4077-ad23-7d130fdc2691`)

| Stage | Concurrency | Requests | Errors | p50 (ms) | p95 (ms) | p99 (ms) | RPS |
|---|---|---|---|---|---|---|---|
| `coach_dashboard_single_user_25` | 1 | 20 | 0 | 97.58 | 123.41 | 375.83 | 8.7 |
| `coach_clients_single_user_25` | 1 | 20 | 0 | 82.08 | 101.67 | 109.31 | 11.8 |
| `coach_dashboard_single_user_100` | 1 | 20 | 0 | 175.24 | 207.43 | 217.82 | 5.5 |
| `coach_clients_single_user_100` | 1 | 20 | 0 | 169.50 | 197.43 | 201.43 | 5.8 |
| `coach_dashboard_single_user_500` | 1 | 20 | 0 | 609.76 | 644.39 | 654.75 | 1.6 |
| `coach_clients_single_user_500` | 1 | 20 | 0 | 615.52 | 637.18 | 655.85 | 1.6 |
| `coach_clients_search_500` | 1 | 20 | 0 | 777.83 | 795.89 | 808.06 | 1.3 |
| `coach_dashboard_reads_c15` (500 trainees) | 15 | 75 | 0 | 1820.10 | 2186.47 | 2328.07 | 8.0 |
| `coach_clients_reads_c15` (500 trainees) | 15 | 75 | 0 | 1822.71 | 2204.33 | 2294.10 | 8.0 |
| `health_liveness_baseline` | 5 | 100 | 0 | 8.90 | 20.29 | 22.34 | 459.3 |
| `health_db_readiness` | 10 | 100 | 0 | 17.76 | 37.82 | 41.36 | 450.6 |
| `landing_page_burst_c25` | 25 | 150 | 0 | 321.94 | 502.42 | 592.38 | 73.1 |
| `landing_spike_c50` | 50 | 200 | 0 | 551.20 | 659.35 | 693.08 | 87.5 |
| `recovery_health_c5` | 5 | 50 | 0 | 7.70 | 10.43 | 10.94 | 620.3 |
