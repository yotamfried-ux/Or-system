import "server-only";
import { withRequestContext } from "../lib/cloudsql-client";
import { signed } from "./credentials.mjs";

const identity = { uid: null, role: "or_identity" } as const;
const RESEND_ENDPOINT = "https://api.resend.com/emails";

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
  const res = await fetch(RESEND_ENDPOINT, {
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
