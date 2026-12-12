import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

const SALT_BYTES = 16;
const KEY_LENGTH = 64;
const HEX_RE = /^[0-9a-f]+$/i;

/**
 * Hashes a plaintext password with a random 16-byte salt using scrypt.
 * Returns `<saltHex>:<hashHex>`.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const derived = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;
  return `${salt.toString("hex")}:${derived.toString("hex")}`;
}

/**
 * Verifies a plaintext password against a stored `<saltHex>:<hashHex>` string
 * using constant-time comparison. Returns false on mismatch or malformed input.
 */
export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  if (typeof stored !== "string") {
    return false;
  }

  const parts = stored.split(":");
  if (parts.length !== 2) {
    return false;
  }

  const [saltHex, hashHex] = parts;
  if (
    saltHex.length !== SALT_BYTES * 2 ||
    hashHex.length !== KEY_LENGTH * 2 ||
    !HEX_RE.test(saltHex) ||
    !HEX_RE.test(hashHex)
  ) {
    return false;
  }

  try {
    const salt = Buffer.from(saltHex, "hex");
    const expectedHash = Buffer.from(hashHex, "hex");
    const derived = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;

    if (derived.length !== expectedHash.length) {
      return false;
    }

    return timingSafeEqual(derived, expectedHash);
  } catch {
    return false;
  }
}
