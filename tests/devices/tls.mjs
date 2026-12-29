// https on 127.0.0.1:3443 in front of the app on 3100: node tests/devices/tls.mjs <folder of tls.sh>
import { readFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:https";

const dir = process.argv[2];
const server = createServer({ key: readFileSync(`${dir}/leaf.key`), cert: readFileSync(`${dir}/leaf.crt`) }, (req, res) => {
  const to = request({ host: "127.0.0.1", port: 3100, agent: false, method: req.method, path: req.url, headers: { ...req.headers, "x-forwarded-proto": "https" } }, (from) => {
    res.writeHead(from.statusCode, from.rawHeaders);
    from.pipe(res);
  });
  to.on("error", () => {
    console.error(new Date().toISOString(), res.headersSent ? "an answer of the app was cut" : "the app did not answer");
    if (res.headersSent) res.destroy(); else res.writeHead(502).end();
  });
  res.on("close", () => to.destroy());
  req.pipe(to);
});
// A kept connection that closes just as it is used again fails a request, so none is kept to the app and none closes on Safari.
server.keepAliveTimeout = 600_000;
server.listen(3443);
