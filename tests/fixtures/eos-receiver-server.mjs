// Loopback HTTP wrapper around the verbatim EOS reference receiver (test only).
import { createServer } from "node:http";
import { createReceiver } from "./eos-reference-receiver.mjs";

export function startEosReceiver({ port, installation, keyHex, windows, metrics }) {
  const policy = { enabled: true, key: Buffer.from(keyHex, "hex"), releaseGroup: "v1", windows, metrics, k: 20 };
  const receive = createReceiver({ installations: new Map([[installation, policy]]) });
  const log = [];
  const server = createServer((req, res) => {
    if (req.method === "GET" && req.url === "/__received") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(log));
    }
    if (req.method !== "POST" || req.url !== "/v1/aggregate-reports") { res.writeHead(404); return res.end(); }
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const out = receive({ body, headers: req.headers });
      log.push({ ...out, body: JSON.parse(body) });
      res.writeHead(out.status, { "content-type": "application/json" });
      res.end(JSON.stringify({ code: out.code }));
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, policy })));
}
