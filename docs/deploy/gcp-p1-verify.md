# Or-system Cloud Build Verification (`or-p1`)

Dedicated GCP verification path in project `or-review-client` (`us-central1`), using default Cloud Build SA and `gs://run-sources-or-review-client-us-central1/or-p1-evidence/<RUN_ID>/`.

## Usage (from repo or worktree root)
- Fast check: `powershell -File scripts/gcp/verify-cloud.ps1 -Tier fast`
- Full check: `powershell -File scripts/gcp/verify-cloud.ps1 -Tier full`
- Dry run (snapshot + command check only): `powershell -File scripts/gcp/verify-cloud.ps1 -Tier full -DryRun`

The launcher snapshots tracked + untracked non-ignored files (`git ls-files -co --exclude-standard`, excluding `.bridge`, `.p1-inputs`, `node_modules`, `.git`, `.env*`) into `D:\temp\or-p1-verify-<guid>`, removes it in `finally`, and exits with `gcloud`'s exit code.

## Tiers
- `fast`: `npm ci`, `typecheck`, `test` (Vitest), `check:inventory`, `build`.
- `full`: all `fast` steps, plus local Docker Supabase (`npx supabase`), `test:db`, `test:integration`, rebuild with local Supabase env, `test:e2e`, synthetic review seed, `@axe-core/playwright` audit (`/` and `/coach` at `390` and `1440`), and 8-width screenshot sweep (`320, 375, 390, 430, 768, 1024, 1440, 1920`) of `/`, `/coach`, and `design/references/or-momentus-2026-12-11.html` (coach + landing tabs). Prints `P1_VERIFY_RESULT=PASS` only if every step succeeds.

## Evidence
Written in `full` tier to `gs://run-sources-or-review-client-us-central1/or-p1-evidence/<RUN_ID>/`:
- `e2e-results.json`
- `axe-results.json`
- `screenshots/manifest.json` and `screenshots/*.png`

## Gaps / Cloud Build Limits
- No physical mobile devices, real user testing, or Or visual approval (headless Chromium only).
- No hosted Supabase/Vercel secrets, payments, or real client data (ephemeral loopback stack only).
- `or-momentus-2026-12-11.html` relies on Tailwind CDN and Google Fonts over public egress.
- `supabase/config.jsonc` is already committed in git and used directly by the pinned Supabase CLI (`3.4.0`), so no `supabase init` step runs.
