// https on 127.0.0.1:3443 in front of the app on 3100: node tests/devices/tls.mjs <folder of tls.sh>
import { readFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:https";

const dir = process.argv[2];
createServer({ key: readFileSync(`${dir}/leaf.key`), cert: readFileSync(`${dir}/leaf.crt`) }, (req, res) => {
  const to = request({ host: "127.0.0.1", port: 3100, method: req.method, path: req.url, headers: { ...req.headers, "x-forwarded-proto": "https" } }, (from) => {
    res.writeHead(from.statusCode, from.rawHeaders);
    from.pipe(res);
  });
  to.on("error", () => { if (res.headersSent) res.destroy(); else res.writeHead(502).end(); });
  res.on("close", () => to.destroy());
  req.pipe(to);
}).listen(3443);
