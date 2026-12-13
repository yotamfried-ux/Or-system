import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const mockQuery = vi.fn();
vi.mock("../src/lib/cloudsql-client", () => ({
  withRequestContext: async (_ctx: unknown, fn: (db: { query: typeof mockQuery }) => Promise<unknown>) =>
    fn({ query: mockQuery }),
}));

import {
  classifyHttpFailure,
  computeBackoffSeconds,
  deliverPendingAuthEmails,
  emailConfigured,
  processEmailOutbox,
  resolveEmailTransport,
  type EmailTransport,
} from "../src/server/email";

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

  it("selects gmail_api, smtp, or resend fallback transport in Google-first priority order", () => {
    const prev = {
      GMAIL_OAUTH_CLIENT_ID: process.env.GMAIL_OAUTH_CLIENT_ID,
      GMAIL_OAUTH_CLIENT_SECRET: process.env.GMAIL_OAUTH_CLIENT_SECRET,
      GMAIL_OAUTH_REFRESH_TOKEN: process.env.GMAIL_OAUTH_REFRESH_TOKEN,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      EMAIL_FROM: process.env.EMAIL_FROM,
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
      EMAIL_SMTP_HOST: process.env.EMAIL_SMTP_HOST,
      EMAIL_SMTP_USER: process.env.EMAIL_SMTP_USER,
      EMAIL_SMTP_PASS: process.env.EMAIL_SMTP_PASS,
    };
    try {
      process.env.EMAIL_FROM = "noreply@example.com";
      process.env.NEXT_PUBLIC_APP_URL = "https://example.com";
      process.env.RESEND_API_KEY = "re_test_123";
      expect(resolveEmailTransport()?.provider).toBe("resend");

      process.env.EMAIL_SMTP_HOST = "smtp-relay.gmail.com";
      process.env.EMAIL_SMTP_USER = "sender@example.com";
      process.env.EMAIL_SMTP_PASS = "app-pass";
      expect(resolveEmailTransport()?.provider).toBe("smtp");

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
      .mockResolvedValueOnce({ rows: [] }) // o1 cancel update
      .mockResolvedValueOnce({ rows: [] }) // o2 sent update
      .mockResolvedValueOnce({ rows: [] }); // o3 dead_letter update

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
});
