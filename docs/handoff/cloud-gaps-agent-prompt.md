# Prompt: remaining open cloud gaps (updated 2026-12-28)

Previous round closed gaps 1 (`or-email-delivery`), 4 (restore drill + cleanup retry), and moved `or-system` onto narrow SA `or-system-runtime@or-review-client.iam.gserviceaccount.com` with `maxScale=3` and `PG_POOL_MAX=2`. See [findings report](../evidence/cloud-gaps-findings.md).

## Remaining items

1. **Task 3 — 24h `53300` check:** After `2026-12-28T21:21Z`, verify zero `53300` / `too many connections` entries in Cloud Logging since `2026-12-27T21:20Z`.
2. **Task 4 — Alert email confirmation:** Confirm with the recipient of `Momentus Ops Email` (`8587810202344822017`) that both the open (`2026-12-27T21:29:28Z`) and close (`2026-12-28T06:57:10Z`) emails for `TEMP harmless test alert (delete me)` arrived.
3. **Task 5 — Finish runtime SA hardening:**
   - Verify the `deploy.yml` run triggered by merging PR #122 succeeded and kept `or-system-runtime`.
   - After `2026-12-29T11:59Z`, verify zero `PERMISSION_DENIED` / `403` errors in `or-system` logs.
   - Move Cloud Build to a dedicated narrow builder SA (or `127461815212@cloudbuild.gserviceaccount.com`) and move `or-review-staging` to `or-demo-runtime`, audit the 4 legacy Cloud Run Jobs (`auth-migrator`, `or-diag`, `or-schema-sync`, `pg-migrator`), and only then remove `roles/editor` from `127461815212-compute@developer.gserviceaccount.com`.
4. **Task 6 — Exercise video storage smoke test:** If not already confirmed in the findings log, verify synthetic upload + `signBlob` GET + delete on `or-review-professional-media` as `or-system-runtime`.
5. **Task 8 — Resend plan allowance:** Owner opens the Resend dashboard, reads daily/monthly limits, and checks how many trainees fit at 5 messages/week (~21.7/month).
6. **Human/product gaps:** Gaps 10–15, 17, 18 and policies P1–P26, M1–M7, D1–D27, B1–B6 in [open-cloud-gaps.md](../runbooks/open-cloud-gaps.md).
