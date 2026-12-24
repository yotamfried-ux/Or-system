import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";

// A software authenticator answers the real server code and tables. No browser and no device is involved.
const ORIGIN = "https://quick.example.test", RP = "quick.example.test";
const pool = new Pool({ connectionString: isolatedDatabase(), max: 2 });
vi.mock("server-only", () => ({}));
vi.mock("@/lib/cloudsql-client", () => ({
  withRequestContext: async (_: unknown, work: (c: unknown) => unknown) => {
    const c = await pool.connect();
    try {
      await c.query("begin"); await c.query("set local role or_identity");
      const result = await work(c);
      await c.query("commit");
      return result;
    } catch (error) { await c.query("rollback"); throw error; } finally { c.release(); }
  },
}));
vi.mock("@/server/app-origin", () => ({ appOrigin: () => ORIGIN, appOrigins: () => [ORIGIN] }));
const { creationOptions, savePasskey, signInOptions, passkeyOwner, countPasskeys, removePasskeys } = await import("@/server/passkeys");

const owner = { id: randomUUID(), email: "quick.owner@example.test" }, other = { id: randomUUID(), email: "quick.other@example.test" };
beforeAll(async () => { for (const u of [owner, other]) await pool.query("insert into auth.users(id,email) values($1,$2)", [u.id, u.email]); });
afterAll(async () => { await pool.query("delete from auth.users where id=any($1)", [[owner.id, other.id]]); await pool.end(); });

const b64 = (b: Buffer) => b.toString("base64url");
const head = (major: number, n: number) => n < 24 ? Buffer.from([major << 5 | n]) : n < 256 ? Buffer.from([major << 5 | 24, n]) : Buffer.from([major << 5 | 25, n >> 8, n & 255]);
const bytes = (b: Buffer) => Buffer.concat([head(2, b.length), b]);
const text = (s: string) => Buffer.concat([head(3, Buffer.byteLength(s)), Buffer.from(s)]);

function device() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" }), id = randomBytes(32);
  let counter = 0;
  const client = (type: string, challenge: string, origin: string) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  // Flags: person present 1, person verified 4, key included 64.
  const auth = (flags: number, rest = Buffer.alloc(0)) => {
    const count = Buffer.alloc(4); count.writeUInt32BE(++counter);
    return Buffer.concat([createHash("sha256").update(RP).digest(), Buffer.from([flags]), count, rest]);
  };
  return {
    create(challenge: string, origin = ORIGIN) {
      const cose = Buffer.concat([head(5, 5), Buffer.from([0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]), bytes(Buffer.from(jwk.x!, "base64url")), Buffer.from([0x22]), bytes(Buffer.from(jwk.y!, "base64url"))]);
      const data = auth(1 | 4 | 64, Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]));
      const attestation = Buffer.concat([head(5, 3), text("fmt"), text("none"), text("attStmt"), head(5, 0), text("authData"), bytes(data)]);
      return { id: b64(id), rawId: b64(id), type: "public-key" as const, clientExtensionResults: {}, response: { clientDataJSON: b64(client("webauthn.create", challenge, origin)), attestationObject: b64(attestation), transports: ["internal" as const] } };
    },
    get(challenge: string, { origin = ORIGIN, flags = 5 } = {}) {
      const data = auth(flags), clientData = client("webauthn.get", challenge, origin);
      const signature = sign("sha256", Buffer.concat([data, createHash("sha256").update(clientData).digest()]), privateKey);
      return { id: b64(id), rawId: b64(id), type: "public-key" as const, clientExtensionResults: {}, response: { clientDataJSON: b64(clientData), authenticatorData: b64(data), signature: b64(signature) } };
    },
  };
}

test("a phone's fingerprint opens only the account that connected it", async () => {
  const phone = device();
  const burnt = (await creationOptions(owner))!;
  expect(await savePasskey(owner, phone.create(burnt.challenge, "https://evil.example"))).toBe(false);
  const options = (await creationOptions(owner))!;
  expect(options.rp.id).toBe(RP);
  expect(options.authenticatorSelection?.userVerification).toBe("required");
  const created = phone.create(options.challenge);
  // Another account may not use this challenge. A look-alike site's answer was refused above and used its challenge up.
  expect(await savePasskey(other, created)).toBe(false);
  expect(await savePasskey(owner, created)).toBe(true);
  expect(await savePasskey(owner, created)).toBe(false);
  expect(await countPasskeys(owner.id)).toBe(1);

  const ask = async () => (await signInOptions())!.challenge;
  const answer = phone.get(await ask());
  expect(await passkeyOwner(answer)).toBe(owner.id);
  expect(await passkeyOwner(answer), "an answer works once").toBeNull();
  expect(await passkeyOwner(phone.get(await ask(), { origin: "https://evil.example" }))).toBeNull();
  expect(await passkeyOwner(phone.get(await ask(), { flags: 1 })), "the person must be checked").toBeNull();
  expect(await passkeyOwner(phone.get(b64(randomBytes(32)))), "an unknown challenge").toBeNull();
  expect(await passkeyOwner({ ...device().get(await ask()), id: answer.id }), "another key").toBeNull();
  const late = await ask();
  await pool.query("update auth.passkey_challenges set expires_at=now()-interval '1 second' where challenge=$1", [late]);
  expect(await passkeyOwner(phone.get(late))).toBeNull();

  await removePasskeys(owner.id);
  expect(await countPasskeys(owner.id)).toBe(0);
  expect(await passkeyOwner(phone.get(await ask()))).toBeNull();
});
