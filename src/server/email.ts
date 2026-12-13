import "server-only";
import { withRequestContext } from "../lib/cloudsql-client";
import { signed } from "./credentials.mjs";

const identity = { uid: null, role: "or_identity" } as const;
const RESEND_ENDPOINT = "https://api.resend.com/emails";
/** Verification only: an isolated test may point delivery at a local receiver. Any non-loopback value is ignored,
 *  so this can never redirect real mail elsewhere. */
function endpoint(): string {
  const override = process.env.EMAIL_API_URL_LOOPBACK;
  if (!override) return RESEND_ENDPOINT;
  try { const u = new URL(override); return u.protocol === "http:" && u.hostname === "127.0.0.1" ? u.href : RESEND_ENDPOINT; } catch { return RESEND_ENDPOINT; }
}

type PendingTokenRow = {
  id: string;
  email: string;
  is_activation: boolean;
};

function emailConfig(): { apiKey: string; from: string; appUrl: string } | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!apiKey || !from || !appUrl) return null;
  return { apiKey, from, appUrl: appUrl.replace(/\/+$/, "") };
}

export function emailConfigured(): boolean {
  return emailConfig() !== null;
}

async function sendResendEmail(
  cfg: { apiKey: string; from: string },
  to: string,
  subject: string,
  text: string,
): Promise<boolean> {
  const res = await fetch(endpoint(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: cfg.from, to: [to], subject, text }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  return res.ok;
}

function buildAuthEmail(appUrl: string, tokenId: string, isActivation: boolean) {
  const code = signed("recovery", tokenId);
  const link = `${appUrl}/auth/callback#code=${encodeURIComponent(code)}`;
  if (isActivation) {
    return {
      subject: "Or-system — הפעלת חשבון",
      text: `הוזמנת להצטרף לאימונים עם אור.\nלהפעלת החשבון והגדרת סיסמה, יש להיכנס לקישור (תקף ל-20 דקות):\n${link}\n`,
    };
  }
  return {
    subject: "Or-system — איפוס סיסמה",
    text: `התקבלה בקשה לאיפוס סיסמה בחשבונך.\nלהגדרת סיסמה חדשה, יש להיכנס לקישור (תקף ל-20 דקות):\n${link}\nאם לא ביקשת זאת, ניתן להתעלם מהודעה זו.\n`,
  };
}

/** Delivers a single pending auth challenge email if configured and not yet sent. */
export async function deliverAuthEmailById(tokenId: string): Promise<boolean> {
  const cfg = emailConfig();
  if (!cfg) return false;

  const row = await withRequestContext(identity, async (db) => {
    const res = await db.query<PendingTokenRow>(
      `select t.id, u.email, (t.invitation_id is not null) as is_activation
       from auth.password_reset_tokens t
       join auth.users u on u.id = t.user_id
       where t.id = $1
         and t.delivered_at is null
         and t.used_at is null
         and t.expires_at > now()
         and u.deleted_at is null
         and u.banned_until is null
       limit 1`,
      [tokenId],
    );
    return res.rows[0] ?? null;
  });

  if (!row) return false;
  const msg = buildAuthEmail(cfg.appUrl, row.id, row.is_activation);
  const sent = await sendResendEmail(cfg, row.email, msg.subject, msg.text).catch(() => false);
  if (!sent) return false;

  await withRequestContext(identity, (db) =>
    db.query("update auth.password_reset_tokens set delivered_at = now() where id = $1 and delivered_at is null", [row.id]),
  );
  return true;
}

/** Delivers up to `limit` queued auth emails. No-op when email provider is unconfigured. */
export async function deliverPendingAuthEmails(limit = 20): Promise<boolean> {
  const cfg = emailConfig();
  if (!cfg) return true;

  const rows = await withRequestContext(identity, async (db) => {
    const res = await db.query<PendingTokenRow>(
      `select t.id, u.email, (t.invitation_id is not null) as is_activation
       from auth.password_reset_tokens t
       join auth.users u on u.id = t.user_id
       where t.delivered_at is null
         and t.used_at is null
         and t.expires_at > now()
         and u.deleted_at is null
         and u.banned_until is null
       order by t.created_at asc
       limit $1`,
      [limit],
    );
    return res.rows;
  });

  let allOk = true;
  for (const row of rows) {
    const msg = buildAuthEmail(cfg.appUrl, row.id, row.is_activation);
    const sent = await sendResendEmail(cfg, row.email, msg.subject, msg.text).catch(() => false);
    if (sent) {
      await withRequestContext(identity, (db) =>
        db.query("update auth.password_reset_tokens set delivered_at = now() where id = $1 and delivered_at is null", [row.id]),
      );
    } else {
      allOk = false;
    }
  }
  return allOk;
}

/** Sends the address-change confirmation to the NEW mailbox, and a notice to the current one. */
export async function deliverEmailChange(requestId: string): Promise<boolean> {
  const cfg = emailConfig();
  if (!cfg) return false;
  const row = await withRequestContext(identity, async (db) =>
    (await db.query<{ id: string; new_email: string; email: string }>(
      `select c.id, c.new_email, u.email from auth.email_changes c join auth.users u on u.id = c.user_id
       where c.id = $1 and c.used_at is null and c.delivered_at is null and c.expires_at > now()`,
      [requestId],
    )).rows[0] ?? null,
  );
  if (!row) return false;
  const link = `${cfg.appUrl}/auth/email#code=${encodeURIComponent(signed("email-change", row.id))}`;
  const sent = await sendResendEmail(cfg, row.new_email, "אישור כתובת אימייל חדשה לחשבון",
    `התקבלה בקשה להעביר את הכניסה לחשבון שלך אצל אור לכתובת הזאת.\nלאישור, יש להיכנס לקישור (תקף ל-30 דקות, לשימוש אחד):\n${link}\nאם לא ביקשת זאת, אפשר להתעלם מההודעה. שום דבר לא ישתנה.\n`,
  ).catch(() => false);
  if (!sent) return false;
  await sendResendEmail(cfg, row.email, "בקשה לשינוי כתובת האימייל בחשבון",
    "התקבלה בקשה להעביר את הכניסה לחשבון שלך לכתובת אחרת. השינוי ייכנס לתוקף רק אחרי אישור מהכתובת החדשה.\nאם לא ביקשת זאת, כדאי להחליף סיסמה מיד בהגדרות החשבון.\n",
  ).catch(() => false);
  await withRequestContext(identity, (db) => db.query("update auth.email_changes set delivered_at = now() where id = $1", [row.id]));
  return true;
}

// ---- self-service registration and account-security notices ------------------------------------------------

/** Sends the verification link of a pending registration (24 h, single use). False if not configured or not sent. */
export async function deliverRegistration(registrationId: string): Promise<boolean> {
  const cfg = emailConfig();
  if (!cfg) return false;
  const row = await withRequestContext(identity, async (db) =>
    (await db.query<{ id: string; email: string; display_name: string }>(
      `select id, email, display_name from auth.registrations
       where id = $1 and used_at is null and delivered_at is null and expires_at > now()`,
      [registrationId],
    )).rows[0] ?? null,
  );
  if (!row) return false;
  const link = `${cfg.appUrl}/auth/verify#code=${encodeURIComponent(signed("registration", row.id))}`;
  const first = row.display_name.split(" ")[0];
  const sent = await sendResendEmail(cfg, row.email, "אישור כתובת האימייל · החשבון אצל אור",
    `היי ${first},\n\nכדי להשלים את פתיחת החשבון, יש לאשר את כתובת האימייל בקישור הזה (תקף ל-24 שעות, לשימוש אחד):\n${link}\n\n` +
    `אחרי האישור נכנסים ישר לחשבון וממשיכים לשאלון ההיכרות.\nאם לא ביקשת לפתוח חשבון, אפשר להתעלם מההודעה. שום חשבון לא ייפתח בלי האישור.\n`,
  ).catch(() => false);
  if (!sent) return false;
  await withRequestContext(identity, (db) => db.query("update auth.registrations set delivered_at = now() where id = $1 and delivered_at is null", [row.id]));
  return true;
}

/** Someone tried to register an address that already has an account: tell the owner of the mailbox, not the visitor. */
export async function deliverExistingAccountNotice(email: string): Promise<boolean> {
  const cfg = emailConfig();
  if (!cfg) return false;
  return sendResendEmail(cfg, email, "כבר יש לך חשבון אצל אור",
    `התקבלה בקשה לפתוח חשבון חדש עם כתובת האימייל הזאת, אבל כבר קיים חשבון שמשויך אליה.\n\n` +
    `כניסה לחשבון: ${cfg.appUrl}/login\nשכחת סיסמה? ${cfg.appUrl}/reset\n\nאם לא ביקשת זאת, אפשר להתעלם מההודעה. החשבון שלך לא השתנה.\n`,
  ).catch(() => false);
}

const securityText: Record<"password_changed" | "factor_removed", [string, string]> = {
  password_changed: ["הסיסמה לחשבון שלך שונתה", "הסיסמה לחשבון שלך אצל אור שונתה עכשיו, וכל המכשירים האחרים נותקו."],
  factor_removed: ["אפליקציית האימות נותקה מהחשבון", "אפליקציית האימות נותקה מהחשבון שלך אצל אור. מעכשיו הכניסה היא עם סיסמה בלבד."],
};

/** Best-effort account-security notice to the account's address. Never contains a link that grants access. */
export async function deliverSecurityNotice(email: string, kind: keyof typeof securityText): Promise<boolean> {
  const cfg = emailConfig();
  if (!cfg) return false;
  const [subject, body] = securityText[kind];
  return sendResendEmail(cfg, email, subject,
    `${body}\n\nאם זה היית את/ה, אין צורך לעשות דבר.\nאם לא, כדאי לבחור סיסמה חדשה מיד: ${cfg.appUrl}/reset\nולכתוב לאור.\n`,
  ).catch(() => false);
}
