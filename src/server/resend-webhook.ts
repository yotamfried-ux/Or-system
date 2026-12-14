import "server-only";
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

const TERMINAL_STATUSES = new Set<string>(["delivered", "bounced", "failed", "complained"]);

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
    const ins = await db.query<{ svix_id: string }>(
      `insert into auth.email_webhook_events (svix_id, event_type, provider_message_id, occurred_at)
       values ($1, $2, $3, $4)
       on conflict (svix_id) do nothing
       returning svix_id`,
      [svixId, eventType, messageId, occurredAt],
    );
    if (ins.rowCount === 0) return { status: "duplicate" };

    const mapped = EVENT_STATUS_MAP[eventType];
    if (!mapped || !messageId) return { status: "ignored" };

    // Out-of-order protection: ignore older events or non-terminal downgrades after a terminal status.
    const isTerminal = TERMINAL_STATUSES.has(mapped);
    await db.query(
      `update auth.email_outbox
       set delivery_status = $2,
           delivery_updated_at = $3
       where provider_message_id = $1
         and (delivery_updated_at is null or delivery_updated_at <= $3)
         and ($4::boolean or delivery_status not in ('delivered', 'bounced', 'failed', 'complained'))`,
      [messageId, mapped, occurredAt, isTerminal],
    );

    return { status: "processed", deliveryStatus: mapped };
  });
}
