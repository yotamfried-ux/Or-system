# Performance & Capacity Load Report (Q12)

- **Date:** 2026-12-13
- **Environment:** Isolated Cloud Build (`node:24-bookworm`, ephemeral PostgreSQL 15, Next.js 16.4.6 production build, `tests/load/production-suite.mjs`)
- **Dataset:** **500 synthetic trainees** with active memberships, workout sessions, and published landing page
- **Important Caveat:** These measurements are from an isolated single-container Cloud Build environment (`127.0.0.1:3100`), NOT production Cloud Run + `db-f1-micro` Cloud SQL (`or-review-pg`) or Israel-origin RTT.

## 1. 500-Trainee Load Suite Results (Before vs After Coach Optimization)

| Stage | Concurrency | Requests | Before (`d8fb42f7`) p50 / p95 / RPS | After (`733ba499`) p50 / p95 / RPS | Errors |
|---|---:|---:|---|---|---:|
| `health_liveness_baseline` | 5 | 100 | 16.4ms / 49.8ms / 211.3 RPS | 17.2ms / 55.5ms / 195.9 RPS | 0 (0%) |
| `health_db_readiness` | 10 | 100 | 28.6ms / 131.8ms / 244.6 RPS | 29.7ms / 129.6ms / 228.4 RPS | 0 (0%) |
| `landing_page_burst_c25` | 25 | 150 | 521.2ms / 1051.5ms / 40.7 RPS | 586.3ms / 1126.5ms / 37.8 RPS | 0 (0%) |
| `lead_intake_sustained_c10` | 10 | 50 | 48.5ms / 160.0ms / 134.6 RPS | 55.4ms / 212.3ms / 118.8 RPS | 0 (0%) |
| `coach_dashboard_reads_c15` | 15 | 75 | **16,978ms / 19,821ms / 0.9 RPS** | **15,545ms / 17,810ms / 1.0 RPS** | 0 (0%) |
| `landing_spike_c50` | 50 | 200 | 937.8ms / 1237.2ms / 50.2 RPS | 968.4ms / 1238.5ms / 49.2 RPS | 0 (0%) |
| `recovery_health_c5` | 5 | 50 | 11.7ms / 66.7ms / 295.9 RPS | 13.1ms / 93.8ms / 245.7 RPS | 0 (0%) |

## 2. Diagnosis of Coach Dashboard Latency (`15.5s` p50 at `c=15` on 500 trainees)
1. **Eliminated:** `pg` `DeprecationWarning` (concurrent queries on a single `PoolClient`), 5x DB connection-per-request pool contention (`coach/page.tsx` now shares 1 `PoolClient`), `O(N^2)` JS `.filter()` loops in `src/lib/clients.ts`, and 750,000 uncached `Intl.DateTimeFormat` instantiations in `src/lib/dates.ts` (reduced p95 from `19.8s` to `17.8s`, ~10% improvement).
2. **Remaining Bottleneck:** At 500 trainees, `/coach` still renders all 500 `WeekMatrix` rows (3,500+ DOM cells) in a single SSR pass and runs multiple unpaginated RLS-filtered queries across 500 relationships. Paginating `/coach` `WeekMatrix` and running `EXPLAIN ANALYZE` on `coach_trainees` / `workout_sessions` RLS is the next software optimization before considering Cloud SQL tier upgrades (`db-f1-micro`).
