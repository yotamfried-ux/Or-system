import { describe, expect, it } from "vitest";
import { deliverNextReport, eosConfig, signEosReport } from "../src/server/eos-export";

function syntheticReport() {
  return {
    id:crypto.randomUUID(),claim_id:crypto.randomUUID(),installation_code:"or-prod",
    k:20,metrics:["paid_conversion"],
    body:{schema_version:1,installation_code:"or-prod",window_start:"2026-11-01",window_end:"2026-12-01",
      release_group:"v1",rows:[{metric_id:"paid_conversion",numerator:25,denominator:60,eligible_distinct:60}]}
  };
}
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
    const loop = { ...base, EOS_RECEIVER_URL: "http://127.0.0.1:3310/v1/aggregate-reports", OR_EOS_ALLOW_LOOPBACK: "1", OR_EPHEMERAL:"1" };
    expect(eosConfig(loop)).not.toBeNull();
    expect(eosConfig({ ...loop, OR_EPHEMERAL: undefined })).toBeNull();
    expect(eosConfig({ ...loop, K_SERVICE: "or-review-staging" })).toBeNull();
    expect(eosConfig({ ...loop, K_SERVICE: "or-system" })).toBeNull();
    expect(eosConfig({ ...loop, K_REVISION: "revision" })).toBeNull();
    expect(eosConfig({ ...loop, CLOUD_RUN_JOB: "worker" })).toBeNull();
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
        ? { data: syntheticReport(), error: null }
        : { data: true, error: null };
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

describe("research dispatch contract",()=>{
  const config={url:new URL("https://eos.example/v1/aggregate-reports"),installation:"or-prod",key:Buffer.from(key,"hex")};
  type Report=ReturnType<typeof syntheticReport>;
  const rpc=(report:Report,valid=true,saved=true)=>async(fn:string)=>({
    data:fn==="pi_next_report_v1"?report:fn==="pi_confirm_claim_v1"?valid:saved,error:null
  });
  it("refuses raw fields, duplicate or unapproved rows, invalid windows and small complements before transport",async()=>{
    let calls=0;
    for(const change of [
      (r:Report)=>Object.assign(r.body,{notes:"forbidden"}),
      (r:Report)=>Object.assign(r.body.rows[0],{contact:"forbidden"}),
      (r:Report)=>r.body.rows.push(r.body.rows[0]),
      (r:Report)=>r.body.rows[0].metric_id="task_success",
      (r:Report)=>r.body.window_end="2026-12-02",
      (r:Report)=>r.body.rows[0].numerator=41,
      (r:Report)=>r.k=26,
    ]) {
      const r=syntheticReport();
      change(r);
      expect((await deliverNextReport(rpc(r),config,async()=>{calls++;return new Response();})).code).toBe("invalid_report");
    }
    expect(calls).toBe(0);
  });
  it("checks for revocation immediately before transport",async()=>{
    let calls=0;
    expect(await deliverNextReport(rpc(syntheticReport(),false),config,async()=>{calls++;return new Response();}))
      .toEqual({attempted:false,code:"revoked"});
    expect(calls).toBe(0);
  });
  it("requires the receiver's exact acknowledgement and bounded response",async()=>{
    for(const data of ["{}", "not json", JSON.stringify({code:"accepted"})," ".repeat(4097)+'{"code":"duplicate"}']) {
      expect((await deliverNextReport(rpc(syntheticReport()),config,async()=>new Response(data,{status:200}))).code).toBe("invalid_ack");
    }
    await expect(deliverNextReport(rpc(syntheticReport(),true,false),config,
      async()=>Response.json({code:"accepted"},{status:201}))).rejects.toThrow("delivery_receipt_unconfirmed");
  });
});

it("uses one immutable body and fresh nonces when the first receiver receipt is lost",async()=>{
  const {createReceiver}=await import("./fixtures/eos-reference-receiver.mjs");
  const report=syntheticReport();
  const config={url:new URL("https://eos.example/v1/aggregate-reports"),installation:report.installation_code,key:Buffer.from(key,"hex")};
  const receive=createReceiver({installations:new Map([[config.installation,{
    enabled:true,key:config.key,releaseGroup:"v1",windows:["2026-11-01/2026-12-01"],metrics:report.metrics,k:20
  }]])});
  const bodies:string[]=[],nonces:string[]=[],receipts:string[]=[];
  const transport:typeof fetch=async(_url,init)=>{
    const headers=init!.headers as Record<string,string>;
    const body=String(init!.body);
    bodies.push(body);
    nonces.push(headers["x-eos-nonce"]);
    const result=receive({body,headers});
    receipts.push(result.code);
    if(bodies.length===1) throw new Error("lost acknowledgement");
    return Response.json({code:result.code},{status:result.status});
  };
  const rpc=async(fn:string)=>({data:fn==="pi_next_report_v1"?{...report,claim_id:crypto.randomUUID()}:true,error:null});
  expect((await deliverNextReport(rpc,config,transport)).code).toBe("network_error");
  expect((await deliverNextReport(rpc,config,transport)).code).toBe("duplicate");
  expect(bodies[0]).toBe(bodies[1]);
  expect(new Set(nonces).size).toBe(2);
  expect(receipts).toEqual(["accepted","duplicate"]);
});
