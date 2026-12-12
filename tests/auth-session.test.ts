import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionCookie,
  verifySessionCookie,
} = await import("../src/lib/auth/session");

describe("session cookie helper", () => {
  let previousSecret: string | undefined;

  beforeEach(() => {
    previousSecret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = "test-session-secret-0123456789abcdef";
  });

  afterEach(() => {
    if (previousSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = previousSecret;
    }
  });

  it("round-trips a signed session cookie to the same sessionId and expiresAt", () => {
    const sessionId = "550e8400-e29b-41d4-a716-446655440000";
    const expiresAt = new Date(Date.now() + 60_000);
    const token = signSessionCookie(sessionId, expiresAt);

    const verified = verifySessionCookie(token);
    expect(verified).not.toBeNull();
    expect(verified?.sessionId).toBe(sessionId);
    expect(verified?.expiresAt.getTime()).toBe(expiresAt.getTime());
  });

  it("returns null when any character of the signature segment is tampered with", () => {
    const expiresAt = new Date(Date.now() + 60_000);
    const token = signSessionCookie("session-123", expiresAt);
    const lastChar = token.slice(-1);
    const flipped = lastChar === "a" ? "b" : "a";
    const tampered = `${token.slice(0, -1)}${flipped}`;

    expect(verifySessionCookie(tampered)).toBeNull();
  });

  it("returns null when expiresAt is in the past even with a valid signature", () => {
    const expiredAt = new Date(Date.now() - 1_000);
    const token = signSessionCookie("session-123", expiredAt);

    expect(verifySessionCookie(token)).toBeNull();
  });

  it("returns null without throwing for malformed inputs", () => {
    const malformedValues = [
      "",
      null,
      undefined,
      "only-one-segment",
      "session-123.1700000000000",
      "session-123.not-a-number." + "a".repeat(64),
      ".1700000000000." + "a".repeat(64),
      "session-123.1700000000000.short",
      "session-123.1700000000000." + "z".repeat(64),
    ];

    for (const value of malformedValues) {
      expect(() => verifySessionCookie(value)).not.toThrow();
      expect(verifySessionCookie(value)).toBeNull();
    }
  });

  it("throws when SESSION_SECRET is missing or empty", () => {
    const expiresAt = new Date(Date.now() + 60_000);
    const validToken = signSessionCookie("session-123", expiresAt);

    delete process.env.SESSION_SECRET;
    expect(() => signSessionCookie("session-123", expiresAt)).toThrow();
    expect(() => verifySessionCookie(validToken)).toThrow();

    process.env.SESSION_SECRET = "";
    expect(() => signSessionCookie("session-123", expiresAt)).toThrow();
    expect(() => verifySessionCookie(validToken)).toThrow();
  });

  it("exposes cookie name and secure cookie options", () => {
    expect(SESSION_COOKIE_NAME).toBe("or_session");
    const expiresAt = new Date(Date.now() + 60_000);
    const opts = sessionCookieOptions(expiresAt);

    expect(opts).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });
  });
});
