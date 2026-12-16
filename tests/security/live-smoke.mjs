// Safe, non-destructive security & public-surface verification against a target URL.
// Usage: node tests/security/live-smoke.mjs [baseUrl]
import assert from "node:assert/strict";

const base = (process.argv[2] || "https://or-system-127461815212.us-central1.run.app").replace(/\/+$/, "");

const checks = [];
async function check(name, fn) {
  try {
    await fn();
    checks.push({ name, status: "PASS" });
  } catch (err) {
    checks.push({ name, status: "FAIL", error: err instanceof Error ? err.message : String(err) });
  }
}

await check("health_endpoint_ok", async () => {
  const res = await fetch(`${base}/api/v1/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, "ok");
  assert.match(body.releaseSha ?? "", /^[0-9a-f]{40}$/);
});

await check("security_headers_present", async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.ok(res.headers.get("referrer-policy"), "missing referrer-policy");
  assert.ok(res.headers.get("content-security-policy") || res.headers.get("x-frame-options"), "missing CSP/XFO");
});

await check("internal_jobs_rejects_unauthenticated", async () => {
  const res = await fetch(`${base}/api/internal/jobs`);
  assert.equal(res.status, 401);
});

await check("internal_jobs_rejects_bad_bearer", async () => {
  const res = await fetch(`${base}/api/internal/jobs`, {
    headers: { Authorization: "Bearer invalid-synthetic-token" },
  });
  assert.equal(res.status, 401);
});

await check("protected_routes_redirect_or_deny_unauthenticated", async () => {
  for (const route of ["/coach", "/coach/clients", "/app", "/app/account"]) {
    const res = await fetch(`${base}${route}`, { redirect: "manual" });
    assert.ok([302, 303, 307, 401, 403].includes(res.status), `${route} returned ${res.status}`);
  }
  const expRes = await fetch(`${base}/api/v1/exports`, { method: "POST", body: "{}" });
  assert.ok([401, 403].includes(expRes.status), `POST /api/v1/exports returned ${expRes.status}`);
});

await check("public_legal_pages_render_without_500", async () => {
  for (const route of ["/privacy", "/terms", "/accessibility"]) {
    const res = await fetch(`${base}${route}`);
    assert.equal(res.status, 200, `${route} returned ${res.status}`);
  }
});

console.log(JSON.stringify({ base, total: checks.length, passed: checks.filter((c) => c.status === "PASS").length, checks }, null, 2));
if (checks.some((c) => c.status !== "PASS")) process.exit(1);
