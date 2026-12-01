import { describe, expect, it } from "vitest";
import { deliverNextReport, eosConfig, signEosReport } from "../src/server/eos-export";

const key = "ab".repeat(32);
describe("EOS adapter configuration (A07)", () => {
  it("accepts only https receivers without credentials or query", () => {
    expect(eosConfig({ EOS_RECEIVER_URL: "https://eos.example/v1/aggregate-reports", EOS_INSTALLATION_CODE: "or-prod", EOS_INSTALLATION_KEY: key })).not.toBeNull();
    for (const url of ["http://eos.example/v1", "https://u:p@eos.example/v1", "https://eos.example/v1?x=1", "ftp://eos.example"]) {
      expect(eosConfig({ EOS_RECEIVER_URL: url, EOS_INSTALLATION_CODE: "or-prod", EOS_INSTALLATION_KEY: key })).toBeNull();
    }
    expect(eosConfig({ EOS_RECEIVER_URL: "http://127.0.0.1:3310/v1", EOS_INSTALLATION_CODE: "or-prod", EOS_INSTALLATION_KEY: key })).toBeNull();
    expect(eosConfig({ EOS_RECEIVER_URL: "https://eos.example/v1", EOS_INSTALLATION_CODE: "OR PROD", EOS_INSTALLATION_KEY: key })).toBeNull();
    expect(eosConfig({ EOS_RECEIVER_URL: "https://eos.example/v1", EOS_INSTALLATION_CODE: "or-prod", EOS_INSTALLATION_KEY: "short" })).toBeNull();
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
    const cfg = eosConfig({ EOS_RECEIVER_URL: "https://eos.example/v1", EOS_INSTALLATION_CODE: "or-prod", EOS_INSTALLATION_KEY: key });
    const outcome = await deliverNextReport(rpc, cfg, fetchFail);
    expect(outcome).toEqual({ attempted: true, status: 0, code: "network_error" });
    expect(calls.at(-1)).toContain('"p_status":0');
  });
});
