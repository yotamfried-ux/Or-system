import { lockReceipt, reconcileReceipt, validWebhookSecret } from "./resend-webhook";
import type { PoolClient } from "pg";
import {appOrigin} from "./app-origin";
import { renderEmailHtml } from "./email-template.mjs";
import "server-only";
import net from "node:net";
import tls from "node:tls";
import { withRequestContext } from "../lib/cloudsql-client";
import { randomUUID } from "node:crypto";
import { invitationProof, signed } from "./credentials.mjs";
import { composeGroupMail, stageGroupMail } from "./group-mail";
import { composeMoveRequests, stageMoveRequests } from "./move-mail";
import { composeWaiting, stageReminderMail } from "./reminders";

const identity = { uid: null, role: "or_identity" } as const;
const RESEND_ENDPOINT = "https://api.resend.com/emails";
/** Verification only: an isolated test may point delivery at a local receiver. Any non-loopback value is ignored,
 *  so this can never redirect real mail elsewhere. */
function endpoint(): string {
  const override = process.env.EMAIL_API_URL_LOOPBACK;
  if (!override || process.env.EMAIL_PROVIDER?.trim().toLowerCase() !== "test_loopback" ||
      process.env.OR_EPHEMERAL !== "1") return RESEND_ENDPOINT;
  try { const u = new URL(override); return u.protocol === "http:" && u.hostname === "127.0.0.1" ? u.href : RESEND_ENDPOINT; } catch { return RESEND_ENDPOINT; }
}

export type TransactionalEmailKind =
  | "verification"
  | "verification_resend"
  | "invite"
  | "activation"
  | "password_reset"
  | "email_change_new"
  | "email_change_notice"
  | "security_notice"
  | "reminder"
  | "workout_change"
  | "move_request"
  | "group_notice";

export type ErrorClass = "transient" | "permanent" | "config" | "unknown";

export type SendResult =
  | { ok: true; provider: string; messageId: string | null }
  | { ok: false; provider: string; errorCode: string; errorClass: ErrorClass; retryAfterSeconds?: number };

export type EmailTransport = {
  provider: string;
  send: (msg: { to: string; subject: string; text: string; idempotencyKey: string; unsubscribe?: string | null }) => Promise<SendResult>;
};

type OutboxRow = {
  lease_id: string;
  id: string;
  idempotency_key: string;
  kind: TransactionalEmailKind;
  recipient_email: string;
  user_id: string | null;
  token_id: string | null;
  subject: string;
  body_text: string;
  attempts: number;
  max_attempts: number;
};

type PendingTokenRow = {
  id: string;
  user_id: string;
  email: string;
  is_activation: boolean;
};

/** A screen that asks for the address, opened with it filled in. It is in the fragment, so no server or log sees it. */
function accountLink(appUrl: string, screen: "login" | "reset", email: string): string {
  return `${appUrl}/${screen}#email=${encodeURIComponent(email)}`;
}

function appBaseUrl(): string | null {
  return appOrigin();
}

export function classifyHttpFailure(status: number): ErrorClass {
  if (status === 429 || status === 408 || status >= 500) return "transient";
  if (status === 401 || status === 403) return "config";
  if (status >= 400 && status < 500) return "permanent";
  return "unknown";
}

export function computeBackoffSeconds(attempts: number, jitterRatio = 0.2): number {
  const base = Math.min(3600, 30 * 2 ** Math.max(0, attempts - 1));
  const jitter = Math.round(base * jitterRatio * Math.random());
  return base + jitter;
}

async function sendResend(
  target: string,
  apiKey: string,
  from: string,
  msg: { to: string; subject: string; text: string; idempotencyKey: string; unsubscribe?: string | null },
): Promise<SendResult> {
  try {
    const res = await fetch(target, {
      redirect: "error",
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": msg.idempotencyKey.slice(0, 256),
      },
      body: JSON.stringify({
        from,
        to: [msg.to],
        subject: msg.subject,
        text: msg.text,
        html: renderEmailHtml({ subject: msg.subject, text: msg.text, origin: appOrigin() }),
        // The mail program's own "unsubscribe" button (RFC 8058): one POST, without opening a page.
        ...(msg.unsubscribe && { headers: { "List-Unsubscribe": `<${msg.unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const body = (await res.json().catch(() => null)) as { id?: string } | null;
      if(typeof body?.id!=="string"||!body.id.trim()) return {ok:false,provider:"resend",errorCode:"INVALID_RECEIPT",errorClass:"transient"};
      return { ok: true, provider: "resend", messageId: body.id };
    }
    const retryRaw = res.headers.get("retry-after");
    const retryParsed = retryRaw ? Number(retryRaw) : NaN;
    const retryAfterSeconds = Number.isFinite(retryParsed) && retryParsed > 0 ? Math.min(3600, Math.ceil(retryParsed)) : undefined;
    return {
      ok: false,
      provider: "resend",
      errorCode: `HTTP_${res.status}`,
      errorClass: classifyHttpFailure(res.status),
      retryAfterSeconds,
    };
  } catch (err) {
    const code = err instanceof Error && err.name === "TimeoutError" ? "TIMEOUT" : "NETWORK_ERROR";
    return { ok: false, provider: "resend", errorCode: code, errorClass: "transient" };
  }
}

async function sendSmtp(
  cfg: { host: string; port: number; user: string; pass: string; from: string },
  msg: { to: string; subject: string; text: string },
): Promise<SendResult> {
  return new Promise((resolve) => {
    const useImplicitTls = cfg.port === 465;
    let settled = false;
    const done = (result: SendResult) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    const timeout = setTimeout(() => {
      done({ ok: false, provider: "smtp", errorCode: "SMTP_TIMEOUT", errorClass: "transient" });
    }, 8000);

    const handleSocket = (sock: net.Socket | tls.TLSSocket) => {
      let buf = "";
      let step = 0;
      const sendLine = (line: string) => sock.write(`${line}\r\n`);
      const body = [
        `From: ${cfg.from}`,
        `To: ${msg.to}`,
        `Subject: =?UTF-8?B?${Buffer.from(msg.subject, "utf8").toString("base64")}?=`,
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=UTF-8",
        "Content-Transfer-Encoding: base64",
        "",
        Buffer.from(msg.text, "utf8").toString("base64"),
        ".",
      ].join("\r\n");

      sock.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        const lines = buf.split("\r\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!/^\d{3} /.test(line)) continue;
          const code = Number(line.slice(0, 3));
          if (code >= 400) {
            clearTimeout(timeout);
            const cls: ErrorClass = code >= 500 ? (code === 535 ? "config" : "permanent") : "transient";
            return done({ ok: false, provider: "smtp", errorCode: `SMTP_${code}`, errorClass: cls });
          }
          if (step === 0) {
            step = 1;
            sendLine("EHLO or-system.local");
          } else if (step === 1 && !useImplicitTls) {
            step = 2;
            sendLine("STARTTLS");
          } else if ((step === 1 && useImplicitTls) || step === 2) {
            if (step === 2) {
              step = 3;
              const upgraded = tls.connect({ socket: sock, servername: cfg.host });
              upgraded.on("error", () => {
                clearTimeout(timeout);
                done({ ok: false, provider: "smtp", errorCode: "TLS_ERROR", errorClass: "transient" });
              });
              handleSocket(upgraded);
              sendLine("EHLO or-system.local");
              return;
            }
            step = 4;
            sendLine("AUTH LOGIN");
          } else if (step === 3) {
            step = 4;
            sendLine("AUTH LOGIN");
          } else if (step === 4) {
            step = 5;
            sendLine(Buffer.from(cfg.user, "utf8").toString("base64"));
          } else if (step === 5) {
            step = 6;
            sendLine(Buffer.from(cfg.pass, "utf8").toString("base64"));
          } else if (step === 6) {
            step = 7;
            sendLine(`MAIL FROM:<${cfg.from}>`);
          } else if (step === 7) {
            step = 8;
            sendLine(`RCPT TO:<${msg.to}>`);
          } else if (step === 8) {
            step = 9;
            sendLine("DATA");
          } else if (step === 9) {
            step = 10;
            sock.write(`${body}\r\n`);
          } else if (step === 10) {
            step = 11;
            sendLine("QUIT");
            clearTimeout(timeout);
            done({ ok: true, provider: "smtp", messageId: null });
          }
        }
      });

      sock.on("error", () => {
        clearTimeout(timeout);
        done({ ok: false, provider: "smtp", errorCode: "SMTP_SOCKET_ERROR", errorClass: "transient" });
      });
    };

    const socket = useImplicitTls
      ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host })
      : net.connect({ host: cfg.host, port: cfg.port });
    handleSocket(socket);
  });
}

async function sendGmailApi(
  cfg: { clientId: string; clientSecret: string; refreshToken: string; from: string },
  msg: { to: string; subject: string; text: string },
): Promise<SendResult> {
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        refresh_token: cfg.refreshToken,
        grant_type: "refresh_token",
      }).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!tokenRes.ok) {
      return {
        ok: false,
        provider: "gmail_api",
        errorCode: `OAUTH_${tokenRes.status}`,
        errorClass: tokenRes.status >= 500 || tokenRes.status === 429 ? "transient" : "config",
      };
    }
    const tokenJson = (await tokenRes.json().catch(() => null)) as { access_token?: string } | null;
    const accessToken = tokenJson?.access_token;
    if (!accessToken) {
      return { ok: false, provider: "gmail_api", errorCode: "OAUTH_NO_TOKEN", errorClass: "config" };
    }

    const mime = [
      `From: ${cfg.from}`,
      `To: ${msg.to}`,
      `Subject: =?UTF-8?B?${Buffer.from(msg.subject, "utf8").toString("base64")}?=`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      Buffer.from(msg.text, "utf8").toString("base64"),
    ].join("\r\n");

    const raw = Buffer.from(mime, "utf8").toString("base64url");
    const sendRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (sendRes.ok) {
      const body = (await sendRes.json().catch(() => null)) as { id?: string } | null;
      return { ok: true, provider: "gmail_api", messageId: body?.id ?? null };
    }
    return {
      ok: false,
      provider: "gmail_api",
      errorCode: `GMAIL_${sendRes.status}`,
      errorClass: classifyHttpFailure(sendRes.status),
    };
  } catch (err) {
    const code = err instanceof Error && err.name === "TimeoutError" ? "TIMEOUT" : "NETWORK_ERROR";
    return { ok: false, provider: "gmail_api", errorCode: code, errorClass: "transient" };
  }
}

export function resolveEmailTransport(): EmailTransport | null {
  const explicit = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (explicit === "disabled" || explicit === "none") return null;

  const from = process.env.EMAIL_FROM?.trim();
  const appUrl = appBaseUrl();
  if (!from || !appUrl) return null;

  // Verification-only loopback transport; endpoint() strictly rejects any non-127.0.0.1 URL.
  if (explicit === "test_loopback") {
    const loopback = endpoint();
    if (loopback === RESEND_ENDPOINT) return null;
    const testKey = "test-loopback";
    return { provider: "resend", send: (msg) => sendResend(loopback, testKey, from, msg) };
  }

  // Preferred and default production provider: Resend (fail closed if key missing; never silently falls back).
  if (process.env.EMAIL_API_URL_LOOPBACK) return null;
  if (!explicit || explicit === "resend") {
    const resendKey = process.env.RESEND_API_KEY?.trim();
    if (!resendKey || !/^re_\S+$/.test(resendKey) || !validWebhookSecret(process.env.RESEND_WEBHOOK_SECRET)) return null;
    if (!appUrl.startsWith("https://") || /[\r\n]/.test(from) || !/^[^@\s<>]+@[^@\s<>]+$/.test(from.match(/<([^<>]+)>$/)?.[1] ?? from)) return null;
    return { provider: "resend", send: (msg) => sendResend(RESEND_ENDPOINT, resendKey, from, msg) };
  }

  if (explicit === "gmail_api") {
    const gmailClientId = process.env.GMAIL_OAUTH_CLIENT_ID?.trim();
    const gmailClientSecret = process.env.GMAIL_OAUTH_CLIENT_SECRET?.trim();
    const gmailRefreshToken = process.env.GMAIL_OAUTH_REFRESH_TOKEN?.trim();
    if (!gmailClientId || !gmailClientSecret || !gmailRefreshToken) return null;
    return {
      provider: "gmail_api",
      send: (msg) =>
        sendGmailApi(
          { clientId: gmailClientId, clientSecret: gmailClientSecret, refreshToken: gmailRefreshToken, from },
          msg,
        ),
    };
  }

  if (explicit === "smtp") {
    const smtpHost = process.env.EMAIL_SMTP_HOST?.trim();
    const smtpUser = process.env.EMAIL_SMTP_USER?.trim();
    const smtpPass = process.env.EMAIL_SMTP_PASS?.trim();
    if (!smtpHost || !smtpUser || !smtpPass) return null;
    const port = Number(process.env.EMAIL_SMTP_PORT ?? 587);
    return {
      provider: "smtp",
      send: (msg) => sendSmtp({ host: smtpHost, port, user: smtpUser, pass: smtpPass, from }, msg),
    };
  }

  return null;
}

export function emailConfigured(): boolean {
  return resolveEmailTransport() !== null;
}

function buildAuthEmail(appUrl: string, tokenId: string, isActivation: boolean) {
  const code = signed("recovery", tokenId);
  const link = `${appUrl}/auth/callback#code=${encodeURIComponent(code)}`;
  const once = "הקישור תקף ל-20 דקות ולשימוש אחד.";
  if (isActivation) {
    return {
      subject: "החשבון שלך אצל אור מוכן",
      text: `היי,\n\nאור הזמינה אותך להתאמן איתה. כדי להיכנס לחשבון צריך רק לבחור סיסמה.\n\nהפעלת החשבון: ${link}\n\n${once}\nלא ציפית להזמנה? אפשר להתעלם מההודעה.\n`,
    };
  }
  return {
    subject: "בחירת סיסמה חדשה",
    text: `היי,\n\nקיבלנו בקשה לאיפוס הסיסמה לחשבון שלך אצל אור.\n\nבחירת סיסמה חדשה: ${link}\n\n${once}\nלא ביקשת לאפס? אפשר להתעלם מההודעה. הסיסמה שלך לא השתנתה.\n`,
  };
}

export async function enqueueTransactionalEmail(input: {
  idempotencyKey: string;
  kind: TransactionalEmailKind;
  recipientEmail: string;
  userId?: string | null;
  tokenId?: string | null;
  subject: string;
  bodyText: string;
}): Promise<boolean> {
  return withRequestContext(identity,db=>enqueueInTransaction(db,input));
}

export async function enqueueInTransaction(db:PoolClient,input:Parameters<typeof enqueueTransactionalEmail>[0]):Promise<boolean>{
    if(!input.idempotencyKey||input.idempotencyKey.length>256) throw Error("invalid_idempotency_key");
    const res = await db.query<{ id: string }>(
      `insert into auth.email_outbox
         (idempotency_key, kind, recipient_email, user_id, token_id, subject, body_text)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (idempotency_key) do nothing
       returning id`,
      [
        input.idempotencyKey,
        input.kind,
        input.recipientEmail,
        input.userId ?? null,
        input.tokenId ?? null,
        input.subject,
        input.bodyText,
      ],
    );
    return res.rowCount === 1;
}

type Written = Pick<OutboxRow, "recipient_email" | "subject" | "body_text"> & { unsubscribe?: string | null };
async function writeWaiting(row: OutboxRow): Promise<Written | null> {
  const origin = appBaseUrl();
  const mail = origin && await (row.kind === "move_request" ? composeMoveRequests : row.kind === "group_notice" ? composeGroupMail : composeWaiting)(row.id, origin);
  if (!mail) return null;
  await withRequestContext(identity, (db) => db.query(
    "update auth.email_outbox set recipient_email=$3, subject=$4, body_text=$5 where id=$1 and lease_id=$2",
    [row.id, row.lease_id, mail.to, mail.subject, mail.text]));
  return { recipient_email: mail.to, subject: mail.subject, body_text: mail.text, unsubscribe: mail.unsubscribe };
}

async function isStaleToken(row: OutboxRow): Promise<boolean> {
  if (!row.token_id) return false;
  if (row.kind === "password_reset" || row.kind === "activation" || row.kind === "invite") {
    return withRequestContext(identity, async (db) => {
      const res = await db.query<{ stale: boolean }>(
        `select (used_at is not null or expires_at <= now()) as stale
         from auth.password_reset_tokens where id = $1`,
        [row.token_id],
      );
      return res.rows[0]?.stale ?? true;
    });
  }
  if (row.kind === "verification" || row.kind === "verification_resend") {
    // A newer link for the same address voids this one (used_at), as does verification or expiry.
    return withRequestContext(identity, async (db) => {
      const res = await db.query<{ stale: boolean }>(
        "select (used_at is not null or expires_at <= now()) as stale from auth.registrations where id = $1",
        [row.token_id],
      );
      return res.rows[0]?.stale ?? true;
    });
  }
  if (row.kind === "email_change_new") {
    return withRequestContext(identity, async (db) => {
      const res = await db.query<{ stale: boolean }>(
        `select (used_at is not null or expires_at <= now()) as stale
         from auth.email_changes where id = $1`,
        [row.token_id],
      );
      return res.rows[0]?.stale ?? true;
    });
  }
  return false;
}

export async function processEmailOutbox(
  limit = 20,
  transportOverride?: EmailTransport | null,
  onlyKey: string | null = null,
): Promise<boolean> {
  return (await deliverBatch(limit, transportOverride, onlyKey)).ok;
}

async function deliverBatch(limit: number, transportOverride?: EmailTransport | null, onlyKey: string | null = null) {
  const transport = transportOverride === undefined ? resolveEmailTransport() : transportOverride;
  if (!transport) return {ok: true, count: 0};

  const claimed = await withRequestContext(identity, async (db) => {
    const res = await db.query<OutboxRow>("select * from auth.claim_mail($1,$2)", [limit,onlyKey]);
    return res.rows;
  });

  let allOk = true;
  for (const row of claimed) {
    // Reminders and changes get their text now, from what is true now. Nothing left to say: nothing is sent.
    const written: Written | null = row.kind === "reminder" || row.kind === "workout_change" || row.kind === "move_request" || row.kind === "group_notice" ? await writeWaiting(row) : row;
    if (!written || await isStaleToken(row)) {
      const cancelled = await withRequestContext(identity, (db) =>
        db.query(
          `update auth.email_outbox
           set status = 'cancelled', delivery_status = 'cancelled', delivery_updated_at = now(),
               cancelled_at = now(), locked_until = null, lease_id = null
           where id = $1 and status='sending' and lease_id=$2 and locked_until>clock_timestamp()`,
          [row.id,row.lease_id],
        ),
      );
      if(cancelled.rowCount!==1) allOk=false;
      continue;
    }

    const res:SendResult = await transport.send({
      to: written.recipient_email,
      subject: written.subject,
      text: written.body_text,
      idempotencyKey: row.idempotency_key,
      unsubscribe: written.unsubscribe,
    }).catch(():SendResult=>({ok:false,provider:transport.provider,errorClass:"transient",errorCode:"TRANSPORT_ERROR"}));

    if (res.ok) {
      const accepted=await withRequestContext(identity, async (db) => {
        const receipt = res.provider === "resend" && res.messageId;
        if (receipt) await lockReceipt(db, receipt);
        const ack=await db.query(
          `update auth.email_outbox
           set status = 'sent',
               delivery_status = 'accepted',
               delivery_updated_at = now(),
               sent_at = now(), locked_until = null, lease_id = null,
               provider = $2, provider_message_id = $3, last_error_code = null, last_error_class = null
           where id = $1 and status='sending' and lease_id=$4 and locked_until>clock_timestamp()`,
          [row.id, res.provider, res.messageId, row.lease_id],
        );
        if (ack.rowCount !== 1) return false;
        if (receipt) await reconcileReceipt(db, receipt);
        if (row.token_id && (row.kind === "password_reset" || row.kind === "activation" || row.kind === "invite")) {
          await db.query(
            "update auth.password_reset_tokens set delivered_at = coalesce(delivered_at, now()) where id = $1",
            [row.token_id],
          );
        } else if (row.token_id && (row.kind === "verification" || row.kind === "verification_resend")) {
          await db.query(
            "update auth.registrations set delivered_at = coalesce(delivered_at, now()) where id = $1",
            [row.token_id],
          );
        } else if (row.token_id && row.kind === "email_change_new") {
          await db.query(
            "update auth.email_changes set delivered_at = coalesce(delivered_at, now()) where id = $1",
            [row.token_id],
          );
        }
        return true;
      });
      if(!accepted) allOk=false;
    } else {
      allOk = false;
      const exhausted = res.errorClass === "permanent" || row.attempts >= row.max_attempts;
      const delay = Math.max(computeBackoffSeconds(row.attempts), res.retryAfterSeconds ?? 0);
      await withRequestContext(identity, (db) =>
        db.query(
          `update auth.email_outbox
           set status = $2,
               delivery_status = case when $2 = 'dead_letter' then 'failed' else delivery_status end,
               delivery_updated_at = case when $2 = 'dead_letter' then now() else delivery_updated_at end,
               locked_until = null, lease_id=null,
               provider = $3,
               last_error_code = $4,
               last_error_class = $5,
               dead_lettered_at = case when $2 = 'dead_letter' then now() else null end,
               next_attempt_at = case when $2 = 'failed' then now() + ($6 || ' seconds')::interval else next_attempt_at end
           where id = $1 and status='sending' and lease_id=$7 and locked_until>clock_timestamp()`,
          [row.id, exhausted ? "dead_letter" : "failed", res.provider, res.errorCode, res.errorClass, String(delay),row.lease_id],
        ),
      );
    }
  }

  return {ok: allOk, count: claimed.length};
}

// Stage inside the same identity transaction that generated the challenge.
// The provider call is deliberately deferred until commit has succeeded.
export async function stageAuthEmail(db:PoolClient,tokenId:string) {
  const appUrl=appBaseUrl();
  if (!appUrl||!emailConfigured()) return;
  const res = await db.query<PendingTokenRow>(
    `select t.id, t.user_id, u.email, (t.invitation_id is not null) as is_activation
     from auth.password_reset_tokens t
     join auth.users u on u.id = t.user_id
     where t.id = $1
       and t.delivered_at is null
       and t.used_at is null
       and t.expires_at > now()
       and u.deleted_at is null
       and u.banned_until is null`,
    [tokenId],
  );
  const row=res.rows[0];

  if (!row) return;
  const msg = buildAuthEmail(appUrl, row.id, row.is_activation);
  const idempotencyKey = `auth_token:${row.id}`;
  await enqueueInTransaction(db,{
    idempotencyKey,
    kind: row.is_activation ? "activation" : "password_reset",
    recipientEmail: row.email,
    userId: row.user_id,
    tokenId: row.id,
    subject: msg.subject,
    bodyText: msg.text,
  });
}

export async function deliverAuthEmailById(id:string):Promise<boolean> {
  const transport=resolveEmailTransport();
  return transport?deliverQueued(transport,`auth_token:${id}`):false;
}

/** Sends the coach's invitation. False means it did not leave now, so the coach still has to pass the link on. */
export async function deliverInvitation(input:{id:string;token:string;email:string}):Promise<boolean> {
  const transport=resolveEmailTransport(), appUrl=appBaseUrl();
  if(!transport||!appUrl) return false;
  const email=input.email.trim().toLowerCase();
  // In the fragment: neither the address nor the proof reaches a server log.
  const link=`${appUrl}/auth/invitation#code=${invitationProof(email,input.token)}&token=${input.token}&email=${encodeURIComponent(email)}`;
  return sendThroughOutbox(transport,{
    idempotencyKey:`invitation:${input.id}`,
    kind:"invite",
    recipientEmail:email,
    subject:"אור הזמינה אותך להתאמן איתה",
    bodyText:`היי,\n\nאור פתחה לך מקום במערכת האימונים שלה. נשאר לבחור סיסמה, וממשיכים ישר לשאלון ההיכרות.\n\nהצטרפות לאימונים: ${link}\n\nההזמנה תקפה לשבוע ומתאימה רק לכתובת הזאת.\nלא ציפית להזמנה? אפשר להתעלם מההודעה.\n`,
  });
}

/** One reminder for a mailed invitation that was not used. The key makes sure there is never a second one. */
export async function stageInvitationReminders(limit = 20): Promise<number> {
  const due = await withRequestContext(identity, async (db) =>
    (await db.query<{ id: string; recipient_email: string; link: string | null }>(
      "select id, recipient_email, link from auth.due_invitation_reminders($1)", [limit])).rows);
  let staged = 0;
  for (const row of due) {
    if (!row.link) continue;
    if (await enqueueTransactionalEmail({
      idempotencyKey: `invitation-reminder:${row.id}`,
      kind: "invite",
      recipientEmail: row.recipient_email,
      subject: "המקום שלך אצל אור עדיין מחכה",
      bodyText: `היי,\n\nלפני כמה ימים אור הזמינה אותך להתאמן איתה, והמקום עדיין שמור לך. נשאר לבחור סיסמה, וממשיכים ישר לשאלון ההיכרות.\n\nהצטרפות לאימונים: ${row.link}\n\nההזמנה תקפה לעוד ימים ספורים ומתאימה רק לכתובת הזאת. לא נשלח תזכורת נוספת.\nלא מתאים לך? אפשר להתעלם מההודעה.\n`,
    })) staged++;
  }
  return staged;
}

/** Drains pending auth emails (outbox + any un-enqueued tokens) up to `limit`. */
export async function deliverPendingAuthEmails(limit = 20): Promise<boolean> {
  const deadline = Date.now() + 35_000;
  const transport = resolveEmailTransport();
  const appUrl = appBaseUrl();
  if (!transport || !appUrl) {
    const provider = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
    return provider === "disabled" || provider === "none" ||
      (!provider && !process.env.RESEND_API_KEY && !process.env.EMAIL_FROM && !process.env.EMAIL_API_URL_LOOPBACK);
  }

  const rows = await withRequestContext(identity, async (db) => {
    const res = await db.query<PendingTokenRow>(
      `select t.id, t.user_id, u.email, (t.invitation_id is not null) as is_activation
       from auth.password_reset_tokens t
       join auth.users u on u.id = t.user_id
       where t.delivered_at is null
         and t.used_at is null
         and t.expires_at > now()
         and u.deleted_at is null
         and u.banned_until is null
         and not exists(select from auth.email_outbox o where o.idempotency_key='auth_token:'||t.id)
       order by t.created_at asc
       limit $1`,
      [limit],
    );
    return res.rows;
  });

  for (const row of rows) {
    const msg = buildAuthEmail(appUrl, row.id, row.is_activation);
    await enqueueTransactionalEmail({
      idempotencyKey: `auth_token:${row.id}`,
      kind: row.is_activation ? "activation" : "password_reset",
      recipientEmail: row.email,
      userId: row.user_id,
      tokenId: row.id,
      subject: msg.subject,
      bodyText: msg.text,
    });
  }

  await stageInvitationReminders(limit);
  await stageReminderMail();
  await stageMoveRequests();
  await stageGroupMail();

  // Claim one at a time so the scheduler never abandons a batch when
  // its request budget runs out. Leave time for the last send and heartbeat.
  for (let i = 0; i < limit; i++) {
    if (Date.now() >= deadline) return false;
    const batch = await deliverBatch(1, transport);
    if (!batch.ok) return false;
    if (!batch.count) break;
  }
  return true;
}

export async function stageEmailChange(db:PoolClient,requestId:string) {
  const appUrl=appBaseUrl();
  if(!appUrl||!emailConfigured()) return;
  const row=(
      await db.query<{ id: string; user_id: string; new_email: string; email: string }>(
        `select c.id, c.user_id, c.new_email, u.email from auth.email_changes c join auth.users u on u.id = c.user_id
         where c.id = $1 and c.used_at is null and c.delivered_at is null and c.expires_at > now()`,
        [requestId],
      )
    ).rows[0];
  if (!row) return;

  const link = `${appUrl}/auth/email#code=${encodeURIComponent(signed("email-change", row.id))}`;
  await enqueueInTransaction(db,{
    idempotencyKey: `email_change_new:${row.id}`,
    kind: "email_change_new",
    recipientEmail: row.new_email,
    userId: row.user_id,
    tokenId: row.id,
    subject: "אישור כתובת האימייל החדשה",
    bodyText: `היי,\n\nביקשת שהכניסה לחשבון שלך אצל אור תהיה מעכשיו עם הכתובת הזאת. נשאר רק לאשר.\n\nאישור הכתובת החדשה: ${link}\n\nהקישור תקף ל-20 דקות ולשימוש אחד. אחרי האישור זו הכתובת לכניסה לחשבון.\nלא ביקשת את השינוי? אפשר להתעלם מההודעה, והכתובת לא תשתנה.\n`,
  });
  await enqueueInTransaction(db,{
    idempotencyKey: `email_change_notice:${row.id}`,
    kind: "email_change_notice",
    recipientEmail: row.email,
    userId: row.user_id,
    tokenId: row.id,
    subject: "בקשה לשינוי כתובת האימייל שלך",
    bodyText: `היי,\n\nקיבלנו בקשה להחליף את כתובת האימייל של החשבון שלך אצל אור לכתובת ${row.new_email}.\nהשינוי ייכנס לתוקף רק אחרי אישור מהכתובת החדשה.\n\nאם ביקשת את זה, אין צורך לעשות דבר. אם לא, כדאי לבחור סיסמה חדשה עכשיו ולעדכן את אור.\n\nבחירת סיסמה חדשה: ${accountLink(appUrl,"reset",row.email)}\n`,
  });
}

export async function deliverEmailChange(id:string):Promise<boolean> {
  const transport=resolveEmailTransport();
  if(!transport) return false;
  const confirmation=await deliverQueued(transport,`email_change_new:${id}`);
  await deliverQueued(transport,`email_change_notice:${id}`);
  return confirmation;
}

// ---- self-service registration and account-security notices ------------------------------------------------
// These go through the outbox like every other transactional email. Each call reports success only when its own
// message was accepted by the transport now; a failed attempt stays in the outbox for the scheduled retry, but the
// visitor is never told an email was sent when it was not.

async function sendThroughOutbox(transport: EmailTransport, input: Parameters<typeof enqueueTransactionalEmail>[0]): Promise<boolean> {
  await enqueueTransactionalEmail(input);
  return deliverQueued(transport,input.idempotencyKey);
}

async function deliverQueued(transport:EmailTransport,key:string):Promise<boolean>{
  await processEmailOutbox(1, transport, key);
  const status = await withRequestContext(identity, async (db) =>
    (await db.query<{ status: string }>("select status from auth.email_outbox where idempotency_key = $1", [key])).rows[0]?.status);
  return status === "sent";
}

export async function stageRegistration(db:PoolClient,registrationId:string,resend=false) {
  const appUrl=appBaseUrl();
  if(!appUrl||!emailConfigured()) throw Error("email_unconfigured");
  const row=
    (await db.query<{ id: string; email: string; display_name: string }>(
      `select id, email, display_name from auth.registrations
       where id = $1 and used_at is null and delivered_at is null and expires_at > now()`,
      [registrationId],
    )).rows[0];
  if (!row) throw Error("registration_unavailable");
  const link = `${appUrl}/auth/verify#code=${encodeURIComponent(signed("registration", row.id))}`;
  // Anyone can type a name here, so only a plain one goes into the message. A link in it would be sent under our name.
  const first = row.display_name.trim().split(/\s+/)[0];
  const greeting = /^[\p{L}\p{M}'"׳״-]{1,30}$/u.test(first) ? `היי ${first}` : "היי";
  await enqueueInTransaction(db, {
    idempotencyKey: `registration:${row.id}`,
    kind: resend ? "verification_resend" : "verification",
    recipientEmail: row.email,
    tokenId: row.id,
    subject: "נשאר רק לאשר את האימייל",
    bodyText:
      `${greeting},\n\nכיף שהצטרפת. כדי לפתוח את החשבון שלך אצל אור צריך רק לאשר את כתובת האימייל. ` +
      `מיד אחר כך ממשיכים לשאלון ההיכרות.\n\nאישור האימייל: ${link}\n\n` +
      `הקישור תקף ל-24 שעות ולשימוש אחד.\nלא ביקשת לפתוח חשבון? אפשר להתעלם מההודעה. שום חשבון לא ייפתח בלי האישור.\n`,
  });
}

export async function deliverRegistration(id:string):Promise<boolean> {
  const transport=resolveEmailTransport();
  return transport?deliverQueued(transport,`registration:${id}`):false;
}

/** Someone tried to register an address that already has an account: tell the owner of the mailbox, not the visitor. */
export async function deliverExistingAccountNotice(email: string): Promise<boolean> {
  const transport = resolveEmailTransport();
  const appUrl = appBaseUrl();
  if (!transport || !appUrl) return false;
  return sendThroughOutbox(transport, {
    idempotencyKey: `existing_account:${randomUUID()}`,
    kind: "security_notice",
    recipientEmail: email,
    subject: "כבר יש לך חשבון אצל אור",
    bodyText:
      `היי,\n\nקיבלנו בקשה לפתוח חשבון חדש עם כתובת האימייל הזאת, אבל כבר יש לך חשבון שמשויך אליה. אפשר פשוט להיכנס.\n\n` +
      `כניסה לחשבון: ${accountLink(appUrl,"login",email)}\n\nשכחתי סיסמה: ${accountLink(appUrl,"reset",email)}\n\nלא ביקשת לפתוח חשבון? אפשר להתעלם מההודעה. החשבון שלך לא השתנה.\n`,
  }).catch(() => false);
}

const securityText: Record<"password_changed" | "factor_removed" | "passkey_added", [string, string]> = {
  password_changed: ["הסיסמה לחשבון שלך שונתה", "הסיסמה לחשבון שלך אצל אור שונתה עכשיו, וכל המכשירים האחרים נותקו."],
  factor_removed: ["אפליקציית האימות נותקה מהחשבון", "אפליקציית האימות נותקה מהחשבון שלך אצל אור. מעכשיו הכניסה היא עם סיסמה בלבד."],
  passkey_added: ["הופעלה כניסה מהירה לחשבון", "לחשבון שלך אצל אור נוספה כניסה מהירה ממכשיר, עם טביעת אצבע, זיהוי פנים או נעילת מסך. אפשר לבטל אותה בעמוד \"החשבון שלי\"."],
};

/** Best-effort account-security notice to the account's address. Never contains a link that grants access. */
export async function deliverSecurityNotice(email: string, kind: keyof typeof securityText): Promise<boolean> {
  const transport = resolveEmailTransport();
  const appUrl = appBaseUrl();
  if (!transport || !appUrl) return false;
  const [subject, body] = securityText[kind];
  return sendThroughOutbox(transport, {
    idempotencyKey: `security:${kind}:${randomUUID()}`,
    kind: "security_notice",
    recipientEmail: email,
    subject,
    bodyText: `היי,\n\n${body}\n\nאם עשית את זה, הכול בסדר ואין צורך לעשות דבר. אם לא, כדאי לבחור סיסמה חדשה עכשיו ולכתוב לאור.\n\nבחירת סיסמה חדשה: ${accountLink(appUrl,"reset",email)}\n`,
  }).catch(() => false);
}

// Counts only. A provider acknowledgement is distinct from inbox delivery.
export async function emailQueueHealth() {
  return withRequestContext(identity, async db => (await db.query<{
    due: number; expired: number; dead: number; adverse: number;
  }>(`select
      count(*) filter(where status in ('failed','queued') and next_attempt_at<=now())::int due,
      count(*) filter(where status='sending' and locked_until<=now())::int expired,
      count(*) filter(where dead_lettered_at>=now()-interval '1 hour')::int dead,
      count(*) filter(where delivery_status in ('complained','bounced','failed')
        and delivery_updated_at>=now()-interval '1 hour')::int adverse
    from auth.email_outbox
    where status in ('failed','queued','sending') or dead_lettered_at>=now()-interval '1 hour'
      or (delivery_status in ('complained','bounced','failed') and delivery_updated_at>=now()-interval '1 hour')`)).rows[0]);
}
