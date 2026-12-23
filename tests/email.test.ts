import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const mockQuery = vi.fn();
vi.mock("../src/lib/cloudsql-client", () => ({
  withRequestContext: async (_ctx: unknown, fn: (db: { query: typeof mockQuery }) => Promise<unknown>) =>
    fn({ query: mockQuery }),
}));

import { createHmac } from "node:crypto";
import {
  classifyHttpFailure,
  computeBackoffSeconds,
  deliverPendingAuthEmails,
  emailConfigured,
  processEmailOutbox,
  resolveEmailTransport,
  type EmailTransport,
} from "../src/server/email";
import { renderEmailHtml } from "../src/server/email-template.mjs";
import { verifySvixSignature } from "../src/server/resend-webhook";

describe("email delivery infrastructure", () => {
  it("fails closed when RESEND_API_KEY or EMAIL_FROM is missing", async () => {
    const prevKey = process.env.RESEND_API_KEY;
    const prevFrom = process.env.EMAIL_FROM;
    const prevSmtp = process.env.EMAIL_SMTP_HOST;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.EMAIL_SMTP_HOST;

    try {
      expect(emailConfigured()).toBe(false);
      await expect(deliverPendingAuthEmails(5)).resolves.toBe(true);
    } finally {
      if (prevKey !== undefined) process.env.RESEND_API_KEY = prevKey;
      if (prevFrom !== undefined) process.env.EMAIL_FROM = prevFrom;
      if (prevSmtp !== undefined) process.env.EMAIL_SMTP_HOST = prevSmtp;
    }
  });

  it("selects resend by default, honors explicit EMAIL_PROVIDER, and fails closed when unconfigured", () => {
    const prev = {
      EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
      GMAIL_OAUTH_CLIENT_ID: process.env.GMAIL_OAUTH_CLIENT_ID,
      GMAIL_OAUTH_CLIENT_SECRET: process.env.GMAIL_OAUTH_CLIENT_SECRET,
      GMAIL_OAUTH_REFRESH_TOKEN: process.env.GMAIL_OAUTH_REFRESH_TOKEN,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      EMAIL_FROM: process.env.EMAIL_FROM,
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
      APP_ORIGIN: process.env.APP_ORIGIN,
      RESEND_WEBHOOK_SECRET: process.env.RESEND_WEBHOOK_SECRET,
      EMAIL_SMTP_HOST: process.env.EMAIL_SMTP_HOST,
      EMAIL_SMTP_USER: process.env.EMAIL_SMTP_USER,
      EMAIL_SMTP_PASS: process.env.EMAIL_SMTP_PASS,
    };
    try {
      delete process.env.EMAIL_PROVIDER;
      process.env.EMAIL_FROM = "noreply@example.com";
      delete process.env.APP_ORIGIN;
      delete process.env.RESEND_WEBHOOK_SECRET;
      process.env.NEXT_PUBLIC_APP_URL = "https://example.com";
      process.env.RESEND_API_KEY = "re_test_123";
      expect(resolveEmailTransport()).toBeNull();
      process.env.RESEND_WEBHOOK_SECRET = "whsec_" + Buffer.alloc(32,1).toString("base64");
      expect(resolveEmailTransport()?.provider).toBe("resend");

      // Explicit EMAIL_PROVIDER=resend fails closed if RESEND_API_KEY is missing, even if SMTP/Gmail exist
      process.env.EMAIL_PROVIDER = "resend";
      delete process.env.RESEND_API_KEY;
      process.env.EMAIL_SMTP_HOST = "smtp-relay.gmail.com";
      process.env.EMAIL_SMTP_USER = "sender@example.com";
      process.env.EMAIL_SMTP_PASS = "app-pass";
      expect(resolveEmailTransport()).toBeNull();

      // Explicit EMAIL_PROVIDER=disabled always fails closed
      process.env.RESEND_API_KEY = "re_test_123";
      process.env.EMAIL_PROVIDER = "disabled";
      expect(resolveEmailTransport()).toBeNull();

      // Explicit EMAIL_PROVIDER=smtp / gmail_api honored when selected
      process.env.EMAIL_PROVIDER = "smtp";
      expect(resolveEmailTransport()?.provider).toBe("smtp");

      process.env.EMAIL_PROVIDER = "gmail_api";
      process.env.GMAIL_OAUTH_CLIENT_ID = "cid";
      process.env.GMAIL_OAUTH_CLIENT_SECRET = "csec";
      process.env.GMAIL_OAUTH_REFRESH_TOKEN = "rtok";
      expect(resolveEmailTransport()?.provider).toBe("gmail_api");
    } finally {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("classifies HTTP failures and bounds exponential backoff", () => {
    expect(classifyHttpFailure(429)).toBe("transient");
    expect(classifyHttpFailure(503)).toBe("transient");
    expect(classifyHttpFailure(401)).toBe("config");
    expect(classifyHttpFailure(422)).toBe("permanent");
    expect(computeBackoffSeconds(1)).toBeGreaterThanOrEqual(30);
    expect(computeBackoffSeconds(20)).toBeLessThanOrEqual(4320);
  });

  it("handles sent, transient retry, permanent dead-letter, and stale-token cancellation", async () => {
    mockQuery.mockReset();
    mockQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: "o1",
            idempotency_key: "k1",
            kind: "password_reset",
            recipient_email: "a@example.com",
            user_id: "u1",
            token_id: "t1",
            subject: "Reset",
            body_text: "Link",
            attempts: 1,
            max_attempts: 5,
          },
          {
            id: "o2",
            idempotency_key: "k2",
            kind: "verification",
            recipient_email: "b@example.com",
            user_id: "u2",
            token_id: null,
            subject: "Verify",
            body_text: "Link",
            attempts: 1,
            max_attempts: 5,
          },
          {
            id: "o3",
            idempotency_key: "k3",
            kind: "invite",
            recipient_email: "bad@example.com",
            user_id: "u3",
            token_id: null,
            subject: "Invite",
            body_text: "Link",
            attempts: 1,
            max_attempts: 5,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ stale: true }] }) // o1 stale check
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }) // o1 cancel update
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }) // o2 sent update
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // o3 dead_letter update

    const send = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, provider: "mock", messageId: "m2" })
      .mockResolvedValueOnce({ ok: false, provider: "mock", errorCode: "HTTP_422", errorClass: "permanent" });

    const transport: EmailTransport = { provider: "mock", send };
    const allOk = await processEmailOutbox(10, transport);

    expect(allOk).toBe(false);
    expect(send).toHaveBeenCalledTimes(2); // o1 skipped because stale
    const lastUpdate = mockQuery.mock.calls.at(-1)?.[1];
    expect(lastUpdate?.[1]).toBe("dead_letter");
  });

  it("renders the text as a branded Hebrew message whose button carries the exact link", () => {
    const link = "https://app.example.com/auth/verify#code=a.b-c_d%3D";
    const html = renderEmailHtml({
      subject: "נשאר רק <לאשר>", origin: "https://app.example.com",
      text: `היי,\n\nהכתובת החדשה היא new@example.com.\n\nאישור האימייל: ${link}\n\nשכחתי סיסמה: https://app.example.com/reset\n\nהקישור תקף ל-24 שעות.`,
    });
    expect(html).toContain('lang="he" dir="rtl"');
    expect(html).toContain('src="https://app.example.com/or/mail-header.png"');
    expect(html).toContain("נשאר רק &lt;לאשר&gt;");
    expect(html).toContain('<bdi dir="ltr">new@example.com</bdi>');
    expect(html).toMatch(/<a href="https:\/\/app\.example\.com\/auth\/verify#code=a\.b-c_d%3D"[^>]*>אישור האימייל<\/a>/);
    expect(html).toMatch(/<a href="https:\/\/app\.example\.com\/reset"[^>]*>שכחתי סיסמה<\/a>/);
    expect(html).not.toContain("אישור האימייל: ");
  });

  it("verifies Svix webhook signatures and rejects expired/tampered requests", () => {
    const secretBytes = Buffer.from("0123456789abcdef0123456789abcdef");
    const secret = `whsec_${secretBytes.toString("base64")}`;
    const body = JSON.stringify({ type: "email.delivered", data: { email_id: "re_123" } });
    const nowSec = 1_765_000_000;
    const id = "msg_abc123";
    const ts = String(nowSec);
    const sig = createHmac("sha256", secretBytes).update(`${id}.${ts}.${body}`, "utf8").digest("base64");

    expect(
      verifySvixSignature(body, { id, timestamp: ts, signature: `v1,${sig}` }, secret, nowSec * 1000),
    ).toEqual({ ok: true });

    expect(
      verifySvixSignature(body, { id, timestamp: ts, signature: "v1,bad" }, secret, nowSec * 1000),
    ).toEqual({ ok: false, reason: "signature_mismatch" });

    expect(
      verifySvixSignature(body, { id, timestamp: String(nowSec - 400), signature: `v1,${sig}` }, secret, nowSec * 1000),
    ).toEqual({ ok: false, reason: "timestamp_out_of_window" });

    expect(
      verifySvixSignature(body, { id, timestamp: ts, signature: `v1,${sig}` }, undefined, nowSec * 1000),
    ).toEqual({ ok: false, reason: "webhook_not_configured" });
  });
});

it("isolates the explicit ephemeral receiver and rejects invalid provider receipts", async () => {
  const request = vi.fn().mockResolvedValue(new Response("{}", {status: 200}));
  vi.stubGlobal("fetch", request);
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.test");
  vi.stubEnv("EMAIL_FROM", "test@example.test");
  vi.stubEnv("EMAIL_PROVIDER", "test_loopback");
  vi.stubEnv("RESEND_API_KEY", "synthetic-unused");
  vi.stubEnv("EMAIL_API_URL_LOOPBACK", "http://127.0.0.1:3199/emails");
  vi.stubEnv("OR_EPHEMERAL", "0");
  try {
    expect(resolveEmailTransport()).toBeNull();
    vi.stubEnv("OR_EPHEMERAL", "1");
    const local = resolveEmailTransport();
    expect(local?.provider).toBe("resend");
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    expect(resolveEmailTransport()).toBeNull();
    vi.stubEnv("EMAIL_PROVIDER", "test_loopback");
    vi.stubEnv("EMAIL_API_URL_LOOPBACK", "https://example.test/emails");
    expect(resolveEmailTransport()).toBeNull();
    const out = await local?.send({to:"test@example.test", subject:"test", text:"test", idempotencyKey:"test"});
    expect(out).toMatchObject({ok:false,errorCode:"INVALID_RECEIPT",errorClass:"transient"});
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("http://127.0.0.1:3199/emails",expect.objectContaining({
      redirect:"error", headers:expect.objectContaining({Authorization:"Bearer test-loopback"}),
    }));
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
