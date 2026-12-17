import { describe, expect, it } from "vitest";
import { deliverNextReport, eosConfig, signEosReport } from "../src/server/eos-export";

const key = "ab".repeat(32);
describe("EOS adapter configuration (A07)", () => {
  it("accepts only https receivers without credentials or query", () => {
    const base = { EOS_INSTALLATION_CODE: "or-prod", EOS_INSTALLATION_KEY: key, EOS_RECEIVER_ALLOWED_HOSTS: "eos.example" };
    expect(eosConfig({ ...base, EOS_RECEIVER_URL: "https://eos.example/v1/aggregate-reports" })).not.toBeNull();
    for (const url of ["http://eos.example/v1/aggregate-reports", "https://u:p@eos.example/v1/aggregate-reports",
      "https://eos.example/v1/aggregate-reports?x=1", "https://other.example/v1/aggregate-reports",
      "https://10.0.0.5/v1/aggregate-reports", "https://eos.example/admin", "ftp://eos.example/v1/aggregate-reports"]) {
      expect(eosConfig({ ...base, EOS_RECEIVER_URL: url })).toBeNull();
    }
    const loop = { ...base, EOS_RECEIVER_URL: "http://127.0.0.1:3310/v1/aggregate-reports", OR_EOS_ALLOW_LOOPBACK: "1" };
    expect(eosConfig(loop)).not.toBeNull();
    expect(eosConfig({ ...loop, K_SERVICE: "or-review-staging" })).toBeNull();
    expect(eosConfig({ ...loop, K_SERVICE: "or-system" })).toBeNull();
    expect(eosConfig({ ...base, EOS_RECEIVER_URL: "https://eos.example/v1/aggregate-reports", EOS_INSTALLATION_CODE: "OR PROD" })).toBeNull();
    expect(eosConfig({ ...base, EOS_RECEIVER_URL: "https://eos.example/v1/aggregate-reports", EOS_INSTALLATION_KEY: "short" })).toBeNull();
  });

  it("signs the exact body; any change alters the signature", () => {
    const k = Buffer.from(key, "hex");
    const a = signEosReport('{"a":1}', "or-prod", k, 1796112000, "abcdefghijklmnop");
    const b = signEosReport('{"a":1} ', "or-prod", k, 1796112000, "abcdefghijklmnop");
    expect(a["x-eos-signature"]).toMatch(/^[0-9a-f]{64}$/);
    expect(a["x-eos-signature"]).not.toBe(b["x-eos-signature"]);
  });

  it("does not call the network when unconfigured and keeps service unaffected on outage", async () => {
    const calls: string[] = [];
    const rpc = async (fn: string, args?: Record<string, unknown>) => {
      calls.push(`${fn}:${JSON.stringify(args ?? {})}`);
      return fn === "pi_next_report_v1"
        ? { data: { id: "r1", installation_code: "or-prod", body: { installation_code: "or-prod", rows: [] } }, error: null }
        : { data: null, error: null };
    };
    const fetchFail = (async () => { throw new Error("down"); }) as unknown as typeof fetch;
    expect((await deliverNextReport(rpc, null, fetchFail)).code).toBe("adapter_not_configured");
    const cfg = eosConfig({ EOS_RECEIVER_URL: "https://eos.example/v1/aggregate-reports", EOS_INSTALLATION_CODE: "or-prod",
      EOS_INSTALLATION_KEY: key, EOS_RECEIVER_ALLOWED_HOSTS: "eos.example" });
    const outcome = await deliverNextReport(rpc, cfg, fetchFail);
    expect(outcome).toEqual({ attempted: true, status: 0, code: "network_error" });
    expect(calls.at(-1)).toContain('"p_status":0');
  });
});
