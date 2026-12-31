# Demo site

`https://or-review-staging-dtghxha5oq-uc.a.run.app` runs the live version with invented people. Use it to try the coach's and the trainee's side without touching real customers.

Run `Demo Site (operator)` (`.github/workflows/demo-site.yml`) from `main`:

- `update` serves the current live version and keeps everything entered in the demo. Run it after a deployment.
- `clean` backs up the instance, then removes the invented people with everything of theirs (`scripts/ops/demo-clean.sql`). The coach, everyone who joined for real, the exercise library, the plans, the documents and the landing page stay. After it, `reset` brings the invented people back.
- `testers` creates one coach (`delivered+tester-coach@resend.dev`, with the owner's permissions) and one trainee of that coach (`delivered+tester-trainee@resend.dev`, joined, with an active membership) for whoever tests the demo. It needs `coach_hash` and `trainee_hash`. Run again, it only gives both a new password. `clean` leaves them.
- `reset` erases the demo and rebuilds it. It needs `coach_hash`, made with `passwordHash` in `src/server/credentials.mjs` from a long random password. Give the password to the reviewer privately. It never reaches GitHub.

The coach signs in as `delivered+coach@resend.dev` and has the owner's permissions. To see the trainee's side, the coach invites an address the reviewer owns. The link opens the real joining flow.

**Different from the live site:** no photo upload, no public registration, no automatic reminders. The invented people's addresses belong to the mail provider's test mailbox, so mail to them never bounces.

**Separation:** the demo has its own database and login. `reset` also makes `or_system_db` reachable only for logins that could already open it, and stops if the demo login still can. The two databases share one small instance, so the demo is limited to one application instance and six connections.
