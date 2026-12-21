import "server-only";
import type { PoolClient } from "pg";
import { createHmac, timingSafeEqual } from "node:crypto";
import { withRequestContext } from "../lib/cloudsql-client";

const identity = { uid: null, role: "or_identity" } as const;
const MAX_TIMESTAMP_SKEW_SECONDS = 300;

export type ResendDeliveryStatus = "accepted" | "delivered" | "bounced" | "failed" | "complained";

const EVENT_STATUS_MAP: Record<string, ResendDeliveryStatus> = {
  "email.sent": "accepted",
  "email.delivered": "delivered",
  "email.delivery_delayed": "accepted",
  "email.bounced": "bounced",
  "email.failed": "failed",
  "email.complained": "complained",
};

// Serialize the webhook and the worker receipt even when no outbox row has
// the provider identifier yet. Both paths use separate READ COMMITTED statements.
export async function lockReceipt(db: PoolClient, id: string) {
  await db.query("select pg_advisory_xact_lock(hashtextextended('email_receipt:' || $1::text, 0))", [id]);
}

export async function reconcileReceipt(db: PoolClient, id: string) {
  // Prefer a terminal event over a delayed 'sent'. For equal timestamps,
  // retain complaints and bounces even when delivery events arrive later.
  const event = (await db.query<{event_type: string; occurred_at: string}>(
    `select event_type, occurred_at::text from auth.email_webhook_events
     where provider_message_id=$1 and event_type=any($2::text[])
     order by (event_type in ('email.sent','email.delivery_delayed')), occurred_at desc,
       case event_type when 'email.complained' then 1 when 'email.bounced' then 2
         when 'email.failed' then 3 else 4 end, svix_id
     limit 1`, [id, Object.keys(EVENT_STATUS_MAP)])).rows[0];
  if (!event) return;
  await db.query(
    `update auth.email_outbox set delivery_status=$2, delivery_updated_at=$3
     where provider='resend' and provider_message_id=$1 and status='sent'
       and (delivery_status='accepted' or delivery_updated_at is null
            or ($2 <> 'accepted' and delivery_updated_at <= $3))`,
    [id, EVENT_STATUS_MAP[event.event_type], event.occurred_at]);
}

export function validWebhookSecret(value: string | undefined): boolean {
  const key = value?.trim().replace(/^whsec_/, "");
  if (!key || !/^[A-Za-z0-9+/]+={0,2}$/.test(key)) return false;
  const bytes = Buffer.from(key, "base64");
  return bytes.length >= 16 && bytes.toString("base64").replace(/=+$/, "") === key.replace(/=+$/, "");
}

/**
 * Verify Svix webhook signature used by Resend (`svix-id`, `svix-timestamp`, `svix-signature`).
 * Fails closed if secret or headers are missing/invalid or timestamp is outside +/- 300s.
 */
export function verifySvixSignature(
  rawBody: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  secret: string | undefined,
  nowMs = Date.now(),
): { ok: true } | { ok: false; reason: string } {
  const trimmedSecret = secret?.trim();
  if (!trimmedSecret) return { ok: false, reason: "webhook_not_configured" };
  if (!validWebhookSecret(trimmedSecret)) return { ok: false, reason: "invalid_secret_format" };
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return { ok: false, reason: "missing_signature_headers" };

  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || !Number.isInteger(ts)) return { ok: false, reason: "invalid_timestamp" };
  const nowSec = Math.floor(nowMs / 1000);
  if (Math.abs(nowSec - ts) > MAX_TIMESTAMP_SKEW_SECONDS) {
    return { ok: false, reason: "timestamp_out_of_window" };
  }

  const rawKey = trimmedSecret.startsWith("whsec_") ? trimmedSecret.slice(6) : trimmedSecret;
  let keyBytes: Buffer;
  try {
    keyBytes = Buffer.from(rawKey, "base64");
  } catch {
    return { ok: false, reason: "invalid_secret_format" };
  }
  if (keyBytes.length === 0) return { ok: false, reason: "invalid_secret_format" };

  const signedContent = `${id}.${timestamp}.${rawBody}`;
  const expected = createHmac("sha256", keyBytes).update(signedContent, "utf8").digest();

  const signatures = signature.split(/\s+/).filter(Boolean);
  for (const part of signatures) {
    const [version, b64] = part.split(",", 2);
    if (version !== "v1" || !b64) continue;
    try {
      const candidate = Buffer.from(b64, "base64");
      if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) {
        return { ok: true };
      }
    } catch {
      // Ignore malformed candidate signature and check remaining parts.
    }
  }
  return { ok: false, reason: "signature_mismatch" };
}

export type ResendWebhookPayload = {
  type?: string;
  created_at?: string;
  data?: {
    email_id?: string;
  };
};

/**
 * Process a verified Resend webhook event with replay protection and out-of-order safety.
 */
export async function processResendWebhookEvent(
  svixId: string,
  payload: ResendWebhookPayload,
): Promise<{ status: "processed" | "duplicate" | "ignored"; deliveryStatus?: ResendDeliveryStatus }> {
  const eventType = String(payload.type ?? "");
  const messageId = payload.data?.email_id ? String(payload.data.email_id) : null;
  const occurredAt = payload.created_at && !Number.isNaN(Date.parse(payload.created_at))
    ? new Date(payload.created_at).toISOString()
    : new Date().toISOString();

  return withRequestContext(identity, async (db) => {
    if (messageId) await lockReceipt(db, messageId);
    const ins = await db.query<{ svix_id: string }>(
      `insert into auth.email_webhook_events (svix_id, event_type, provider_message_id, occurred_at)
       values ($1, $2, $3, $4)
       on conflict (svix_id) do nothing
       returning svix_id`,
      [svixId, eventType, messageId, occurredAt],
    );
    if (ins.rowCount === 0) return { status: "duplicate" };

    if (!Object.hasOwn(EVENT_STATUS_MAP, eventType) || !messageId) return { status: "ignored" };
    const mapped = EVENT_STATUS_MAP[eventType];
    await reconcileReceipt(db, messageId);
    return { status: "processed", deliveryStatus: mapped };
  });
}
