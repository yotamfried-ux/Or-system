import "server-only";
import type { DataAccess } from "@/lib/db/types";
import { requestIdentity } from "@/server/auth";
import { pgData } from "@/server/pg-data.mjs";
import { withRequestContext } from "../cloudsql-client";

// Retain the generated schema's compile-time projection inference during cutover.
export async function requestDb() {
  const identity = await requestIdentity();
  const db = pgData(async (fn: Parameters<typeof withRequestContext>[1], options?: Parameters<typeof withRequestContext>[2]) =>
    withRequestContext(await identity.context(),fn,options));
  return { ...db, auth:identity.auth } as unknown as DataAccess & Pick<typeof identity,"auth">;
}
