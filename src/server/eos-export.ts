// A07/B10: server-to-server adapter to the EOS Product Intelligence receiver
// (POST /v1/aggregate-reports). Signing matches the EOS reference receiver
// (HMAC-SHA256 over "installation\ntimestamp\nnonce\n" + exact body). Sends only
// reports the database queued (aggregate, k-suppressed, approved, enabled).
// Never retried into a different body; no redirects; bounded timeout.
import { createHmac, randomBytes } from "node:crypto";

export interface EosConfig { url: URL; installation: string; key: Buffer }

// Destination allowlist (A07): the receiver host must be listed in
// EOS_RECEIVER_ALLOWED_HOSTS; IP literals are refused; plain-http loopback is
// accepted only for local tests: never on Cloud Run (K_SERVICE is always set there).
export function eosConfig(env: Record<string, string | undefined> = process.env): EosConfig | null {
  const { EOS_RECEIVER_URL: raw, EOS_INSTALLATION_CODE: installation, EOS_INSTALLATION_KEY: hex } = env;
  if (!raw || !installation || !hex || !/^[a-z0-9-]{1,48}$/.test(installation) || !/^[0-9a-f]{64,128}$/.test(hex)) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/v1/aggregate-reports") return null;
  const loopback = env.OR_EOS_ALLOW_LOOPBACK === "1" && !env.K_SERVICE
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

export async function deliverNextReport(rpc: Rpc, config: EosConfig | null, fetchImpl: typeof fetch = fetch):
  Promise<{ attempted: boolean; status?: number; code?: string }> {
  const next = await rpc("pi_next_report_v1");
  if (next.error) throw new Error("queue_unavailable");
  const report = next.data as { id: string; body: Record<string, unknown>; installation_code: string } | null;
  if (!report) return { attempted: false };
  if (!config || config.installation !== report.installation_code || report.body.installation_code !== config.installation) {
    await rpc("pi_record_delivery_v1", { p_id: report.id, p_status: 0, p_code: "adapter_not_configured" });
    return { attempted: true, status: 0, code: "adapter_not_configured" };
  }
  const body = JSON.stringify(report.body);
  const headers = signEosReport(body, config.installation, config.key, Math.floor(Date.now() / 1000), randomBytes(18).toString("base64url"));
  let status = 0;
  let code = "network_error";
  try {
    const response = await fetchImpl(config.url, {
      method: "POST", body, redirect: "error", signal: AbortSignal.timeout(10_000),
      headers: { ...headers, "content-type": "application/json" },
    });
    status = response.status;
    const text = (await response.text()).slice(0, 4096);
    let parsed: { code?: unknown } | null = null;
    try { parsed = JSON.parse(text) as { code?: unknown }; } catch { parsed = null; }
    code = typeof parsed?.code === "string" && /^[a-z_]{1,40}$/.test(parsed.code) ? parsed.code : `http_${status}`;
  } catch {
    // Receiver outage never affects the service; the report stays queued.
  }
  await rpc("pi_record_delivery_v1", { p_id: report.id, p_status: status, p_code: code });
  return { attempted: true, status, code };
}
