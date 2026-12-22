// A07/B10: server-to-server adapter to the EOS Product Intelligence receiver
// (POST /v1/aggregate-reports). Signing matches the EOS reference receiver
// (HMAC-SHA256 over "installation\ntimestamp\nnonce\n" + exact body). Sends only
// reports the database queued (aggregate, k-suppressed, approved, enabled).
// Never retried into a different body; no redirects; bounded timeout.
import {z} from "zod";
import { createHmac, randomBytes } from "node:crypto";

export interface EosConfig { url: URL; installation: string; key: Buffer }

// Destination allowlist (A07): the receiver host must be listed in
// EOS_RECEIVER_ALLOWED_HOSTS; IP literals are refused; plain-http loopback is
// accepted only for local tests: never on Cloud Run (K_SERVICE is always set there).
export function eosConfig(env: Record<string, string | undefined> = process.env): EosConfig | null {
  const { EOS_RECEIVER_URL: raw, EOS_INSTALLATION_CODE: installation, EOS_INSTALLATION_KEY: hex } = env;
  if (!raw || !installation || !hex || hex.length%2!==0 || !/^[a-z0-9-]{1,48}$/.test(installation) || !/^[0-9a-f]{64,128}$/.test(hex)) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/v1/aggregate-reports") return null;
  const loopback = env.OR_EOS_ALLOW_LOOPBACK === "1" && env.OR_EPHEMERAL === "1"
    && !env.K_SERVICE && !env.K_REVISION && !env.CLOUD_RUN_JOB
    && url.protocol === "http:" && url.hostname === "127.0.0.1";
  if (!loopback) {
    const allowed = (env.EOS_RECEIVER_ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
    const ipLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname) || url.hostname.startsWith("[");
    if (url.protocol !== "https:" || ipLiteral || !allowed.includes(url.hostname.toLowerCase())) return null;
  }
  return { url, installation, key: Buffer.from(hex, "hex") };
}

export function signEosReport(body: string, installation: string, key: Buffer, timestamp: number, nonce: string) {
  const signature = createHmac("sha256", key).update(`${installation}\n${timestamp}\n${nonce}\n`).update(body).digest("hex");
  return {
    "x-eos-installation": installation, "x-eos-timestamp": String(timestamp),
    "x-eos-nonce": nonce, "x-eos-signature": signature,
  };
}

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;

const metric=z.enum(["paid_conversion","renewal_rate","churn_rate","refund_rate","task_success"]);
const count=z.number().int().min(20).max(1_000_000_000);
const claim=z.strictObject({
  id:z.uuid(),claim_id:z.uuid(),k:count,installation_code:z.string().regex(/^[a-z0-9-]{1,48}$/),
  metrics:z.array(metric).min(1).max(5),
  body:z.strictObject({
    schema_version:z.literal(1),installation_code:z.string(),release_group:z.string().regex(/^[a-z0-9.-]{1,32}$/),
    window_start:z.iso.date(),window_end:z.iso.date(),
    rows:z.array(z.strictObject({metric_id:metric,eligible_distinct:count,numerator:count,denominator:count})).min(1).max(5)
  })
}).refine(({k,installation_code,metrics,body})=>{
  const start=new Date(body.window_start+"T00:00:00Z");
  if(!Number.isFinite(start.valueOf())||start.getUTCDate()!==1) return false;
  start.setUTCMonth(start.getUTCMonth()+1);
  return body.installation_code===installation_code && start.toISOString().slice(0,10)===body.window_end &&
    new Set(body.rows.map(r=>r.metric_id)).size===body.rows.length &&
    body.rows.every(r=>metrics.includes(r.metric_id) && r.eligible_distinct===r.denominator &&
      r.numerator>=k && r.denominator-r.numerator>=k);
});

async function acknowledge(response:Response) {
  const reader=response.body?.getReader();
  if(!reader) return "invalid_ack";
  const decoder=new TextDecoder();
  let text="",bytes=0;
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done) break;
      bytes+=value.byteLength;
      if(bytes>4096) {await reader.cancel();return "invalid_ack";}
      text+=decoder.decode(value,{stream:true});
    }
    const result=JSON.parse(text+decoder.decode());
    if(response.status===201&&result?.code==="accepted") return "accepted";
    if(response.status===200&&result?.code==="duplicate") return "duplicate";
    return response.ok?"invalid_ack":"http_error";
  } catch {return "invalid_ack";}
}

type Outcome={attempted:boolean;status?:number;code?:string};
export async function deliverNextReport(rpc:Rpc,config:EosConfig|null,fetchImpl:typeof fetch=fetch):Promise<Outcome> {
  const next=await rpc("pi_next_report_v1");
  if(next.error) throw new Error("queue_unavailable");
  if(next.data==null) return {attempted:false};
  const ids=z.object({id:z.uuid(),claim_id:z.uuid()}).safeParse(next.data);
  if(!ids.success) throw new Error("invalid_claim");
  const lease={p_id:ids.data.id,p_claim:ids.data.claim_id};
  async function record(status:number,code:string) {
    const saved=await rpc("pi_record_delivery_v2",{...lease,p_status:status,p_code:code});
    if(saved.error||saved.data!==true) throw new Error("delivery_receipt_unconfirmed");
    return {attempted:true,status,code};
  }
  const parsed=claim.safeParse(next.data);
  if(!parsed.success) return record(422,"invalid_report");
  if(!config||config.installation!==parsed.data.installation_code) return record(0,"adapter_not_configured");
  // Sign only the strict allowlisted schema. Recheck revocation immediately
  // before dispatch, after all preparation and before the first network byte.
  const body=JSON.stringify(parsed.data.body);
  const confirmed=await rpc("pi_confirm_claim_v1",lease);
  if(confirmed.error) throw new Error("claim_unavailable");
  if(confirmed.data!==true) return {attempted:false,code:"revoked"};
  const headers=signEosReport(body,config.installation,config.key,Math.floor(Date.now()/1000),randomBytes(18).toString("base64url"));
  let status=0,code="network_error";
  try {
    const response=await fetchImpl(config.url,{
      method:"POST",body,redirect:"error",signal:AbortSignal.timeout(10_000),
      headers:{...headers,"content-type":"application/json"}
    });
    code=await acknowledge(response);
    status=code==="invalid_ack"?0:response.status;
  } catch { /* Keep this immutable window retryable. */ }
  return record(status,code);
}
