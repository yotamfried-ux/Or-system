import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

/** Start the built Next.js app on 127.0.0.1, wait for health, run the given command, and shut down. */
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    throw new Error("Usage: node scripts/verify/with-app.mjs <cmd> [args...]");
  }

  const port = process.env.VERIFY_APP_PORT || "3100";
  const baseUrl = `http://127.0.0.1:${port}`;
  const env = { ...process.env, REVIEW_BASE_URL: baseUrl, NEXT_TELEMETRY_DISABLED: "1" };

  const runtime={...env};
  delete runtime.OR_REVIEW_DB_URL;
  delete runtime.PGPASSWORD;
  delete runtime.OR_TEST_DB_URL;
  const app = spawn("./node_modules/.bin/next", ["start", "--hostname", "127.0.0.1", "--port", port], {
    env:runtime,
    stdio: "inherit",
  });

  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      if (app.exitCode !== null) break;
      try {
        const res = await fetch(`${baseUrl}/api/v1/health`);
        if (res.ok) {
          ready = true;
          break;
        }
      } catch {
        // Server still starting.
      }
      await delay(250);
    }
    if (!ready) throw new Error(`Built Next.js app did not become healthy at ${baseUrl}/api/v1/health.`);

    const child = spawn(args[0], args.slice(1), { env, stdio: "inherit" });
    const code = await new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("exit", (exitCode) => resolve(exitCode ?? 1));
    });
    process.exitCode = code;
  } finally {
    if (app.exitCode === null) {
      app.kill("SIGTERM");
      await Promise.race([
        new Promise((resolve) => app.once("exit", resolve)),
        delay(5000),
      ]);
      if (app.exitCode === null) app.kill("SIGKILL");
    }
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exitCode = 1;
});
