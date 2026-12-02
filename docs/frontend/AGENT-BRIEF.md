# Slice worker brief (frontend review candidate)

Repo `/home/user/Or-system`, branch `claude/frontend-review-candidate`. Stack: Next.js 16.4.6 App Router, React 19.3.1, TypeScript strict, Supabase (local stack on 127.0.0.1:54321/54322), no Tailwind. **Read first:**
- `docs/frontend/design-system.md`, `src/styles/ds.css`, `src/components/shell/*`, `src/components/ui/*`;
- the reference slice: `src/app/(trainee)/app/**` (home, workout), `src/app/(coach)/coach/**` (today), `src/lib/{session,coach,dates,rpc}.ts`, `src/lib/workout/*`;
- the e2e pattern: `tests/e2e/fixtures.ts`, `tests/e2e/trainee-workout.spec.ts`;
- specs: `docs/specification/V1.md` (§1–8, §23), `docs/design/workspace-v4.md`, `docs/architecture/api-contracts.md`, the migrations in `supabase/migrations/` (the authoritative contracts: function args, validation, error messages), and `src/types/database.ts`.

## Hard rules
1. **Real backend only.**
   - Every action calls the real RPC/route under the user's session (server actions with `supabaseServer()`, or `supabaseBrowser()` for client-only flows).
   - Success is shown only after the server confirms.
   - If something has no backend contract, render an honest `NOT IMPLEMENTED`/"ממתין לאישור" state. Never simulate success, and never invent business rules, prices or policy values.
2. **Don't touch shared state.**
   - Never run `supabase db reset`, the review seed, or migrations.
   - Never modify `src/styles/ds.css`, the shells, `src/lib/*` shared files, `coverage.json`, `package.json`, or another slice's folder.
   - Put slice CSS in a `.css` file inside your route folder. Put helpers in your slice folder or in `src/lib/<slice>/`.
   - If you need a shared change, describe it in your final report.
3. **Tests create their own data.**
   - E2E specs go in `tests/e2e/<slice>-*.spec.ts`. They create their own users via `tests/e2e/fixtures.ts` (you may add helper functions in a new file `tests/e2e/fixtures-<slice>.ts`).
   - Never depend on seeded rows.
   - Assert the authoritative DB/RPC outcome with `sql()`/RPC, not only the UI.
   - Run with `npm run -s test:e2e -- --project=mobile tests/e2e/<your-spec>` and `--project=desktop`.
4. **Run your own server.**
   - Use your own dev server: `NEXT_DIST_DIR=.next-<slice> npx next dev -p <port>` with `REVIEW_BASE_URL=http://127.0.0.1:<port>` for tests.
   - Kill it when done.
   - `next dev` edits `tsconfig.json` — run `git checkout tsconfig.json AGENTS.md` before finishing.
   - Do not commit; the integrator commits.
5. **Quality bar.**
   - Hebrew-first RTL, logical CSS properties, and no horizontal overflow at 320/390/768/1440 (no element outside the viewport; don't hide overflow on html/body).
   - Targets ≥44px; visible focus.
   - Labels, hints and inline errors on every field, with `inputmode` on numbers.
   - Semantic HTML; `aria-current` on navigation.
   - Status chips always carry icon + words.
   - Urgent = red text + icon + words, never yellow.
   - Numbers, dates and English go in `<bdi>`; dates use the `src/lib/dates.ts` helpers (Asia/Jerusalem).
   - Every screen has loading/empty/error/success/permission states where relevant.
   - Copy is natural Hebrew (address trainees in the feminine form, as the app does) — no lorem, no invented data.
6. **Verify visually.** Screenshot your routes at 390 and 1440 with Playwright and look at them; fix what looks wrong. Run `npx tsc --noEmit` clean.
7. **Report back:**
   - routes built;
   - per requirement ID: status (`IMPLEMENTED_E2E_TESTED` / `IMPLEMENTED_UNTESTED` / `NOT_IMPLEMENTED` with reason);
   - e2e spec names with pass/fail output;
   - backend gaps found;
   - shared changes requested.

## Synthetic review accounts
For manual looks, use `/home/user/Or-system/.review-credentials.local.json`: owner Or, trainees נועה/דנה/שחר/מאיה/ליאת, a not-onboarded trainee `trainee_new`, and an outsider. Read-only use only — do not mutate seeded rows in tests.
