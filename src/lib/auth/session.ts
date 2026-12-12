import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE_NAME = "or_session";

const HEX_RE = /^[0-9a-f]+$/i;
const SHA256_HEX_LENGTH = 64;

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret)<32) {
    throw new Error("SESSION_SECRET is not set");
  }
  return secret;
}

/**
 * Signs a session ID and expiration timestamp into `<sessionId>.<expiresAtMs>.<hmacHex>`.
 * Throws synchronously if `SESSION_SECRET` is missing or empty.
 */
export function signSessionCookie(sessionId: string, expiresAt: Date): string {
  const secret = getSessionSecret();
  const payload = `${sessionId}.${expiresAt.getTime()}`;
  const hmacHex = createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${hmacHex}`;
}

/**
 * Verifies a signed `or_session` cookie value using constant-time HMAC comparison.
 * Returns `{ sessionId, expiresAt }` when valid and unexpired, or `null` for any
 * malformed, tampered, or expired input. Throws if `SESSION_SECRET` is missing or empty.
 */
export function verifySessionCookie(
  value: string | null | undefined,
): { sessionId: string; expiresAt: Date } | null {
  const secret = getSessionSecret();

  if (typeof value !== "string" || value.length === 0) {
    return null;
  }

  const parts = value.split(".");
  if (parts.length !== 3) {
    return null;
  }

  const [sessionId, expiresAtRaw, sigHex] = parts;
  if (
    sessionId.length === 0 ||
    !/^\d+$/.test(expiresAtRaw) ||
    sigHex.length !== SHA256_HEX_LENGTH ||
    !HEX_RE.test(sigHex)
  ) {
    return null;
  }

  const expiresAtMs = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAtMs)) {
    return null;
  }

  try {
    const expectedHex = createHmac("sha256", secret)
      .update(`${sessionId}.${expiresAtRaw}`)
      .digest("hex");
    const actualBuf = Buffer.from(sigHex, "hex");
    const expectedBuf = Buffer.from(expectedHex, "hex");

    if (actualBuf.length !== expectedBuf.length) {
      return null;
    }

    if (!timingSafeEqual(actualBuf, expectedBuf)) {
      return null;
    }
  } catch {
    return null;
  }

  if (expiresAtMs <= Date.now()) {
    return null;
  }

  return { sessionId, expiresAt: new Date(expiresAtMs) };
}

/**
 * Returns the HTTP-only cookie attributes for `or_session`, marking `secure`
 * in production and keeping `sameSite: "lax"` and `path: "/"`.
 */
export function sessionCookieOptions(expiresAt: Date): {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  expires: Date;
} {
  const dev = process.env.NODE_ENV !== "production";
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: !dev,
    path: "/",
    expires: expiresAt,
  };
}
