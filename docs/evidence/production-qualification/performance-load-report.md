# Performance & Capacity Load Report (Q12)

- **Date:** 2026-12-14
- **Environment:** Isolated Cloud Build (`node:24-bookworm`, ephemeral PostgreSQL 15, Next.js 16.4.6 production build, `tests/load/production-suite.mjs`)
- **Dataset:** **500 synthetic trainees** with active memberships, workout sessions, and published landing page
- **Important Caveat:** Measurements are from an isolated single-container Cloud Build environment (`127.0.0.1:3100`), NOT production Cloud Run + `db-f1-micro` Cloud SQL (`or-review-pg`) or Israel-origin RTT.

## 1. 500-Trainee Load Suite Results (Before vs After Coach Optimization)

| Stage | Concurrency | Reqs | Baseline (`d8fb42f7`) p50 / p95 / RPS | Step 1 (`733ba499`) p50 / p95 / RPS | Step 2 (`19b8dd97`) p50 / p95 / RPS | Errors |
|---|---:|---:|---|---|---|---:|
| `health_liveness_baseline` | 5 | 100 | 16.4ms / 49.8ms / 211.3 | 17.2ms / 55.5ms / 195.9 | 17.9ms / 57.5ms / 192.9 | 0 |
| `health_db_readiness` | 10 | 100 | 28.6ms / 131.8ms / 244.6 | 29.7ms / 129.6ms / 228.4 | 33.6ms / 140.0ms / 213.7 | 0 |
| `landing_page_burst_c25` | 25 | 150 | 521.2ms / 1051.5ms / 40.7 | 586.3ms / 1126.5ms / 37.8 | 560.3ms / 1124.5ms / 39.1 | 0 |
| `lead_intake_sustained_c10` | 10 | 50 | 48.5ms / 160.0ms / 134.6 | 55.4ms / 212.3ms / 118.8 | 59.5ms / 181.5ms / 122.3 | 0 |
| `coach_dashboard_reads_c15` | 15 | 75 | **16,978ms / 19,821ms / 0.9** | **15,545ms / 17,810ms / 1.0** | **7,868ms / 8,161ms / 1.9** | 0 |
| `landing_spike_c50` | 50 | 200 | 937.8ms / 1237.2ms / 50.2 | 968.4ms / 1238.5ms / 49.2 | 1015.0ms / 1161.8ms / 47.1 | 0 |
| `recovery_health_c5` | 5 | 50 | 11.7ms / 66.7ms / 295.9 | 13.1ms / 93.8ms / 245.7 | 13.0ms / 59.6ms / 285.5 | 0 |

## 2. Measured Impact of Software Optimizations
- **Step 1 (`733ba499`):** Single `PoolClient` sharing across `/coach`, `O(N)` `Map` grouping in `src/lib/clients.ts`, cached `Intl.DateTimeFormat` in `src/lib/dates.ts` (p95: `19,821ms` → `17,810ms`).
- **Step 2 (`19b8dd97`):** Server-side pagination (`PAGE_SIZE = 25`) on `/coach` `WeekMatrix` & `/coach/clients`, SQL `GROUP BY` aggregation in `weekSnapshot`, and 5 composite partial indexes (`20261214000000_coach_dashboard_indexes.sql`) → **p95 reduced by 58.8% (`19,821ms` → `8,161ms`), throughput more than doubled (`0.9` → `1.9 RPS`), 0 errors across 725 requests (~520ms single-user equivalent under 15x concurrency)**.
