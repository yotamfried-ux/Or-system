# CLAUDE.md — OR-system

See [INFRASTRUCTURE.md](INFRASTRUCTURE.md) and [AGENTS.md](AGENTS.md) before planning or editing.

## Mandatory Infrastructure Rules (All AI Agents)

1. **Read `INFRASTRUCTURE.md` and `docs/infrastructure/manifest.json` first** before planning or implementing any task.
2. **Determine the target environment** (local, CI, staging `or-review-staging`, or production) before running commands.
3. **Verify infrastructure facts** against live GCP (`or-review-client`) when docs appear contradictory.
4. **Use only verified GCP infrastructure** (`Cloud Run`, `Cloud SQL PostgreSQL 15`, `Secret Manager`, `Cloud Build`).
5. **NEVER initialize Supabase or Vercel.** Both are retired for OR-system. Historical `supabase/migrations/*.sql` files are retained as PostgreSQL schema migrations, NOT an instruction to use hosted Supabase.
6. **Never assume infrastructure from another project** applies here (`or-review-client` is 100% isolated).
7. **Use correct verification/deployment commands:** `npm test`, `npm run typecheck`, `npm run build`, `npm run check:inventory`, and `gcloud` targeting `or-review-client`.
8. **Respect the Zero Local Projects policy:** prefer remote environments, GitHub APIs, and GCP over local heavyweight stacks.
9. **Update `INFRASTRUCTURE.md` and `docs/infrastructure/manifest.json`** whenever infrastructure changes.
10. **Escalate genuine unresolved infrastructure contradictions** rather than guessing.

