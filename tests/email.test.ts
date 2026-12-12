import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { emailConfigured, deliverPendingAuthEmails } from "../src/server/email";

describe("email delivery infrastructure", () => {
  it("fails closed when RESEND_API_KEY or EMAIL_FROM is missing", async () => {
    const prevKey = process.env.RESEND_API_KEY;
    const prevFrom = process.env.EMAIL_FROM;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;

    try {
      expect(emailConfigured()).toBe(false);
      await expect(deliverPendingAuthEmails(5)).resolves.toBe(true);
    } finally {
      if (prevKey !== undefined) process.env.RESEND_API_KEY = prevKey;
      if (prevFrom !== undefined) process.env.EMAIL_FROM = prevFrom;
    }
  });
});

// intentional ci rejection check
it('intentional failure', () => { expect(1).toBe(2); });

