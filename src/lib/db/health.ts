import "server-only";
import { pool } from "@/lib/cloudsql-client";

export const HEALTH_DB_TIMEOUT_MS = 2_000;

export type DbHealthResult = {
  ok: boolean;
  db: "ok" | "down";
  time: string;
};

/**
 * Probes the database with `SELECT 1` bounded by `timeoutMs`.
 * Never throws and never returns error details, hostnames, or version info.
 */
export async function checkDbHealth(
  timeoutMs: number = HEALTH_DB_TIMEOUT_MS,
): Promise<DbHealthResult> {
  const time = new Date().toISOString();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      pool.query("SELECT 1"),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("db_health_timeout")), timeoutMs);
      }),
    ]);
    return { ok: true, db: "ok", time };
  } catch {
    return { ok: false, db: "down", time };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
