> **RETIRED — do not use.** Vercel is no longer an authorized host for Or-system (see INFRASTRUCTURE.md). Kept for audit history only.

> **[SUPERSEDED / HISTORICAL — 2026-12-11]:** This Vercel + Supabase preview prompt is **retired**. OR-system now deploys to **Google Cloud Run** (`or-review-staging` in `or-review-client`, `us-central1`) with **Cloud SQL PostgreSQL 15** (`or-review-pg` / `or_review_db`). Do NOT execute the retired Supabase/Vercel steps below. See [INFRASTRUCTURE.md](../../INFRASTRUCTURE.md).

# Prompt: deploy the OR review candidate to a Vercel preview

> מסמך זה הוא פרומפט מלא להעביר לסוכן AI שיש לו גישה ל-Vercel ול-Supabase (טוקנים). הוא מבצע את ההקמה מקצה לקצה ומחזיר קישור. אין להדביק כאן ערכי מפתחות.

---

You are deploying a **review preview** of the OR web app (Next.js 16 + Supabase) so the business owner can show it to her client. This is **not a production release**: synthetic demo data only, no real customers, no payments, no outgoing messages, not indexed by search engines. Follow every step. Never print secret values in logs or in your reply, and never commit them.

## 0. Source
- Repository: `yotamfried-ux/Or-system`. Branch: `claude/frontend-review-candidate`. Use the latest commit on that branch.
- Requirements: Node 24, npm, `psql` (PostgreSQL client), Supabase CLI (`npx supabase`), Vercel CLI (`npx vercel`).
- `npm ci`.

## 1. Supabase backend (project already created)
- Organization: the one that contains the projects `sportreel` and `appointment-system-frankfurt`.
- **Use only the project `or-review`, ref `efmzcvjrhrfuttqjtwro`, region eu-central-1.** Never touch any other project. They belong to other products.
1. Link the project and apply all 18 migrations in `supabase/migrations`, in order:
   ```
   npx supabase link --project-ref efmzcvjrhrfuttqjtwro
   npx supabase db push
   ```
   Confirm afterwards that `npx supabase migration list` shows all 18 as applied remotely, the last being `20261203000000_export_without_step_up`.
2. In the Supabase dashboard for `or-review`, go to Authentication → Providers → Email.
   - Keep email/password enabled.
   - Leave "Confirm email" as is: the seed creates confirmed users.
   - MFA TOTP must stay enabled (the default).
3. Collect these values for the next steps. Keep them secret.
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://efmzcvjrhrfuttqjtwro.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: Project Settings → API keys → publishable key (`sb_publishable_…`).
   - `SUPABASE_SECRET_KEY`: Project Settings → API keys → secret key (`sb_secret_…`). This is server only.
   - `OR_REVIEW_DB_URL`: Project Settings → Database → Connection string, **Session pooler** URI. It contains the ref `efmzcvjrhrfuttqjtwro` and the DB password.
4. Generate two random values and keep them for steps 2 and 3:
   ```
   REVIEW_DEMO_PASSWORD="Demo-$(openssl rand -hex 8)!"
   LEAD_HASH_SECRET="$(openssl rand -hex 32)"
   ```

## 2. Load the synthetic demo data
The seed script refuses any database except the local one, or a remote project explicitly named by `OR_SEED_REMOTE_REF` whose API URL and DB URL both match it.

```
NEXT_PUBLIC_SUPABASE_URL=https://efmzcvjrhrfuttqjtwro.supabase.co \
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable> \
SUPABASE_SECRET_KEY=<secret> \
OR_REVIEW_DB_URL=<session pooler URI> \
OR_SEED_REMOTE_REF=efmzcvjrhrfuttqjtwro \
REVIEW_DEMO_PASSWORD=<generated> \
node scripts/review-seed.mjs
```

- Do **not** run `npm run review:seed`: it resets a local database.
- Expected output ends with `Seeded synthetic review data. Accounts: owner, trainee_noa, …`.
- The script writes `.review-credentials.local.json` locally. Do not commit or upload it.
- The demo data is dated relative to the day it is seeded ("today's workout", "this week"). Today's sessions are pinned to 18:00, 19:00 and 20:00 Israel time; seed before 18:00 so they still read as upcoming. To refresh it later, run `npx supabase db reset --linked`, which wipes only `or-review`. Then repeat step 1.1 if needed, and step 2.

## 3. Vercel preview
`vercel.json` sets `git.deploymentEnabled: false`, so deploy with the CLI from the checkout.
1. `npx vercel link`. Create or choose a project named **or-review** in the owner's Vercel account. Framework: Next.js.
2. Add these environment variables for **Preview**, and for Production only if you deploy with `--prod` to get a stable URL:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://efmzcvjrhrfuttqjtwro.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key |
   | `SUPABASE_SECRET_KEY` | secret key (mark Sensitive) |
   | `LEAD_HASH_SECRET` | generated value (Sensitive) |
   | `REVIEW_DEMO_PASSWORD` | the **same** value used in step 2 (Sensitive) |
   | `REVIEW_DEPLOYMENT` | `on` |
   | `REVIEW_VARIANTS` | `on` |
   | `NEXT_PUBLIC_APP_URL` | the deployment URL (set after the first deploy, then redeploy) |

   - Do **not** set `LANDING_INDEXING` (the site must stay noindex).
   - Do not set `CRON_SECRET`, email or AI provider keys, or any `EOS_*` keys.
3. Deploy: `npx vercel deploy`. That produces a preview URL. If the owner wants a stable, shorter URL for the review, run `npx vercel deploy --prod` on this **review-only** project. It is still synthetic data.
4. Make the link openable by the client without a Vercel login. Either:
   - Project Settings → Deployment Protection → Vercel Authentication off for this project; or
   - create a Shareable Link for the deployment.
5. Set `NEXT_PUBLIC_APP_URL` to the final URL and redeploy.

## 4. Verify (required before you report success)
Run the project's own smoke test against the deployed URL. It must report `42/42 passed`:
```
node tests/tools/review-deploy-check.mjs https://<your-deployment-url>
```

It checks the following, at 390px and 1440px:
- The landing page loads and is noindex.
- The design switcher changes the design: current, A, B, C.
- `/review` loads.
- One-click demo logins work: coach lands on `/coach`, trainee "Noa" lands on `/app`, the new trainee lands on `/onboarding`.
- The coach and trainee screens render real data, with no error screens and no JavaScript errors.

If any check fails, fix the configuration (env values, migrations, seed, protection) and re-run. Do not change application code or weaken the test.

## 5. Report back
- The URL to share. Point the client at `<url>/review`, which explains the four design directions and offers the demo logins.
- The smoke-test result line.
- Anything you could not complete.

Do not include any key or password in the report.

---

## Redeploy (an existing or-review deployment, after new commits on the branch)
Run these from the checkout. Use the same env values as the first deployment, and never print them.
1. `git fetch origin claude/frontend-review-candidate && git checkout claude/frontend-review-candidate && git pull --ff-only && npm ci`
2. `npx supabase link --project-ref efmzcvjrhrfuttqjtwro`, then `npx supabase db push`. This applies new migrations only. Confirm the list ends with `20261203000000_export_without_step_up`.
3. Refresh the demo data: run `npx supabase db reset --linked`. It wipes **only** `or-review`; confirm the ref before you answer yes. Then run the seed command from section 2 again with the **same** `REVIEW_DEMO_PASSWORD` that is set in Vercel. Best before 18:00 Israel time.
4. `npx vercel deploy --prod`
5. `node tests/tools/review-deploy-check.mjs https://or-review.vercel.app` must print `42/42 passed`.
