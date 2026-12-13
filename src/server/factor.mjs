import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

// Authenticator seeds are stored only as AES-256-GCM boxes. The key is derived from SESSION_SECRET, so a database
// copy alone cannot produce codes. Rotating SESSION_SECRET orphans enrolled factors (re-enrol through recovery).
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error("SESSION_SECRET required");
  return createHmac("sha256", secret).update("or-totp-factor-key-v1").digest();
}

/** A fresh 160-bit seed in RFC 4648 Base32 (32 characters, no padding). */
export function newSeed() {
  const bytes = randomBytes(20);
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  return bits.match(/.{5}/g).map((chunk) => ALPHABET[parseInt(chunk, 2)]).join("");
}

export function sealSeed(seed, userId) {
  if (!/^[A-Z2-7]{32}$/.test(seed)) throw new Error("invalid seed");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(String(userId)));
  const body = Buffer.concat([cipher.update(seed, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), body.toString("base64url"), cipher.getAuthTag().toString("base64url")].join(".");
}

export function openSeed(box, userId) {
  const parts = String(box ?? "").split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(parts[1], "base64url"));
    decipher.setAAD(Buffer.from(String(userId)));
    decipher.setAuthTag(Buffer.from(parts[3], "base64url"));
    const seed = Buffer.concat([decipher.update(Buffer.from(parts[2], "base64url")), decipher.final()]).toString("utf8");
    return /^[A-Z2-7]{32}$/.test(seed) ? seed : null;
  } catch {
    return null;
  }
}

/** otpauth:// URI for authenticator apps. The account label carries no e-mail address. */
export function otpauthUri(seed, label = "אור · חשבון") {
  const issuer = "Or";
  return `otpauth://totp/${encodeURIComponent(issuer + ":" + label)}?secret=${seed}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}
