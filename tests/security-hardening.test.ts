// Security regression tests for findings MOM-SEC-001..003 (docs/evidence/security-qualification/findings-register-s2.json).
import { afterEach, describe, expect, it, vi } from "vitest";
import { clientAddress } from "../src/server/http";

vi.mock("server-only", () => ({}));
const leadRpc = vi.fn(async (_name: string, args: Record<string, unknown>) =>
  ({ data: { id: args.p_lead_id, received_at: "2026-12-14T00:00:00Z" }, error: null }));
vi.mock("@/lib/db/service", () => ({ serviceDb: () => ({ rpc: leadRpc }) }));
vi.mock("../src/lib/db/service", () => ({ serviceDb: () => ({ rpc: leadRpc }) }));

describe("MOM-SEC-001 client address for abuse controls (CWE-348)", () => {
  it("uses the hop appended by the Google front end, not the client-supplied first entry", () => {
    expect(clientAddress(new Headers({ "x-forwarded-for": "203.0.113.9, 198.51.100.7" }))).toBe("198.51.100.7");
    expect(clientAddress(new Headers({ "x-forwarded-for": "198.51.100.7" }))).toBe("198.51.100.7");
    expect(clientAddress(new Headers({ "x-forwarded-for": "1.1.1.1,2.2.2.2 , 198.51.100.7 " }))).toBe("198.51.100.7");
  });

  it("ignores x-real-ip and falls back to a single shared bucket when no hop is present", () => {
    expect(clientAddress(new Headers({ "x-real-ip": "203.0.113.9" }))).toBe("unknown");
    expect(clientAddress(new Headers())).toBe("unknown");
    expect(clientAddress(new Headers({ "x-forwarded-for": " , " }))).toBe("unknown");
  });

  it("rate-limits public lead intake per real source even when the first hop is rotated", async () => {
    process.env.LEADS_ENABLED = "on";
    process.env.LEAD_HASH_SECRET = "a".repeat(64);
    const { POST } = await import("../src/app/api/v1/leads/route");
    const submit = (spoofed: string) => POST(new Request("http://localhost/api/v1/leads", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `${spoofed}, 198.51.100.7` },
      body: JSON.stringify({ id: crypto.randomUUID(), name: "Synthetic Lead", contactKind: "email", contact: "lead@example.com", noticeVersion: 1 }),
    }));
    expect((await submit("203.0.113.1")).status).toBe(201);
    expect((await submit("203.0.113.2")).status).toBe(201);
    const hashes = leadRpc.mock.calls.map(([, args]) => args.p_source_hash);
    expect(hashes).toHaveLength(2);
    expect(hashes[0]).toBe(hashes[1]);
  });
  afterEach(() => { delete process.env.LEADS_ENABLED; delete process.env.LEAD_HASH_SECRET; });
});

describe("MOM-SEC-002 bounded password-derivation work (CWE-400/CWE-770)", () => {
  it("never runs more than the configured number of derivations at once and sheds excess load", async () => {
    const { passwordHash, verifyPassword, credentialWork } = await import("../src/server/credentials.mjs");
    const hash = await passwordHash("synthetic12345");
    let peak = 0;
    const probe = setInterval(() => { peak = Math.max(peak, credentialWork.active); }, 5);
    const attempts = Array.from({ length: credentialWork.limit + credentialWork.queue + 6 }, () =>
      verifyPassword("wrong-password-1", hash).then(() => "done", (e: Error) => e.message));
    const outcomes = await Promise.all(attempts);
    clearInterval(probe);
    expect(peak).toBeLessThanOrEqual(credentialWork.limit);
    expect(outcomes.filter((o) => o === "credential_busy").length).toBeGreaterThanOrEqual(6);
    expect(outcomes.filter((o) => o === "done").length).toBeGreaterThanOrEqual(credentialWork.limit + credentialWork.queue);
    expect(credentialWork.active).toBe(0);
    // Legitimate verification still works once the burst has drained.
    expect(await verifyPassword("synthetic12345", hash)).toBe(true);
    expect(await verifyPassword("synthetic12346", hash)).toBe(false);
  }, 60_000);

  it("applies the same bound to legacy-format verification", async () => {
    const { hashPassword, verifyPassword: legacyVerify } = await import("../src/lib/auth/password");
    const { boundedCredentialWork, credentialWork } = await import("../src/server/credentials.mjs");
    const legacy = await hashPassword("synthetic12345");
    let peak = 0;
    const probe = setInterval(() => { peak = Math.max(peak, credentialWork.active); }, 5);
    const outcomes = await Promise.all(Array.from({ length: credentialWork.limit + credentialWork.queue + 4 }, () =>
      boundedCredentialWork(() => legacyVerify("wrong-password-1", legacy)).then(() => "done", (e: Error) => e.message)));
    clearInterval(probe);
    expect(peak).toBeLessThanOrEqual(credentialWork.limit);
    expect(outcomes.filter((o) => o === "credential_busy").length).toBeGreaterThanOrEqual(4);
    expect(credentialWork.active).toBe(0);
    expect(await boundedCredentialWork(() => legacyVerify("synthetic12345", legacy))).toBe(true);
  }, 60_000);
});

describe("MOM-SEC-003 legacy password hashes are upgraded on use (CWE-916)", () => {
  it("reports that a legacy hash verified and needs an upgrade, and that current hashes do not", async () => {
    const { hashPassword } = await import("../src/lib/auth/password");
    const { passwordHash, needsRehash } = await import("../src/server/credentials.mjs");
    expect(needsRehash(await hashPassword("synthetic12345"))).toBe(true);
    expect(needsRehash(await passwordHash("synthetic12345"))).toBe(false);
    expect(needsRehash("")).toBe(false);
  }, 30_000);
});
