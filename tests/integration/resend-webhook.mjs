import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

const app = process.env.OR_TEST_APP_URL;
const db = process.env.OR_TEST_DB_URL;

function sql(statement) {
  return execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", statement], { encoding: "utf8" }).trim();
}

function signSvix(id, ts, body, secret) {
  const raw = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const key = Buffer.from(raw, "base64");
  const sig = createHmac("sha256", key).update(`${id}.${ts}.${body}`, "utf8").digest("base64");
  return `v1,${sig}`;
}

test("Resend webhook enforces Svix signatures, replay protection, and out-of-order delivery states", async () => {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) {
    const res = await fetch(`${app}/api/v1/webhooks/resend`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(res.status, 503);
    return;
  }

  const msgId = `re_${randomUUID().slice(0, 12)}`;
  const idem = `webhook-test:${randomUUID()}`;
  sql(`insert into auth.email_outbox (idempotency_key, kind, recipient_email, subject, body_text, status, delivery_status, provider, provider_message_id, sent_at)
       values ('${idem}', 'activation', 'wh@example.test', 'Test', 'Body', 'sent', 'accepted', 'resend', '${msgId}', now());`);

  const nowSec = Math.floor(Date.now() / 1000);
  const deliveredBody = JSON.stringify({
    type: "email.delivered",
    created_at: new Date(nowSec * 1000).toISOString(),
    data: { email_id: msgId },
  });

  // Invalid signature rejected
  const badRes = await fetch(`${app}/api/v1/webhooks/resend`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "svix-id": `msg_${randomUUID()}`,
      "svix-timestamp": String(nowSec),
      "svix-signature": "v1,invalid",
    },
    body: deliveredBody,
  });
  assert.equal(badRes.status, 401);

  // Valid delivered event accepted
  const svixId1 = `msg_${randomUUID()}`;
  const okRes = await fetch(`${app}/api/v1/webhooks/resend`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "svix-id": svixId1,
      "svix-timestamp": String(nowSec),
      "svix-signature": signSvix(svixId1, String(nowSec), deliveredBody, secret),
    },
    body: deliveredBody,
  });
  assert.equal(okRes.status, 200);
  assert.equal((await okRes.json()).deliveryStatus, "delivered");
  assert.equal(sql(`select delivery_status from auth.email_outbox where idempotency_key = '${idem}'`), "delivered");

  // Replay of same svix-id returns duplicate
  const dupRes = await fetch(`${app}/api/v1/webhooks/resend`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "svix-id": svixId1,
      "svix-timestamp": String(nowSec),
      "svix-signature": signSvix(svixId1, String(nowSec), deliveredBody, secret),
    },
    body: deliveredBody,
  });
  assert.equal(dupRes.status, 200);
  assert.equal((await dupRes.json()).status, "duplicate");

  // Out-of-order earlier email.sent event does not downgrade terminal 'delivered'
  const svixId2 = `msg_${randomUUID()}`;
  const olderBody = JSON.stringify({
    type: "email.sent",
    created_at: new Date((nowSec - 60) * 1000).toISOString(),
    data: { email_id: msgId },
  });
  const oooRes = await fetch(`${app}/api/v1/webhooks/resend`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "svix-id": svixId2,
      "svix-timestamp": String(nowSec),
      "svix-signature": signSvix(svixId2, String(nowSec), olderBody, secret),
    },
    body: olderBody,
  });
  assert.equal(oooRes.status, 200);
  assert.equal(sql(`select delivery_status from auth.email_outbox where idempotency_key = '${idem}'`), "delivered");
});
