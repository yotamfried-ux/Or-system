import { setTimeout } from "node:timers/promises";

const endpoint = new URL("/api/internal/jobs", process.env.NEXT_PUBLIC_APP_URL || "http://127.0.0.1:3000");
const credential = process.env.CRON_SECRET;
if (endpoint.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(endpoint.hostname) || !credential) {
  throw new Error("A localhost API URL and CRON_SECRET are required.");
}

const once = process.argv.includes("--once");
const controller = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => controller.abort());
}

do {
  try {
    const response = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${credential}` },
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(65_000)]),
    });
    console.log(new Date().toISOString(), "jobs_http_status", response.status);
    if (once && !response.ok) process.exitCode = 1;
  } catch {
    if (!controller.signal.aborted) {
      console.error(new Date().toISOString(), "jobs_unreachable");
      if (once) process.exitCode = 1;
    }
  }
  if (!once && !controller.signal.aborted) {
    await setTimeout(60_000, undefined, { signal: controller.signal }).catch((error) => {
      if (error.name !== "AbortError") throw error;
    });
  }
} while (!once && !controller.signal.aborted);
