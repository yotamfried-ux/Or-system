import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: <T,>(f: T) => f }));
const status = vi.fn();
vi.mock("@/lib/cloudsql-client", () => ({
  withRequestContext: async (_ctx: unknown, run: (db: { query: () => Promise<{ rows: { s: unknown }[] }> }) => unknown) =>
    run({ query: async () => ({ rows: [{ s: await status() }] }) }),
}));
const configured = vi.fn(() => true);
vi.mock("@/server/email", () => ({ emailConfigured: () => configured() }));
vi.mock("../src/server/email", () => ({ emailConfigured: () => configured() }));

const { registrationGate } = await import("../src/server/registration");
const ready = { coach: true, privacy_notice_id: "11111111-1111-4111-8111-111111111111" };

describe("public registration gate (server-side, closed by default)", () => {
  afterEach(() => { delete process.env.PUBLIC_REGISTRATION; configured.mockReturnValue(true); status.mockReset(); });

  it("is closed while the switch is off, even when everything else is ready", async () => {
    status.mockResolvedValue(ready);
    expect(await registrationGate()).toEqual({ open: false, noticeId: ready.privacy_notice_id, reasons: ["switch_off"] });
  });

  it("opens only when switch, email, single owner and approved notice all hold", async () => {
    process.env.PUBLIC_REGISTRATION = "on";
    status.mockResolvedValue(ready);
    expect((await registrationGate()).open).toBe(true);
  });

  it("reports every missing condition", async () => {
    process.env.PUBLIC_REGISTRATION = "yes";
    configured.mockReturnValue(false);
    status.mockResolvedValue({ coach: false, privacy_notice_id: null });
    const gate = await registrationGate();
    expect(gate.open).toBe(false);
    expect(gate.reasons).toEqual(["switch_off", "email_unconfigured", "business_ambiguous", "privacy_notice_unapproved"]);
  });

  it("fails closed when the database cannot be asked", async () => {
    process.env.PUBLIC_REGISTRATION = "on";
    status.mockRejectedValue(new Error("down"));
    const gate = await registrationGate();
    expect(gate.open).toBe(false);
    expect(gate.reasons).toContain("business_ambiguous");
  });
});
