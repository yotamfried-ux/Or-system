import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";
import { b64, softwareKey } from "../fixtures/software-key";

// A software authenticator answers the real server code and tables. No browser and no device is involved.
const ORIGIN = "https://quick.example.test", RP = "quick.example.test";
const device = () => softwareKey(ORIGIN);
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
