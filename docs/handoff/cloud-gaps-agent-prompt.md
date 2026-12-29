# Prompt: remaining open cloud gaps (updated 2026-12-29)

Cloud gaps 1, 2, 3, 4, 5, 6, 7, 9, and Task 6 (exercise video storage) are closed with evidence in [findings report](../evidence/cloud-gaps-findings.md). Task 8 (Resend limits) was waived by the owner due to small expected trainee scale.

## Remaining items

1. **Task 5 final step — remove `roles/editor` from default compute SA:** After the PR wiring `or-cloud-builder` into `deploy.yml` merges and passes Cloud Build verification, remove `roles/editor` from `127461815212-compute@developer.gserviceaccount.com` and verify `or-system` + `or-review-staging` health.
2. **Human/product gaps:** Gaps 10–15, 17, 18, coach UI try-out of gap 19, and policies P1–P26, M1–M7, D1–D27, B1–B6 in [open-cloud-gaps.md](../runbooks/open-cloud-gaps.md).
