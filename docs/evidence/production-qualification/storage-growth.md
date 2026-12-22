# Storage and capacity envelope

15 December 2026. Decimal GB unless stated. All measurements use disposable PostgreSQL 15.18 clusters with synthetic data. No production size or price was observed.

| Independent fixture | Trainees | History horizon | Actual rows | PG database bytes | Photo metadata |
|---|---:|---:|---:|---:|---:|
| [S0](runs/s0.json) | 500 | 1 year | 809,593 | 217,513,319 | 6,122 |
| [S1](runs/s1.json) | 2,000 | 2 years | 6,604,814 | 1,624,644,967 | 50,830 |
| [S2 ten-million profile](runs/s2.json) | 10,000 | 3 years | 9,942,638 | 2,748,104,039 | 106,062 |

Different densities prevent treating these as readings from the same growing business. [S2 relation sizes](runs/s2-storage.psv) were sampled after migrations and reminder rollback, before the load sequence. Columns are schema, relation, table bytes including TOAST, index bytes and total bytes using pg_table_size, pg_indexes_size and pg_total_relation_size. The sum across listed relations is 2,745,483,264 bytes. The database measurement above was at seed completion and includes the catalog and objects outside that inventory. WAL was separate, about 1.1 GiB in the cluster during the run.

Workout sets took 885,383,168 bytes and messages took 674,119,680 including 494,272,512 of indexes. Workout items took 450,289,664. Existing duplicate key definitions for chat history and the active membership predicate warrant measuring write overhead before adding any more indexes. Keep the unique active membership constraint. No live index was changed.

## Constant cohort sensitivity model

Hold 10,000 customers and fixed catalog, identity and current-state relations constant. Scale the measured sizes of workouts, items, sets, sessions, messages, measurements, protein, payments, refunds, private media metadata, audit events, outbox and export jobs by years / 3. Exclude the test-only scale_test schema, PostgreSQL catalogs, WAL and local PNG bodies. Audit, mail and job columns are subsets of DB. Outbox and export rows are sparse, so size from observed retention and payloads before deployment. These are projections even at year three where the base comes from a real fixture.

| Year | Tables GB | Index GB | DB GB | Audit MB | Mail queue MB | Export jobs MB | Two DB copies GB | Media GB at 2 MiB/photo |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 0.414 | 0.524 | 0.938 | 0.57 | 1.33 | 0.04 | 1.876 | 74.14 |
| 3 | 1.204 | 1.514 | 2.718 | 1.71 | 4.00 | 0.11 | 5.436 | 222.43 |
| 5 | 1.993 | 2.505 | 4.498 | 2.85 | 6.66 | 0.19 | 8.997 | 370.71 |

Backup sensitivity assumes two full uncompressed copies in addition to primary storage. Actual [logical restore](independent-results.md#populated-migration-and-recovery) used a compressed 25,097,145-byte dump of a separate S0 fixture. Managed snapshots, incremental deltas, retention, PITR logs and media versioning require independent measurement. The model photo size is an assumption. The real fixture used tiny 68-byte PNGs. At 0.5 or 8 MiB, divide or multiply the media column by four. Videos are additional.

The [S0 workbook sample](runs/workbook.json) recorded 189,661 bytes across eight jobs. Reserve temporary headroom by concurrent jobs × maximum accepted output × simultaneous retained copies, plus in-memory workbook and encoding overhead. For an illustrative ten jobs of 10 MiB each, two binary copies take 200 MiB and one additional base64 representation takes about 133.3 MiB at any horizon. No 10 MiB export guarantee follows.

## Operating decisions

* Investigate when p95 crosses the relevant workflow target, pool waits persist after recovery, job age exceeds cadence or estimated remaining space is less than the projected release, WAL, index build and restore footprint. Measure locks, autovacuum, dead tuples and per-query temporary writes in a representative deployment before choosing a new tier. The local workload reached 234 pool waiters with 15 pooled connections. It cannot size Cloud Run concurrency.
* A like-for-like tenfold row increase alone projects about 27 GB before WAL and additional history. The whole overlay is 7.9 GiB. A full S3 database and a second restoration cannot fit here. [100,001-account component](runs/wide-final.json) covers a narrower roster only. Five-year full-scale storage remains unmeasured.
* Monthly cost requires approved regional rates for provisioned database GB, backup and log GB, object class and operations, egress, instance-hours, CPU, memory and build minutes. Multiply each metered quantity by its applicable rate after allowances. Exact current usage, discounts, PITR retention and managed restore quote were unavailable. Do not infer a zero price for those services. No paid resource was provisioned for this run.
