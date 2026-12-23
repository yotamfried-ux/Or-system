#!/usr/bin/env node
// Operator tool for the single owner (coach) account of a deployment.
// Runs only from .github/workflows/owner-account.yml (main, WIF) or an operator
// shell with the admin database URL. It never creates an account, never prints
// an email address, a link, a token or a secret, and never touches a password.
//
//   status          — facts about the owner account (no secrets). If more than
//                     one active owner grant exists, lists each one by an email
//                     fingerprint (first 12 hex of sha256 of the lower-cased
//                     address), never by the address itself.
//   --owner=<fp>    — with more than one active grant, selects the account the
//                     other actions apply to.
//   issue           — void every open link, issue one fresh single-use link
//                     (activation if no password yet, otherwise password reset)
//                     and deliver it: --deliver=email (Resend, to the address on
//                     file) or --deliver=file (written 0600 to LINK_OUT for a
//                     private Secret Manager handover, then removed)
//   void            — void every open link of the owner
//   temp-password   — only for an account that was never activated (no password yet):
//                     set a strong random temporary password that must be replaced
//                     at first sign-in, void every open link and revoke sessions.
//                     --phase=stage writes it 0600 for a private Secret Manager
//                     handover; --phase=commit applies it. Never printed.
//   reset-factor    — remove the owner's authenticator (lost phone); she enrols
//                     again from "החשבון שלי" after signing in with her password.
//                     All of her sessions are signed out.
import { createHash, randomInt, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";
import { passwordHash, signed } from "../../src/server/credentials.mjs";
import { renderEmailHtml } from "../../src/server/email-template.mjs";

const [action, ...rest] = process.argv.slice(2);
const opt = Object.fromEntries(rest.map((a) => a.replace(/^--/, "").split("=")));
const url = process.env.DATABASE_URL;
if (!url) fail("DATABASE_URL required");

function fail(message, code = 1) {
  console.error(`owner-account: ${message}`);
  process.exit(code);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
const q = async (text, values) => (await client.query(text, values)).rows;

// 4 groups of 4 from an alphabet without look-alikes (0/O, 1/l/I): ~22.6 bits per group, ~90 bits in all.
// Easy to type on a phone, impossible to guess. At least one upper, lower and digit.
function temporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  for (;;) {
    const chars = Array.from({ length: 16 }, () => alphabet[randomInt(alphabet.length)]).join("");
    if (/[A-Z]/.test(chars) && /[a-z]/.test(chars) && /[0-9]/.test(chars)) return chars.match(/.{4}/g).join("-");
  }
}

try {
  const owners = await q(`
    select g.profile_id as id,
           left(encode(sha256(convert_to(lower(btrim(u.email)), 'UTF8')), 'hex'), 12) as fingerprint,
           (lower(btrim(u.email)) ~ '(\\.test|\\.invalid|\\.example|@example\\.(com|org|net))$') as synthetic_domain,
           g.granted_at, u.created_at as account_created_at
      from or_private.owner_grants g
      join public.profiles p on p.id = g.profile_id and p.role = 'coach'
      join auth.users u on u.id = g.profile_id and u.deleted_at is null
     where g.revoked_at is null
     order by g.granted_at`);

  const factsOf = async (id) => (await q(`
    select (u.password_hash is not null) as password_set,
           (u.email_confirmed_at is not null) as email_confirmed,
           (u.banned_until is not null and u.banned_until > now()) as banned,
           u.password_change_required as temporary_password,
           exists (select 1 from auth.totp_factors f where f.user_id = u.id and f.confirmed_at is not null) as authenticator,
           (select count(*)::int from auth.password_reset_tokens t
             where t.user_id = u.id and t.used_at is null and t.expires_at > now()) as open_links,
           (select count(*)::int from auth.sessions s
             where s.user_id = u.id and s.revoked_at is null and s.not_after > now()) as live_sessions,
           (select max(s.created_at) from auth.sessions s where s.user_id = u.id) as last_sign_in
      from auth.users u where u.id = $1`, [id]))[0];

  if (action === "status" && owners.length !== 1 && !opt.owner) {
    const list = [];
    for (const o of owners) {
      list.push({ fingerprint: o.fingerprint, synthetic_domain: o.synthetic_domain, granted_at: o.granted_at,
        account_created_at: o.account_created_at, ...(await factsOf(o.id)) });
    }
    console.log(JSON.stringify({ owner_accounts: owners.length, owners: list }, null, 2));
    process.exitCode = owners.length === 0 ? 1 : 0;
    await client.end();
    process.exit();
  }
  const chosen = opt.owner ? owners.filter((o) => o.fingerprint === String(opt.owner).toLowerCase()) : owners;
  if (chosen.length !== 1) {
    fail(opt.owner
      ? "no active owner matches --owner"
      : `expected exactly one active owner, found ${owners.length}; run status and pass --owner=<fingerprint>`);
  }
  const owner = chosen[0].id;
  const facts = () => factsOf(owner);

  const voidLinks = () =>
    client.query("update auth.password_reset_tokens set used_at = now() where user_id = $1 and used_at is null", [owner]);

  if (action === "status") {
    console.log(JSON.stringify({ owner_accounts: owners.length, fingerprint: chosen[0].fingerprint, coach: true, owner: true, ...(await facts()) }, null, 2));
  } else if (action === "void") {
    const { rowCount } = await voidLinks();
    console.log(JSON.stringify({ voided_links: rowCount }));
  } else if (action === "temp-password") {
    // Two phases so the password is safely stored before the account depends on it:
    //   --phase=stage   writes the password to SECRET_OUT and its hash to HASH_OUT (both 0600); no database change
    //   --phase=commit  sets the hash from HASH_OUT on the account (refused if a password already exists)
    const before = await facts();
    if (before.password_set) fail("REFUSED: the account is already activated (a password exists). It is not reset without explicit authorization; use issue to send a password-reset link instead.", 3);
    if (opt.phase === "stage") {
      if (!process.env.SECRET_OUT || !process.env.HASH_OUT) fail("SECRET_OUT and HASH_OUT required");
      const password = temporaryPassword();
      writeFileSync(process.env.HASH_OUT, await passwordHash(password), { mode: 0o600 });
      writeFileSync(process.env.SECRET_OUT, password, { mode: 0o600 });
      console.log(JSON.stringify({ staged: true }));
    } else if (opt.phase === "commit") {
      if (!process.env.HASH_OUT) fail("HASH_OUT required");
      await q("select auth.set_initial_password($1, $2)", [owner, readFileSync(process.env.HASH_OUT, "utf8").trim()]);
      const after = await facts();
      console.log(JSON.stringify({ temporary_password_set: after.password_set, change_required: after.temporary_password,
        open_links: after.open_links, live_sessions: after.live_sessions }));
    } else fail("--phase=stage|commit required", 2);
  } else if (action === "reset-factor") {
    await client.query("begin");
    const { rowCount } = await client.query("delete from auth.totp_factors where user_id = $1", [owner]);
    await client.query("update auth.sessions set revoked_at = now() where user_id = $1 and revoked_at is null", [owner]);
    await client.query("commit");
    console.log(JSON.stringify({ authenticator_removed: rowCount === 1, sessions_signed_out: true }));
  } else if (action === "issue") {
    const deliver = opt.deliver;
    const hours = Math.min(Math.max(Number(opt.hours ?? 48) || 48, 1), 72);
    const appUrl = (process.env.APP_URL ?? "").trim().replace(/\/+$/, "");
    if (!/^https:\/\/[^/\s]+$/.test(appUrl)) fail("APP_URL must be the public https origin");
    if (deliver === "email" && !(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)) fail("email delivery is not configured");
    if (deliver === "file" && !process.env.LINK_OUT) fail("LINK_OUT required");
    if (deliver !== "email" && deliver !== "file") fail("--deliver=email|file required");

    const before = await facts();
    const id = randomUUID();
    const code = signed("recovery", id);
    const digest = createHash("sha256").update(code).digest("hex");
    const [{ expires }] = await q("select auth.issue_account_link($1, $2, $3, make_interval(hours => $4)) as expires",
      [owner, id, digest, hours]);
    const link = `${appUrl}/auth/callback#code=${encodeURIComponent(code)}`;
    const kind = before.password_set ? "reset" : "activation";

    let delivered = false;
    if (deliver === "email") {
      const [{ email }] = await q("select email from auth.users where id = $1", [owner]);
      const subject = kind === "activation" ? "הפעלת החשבון שלך באתר" : "בחירת סיסמה חדשה לחשבון שלך";
      const text = [
        "שלום אור,",
        "",
        kind === "activation"
          ? "החשבון שלך באתר מוכן. כדי להפעיל אותו צריך רק לבחור סיסמה."
          : "אפשר לבחור עכשיו סיסמה חדשה לחשבון שלך.",
        "",
        `${kind === "activation" ? "הפעלת החשבון" : "בחירת סיסמה חדשה"}: ${link}`,
        "",
        `הקישור אישי, עובד פעם אחת בלבד ותקף ${hours} שעות. אל תעבירי אותו לאף אחד.`,
        "אם לא ציפית להודעה הזו, אפשר להתעלם ממנה.",
      ].join("\n");
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [email], subject, text, html: renderEmailHtml({ subject, text, origin: appUrl }) }),
        signal: AbortSignal.timeout(10000),
      }).catch(() => null);
      delivered = Boolean(res?.ok);
      if (delivered) await client.query("update auth.password_reset_tokens set delivered_at = now() where id = $1", [id]);
      else console.error(`owner-account: email provider answered ${res ? res.status : "no response"}`);
    } else {
      writeFileSync(process.env.LINK_OUT, link + "\n", { mode: 0o600 });
      delivered = true;
    }
    if (!delivered) {
      await voidLinks();
      fail("delivery failed; the new link was voided");
    }
    console.log(JSON.stringify({ issued: kind, delivery: deliver, expires_at: expires, earlier_links_voided: true }));
  } else {
    fail("usage: owner-account.mjs status|issue --deliver=email|file [--hours=48]|void|temp-password|reset-factor [--owner=<fingerprint>]", 2);
  }
} finally {
  await client.end().catch(() => {});
}
