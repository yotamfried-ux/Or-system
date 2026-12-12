import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { requestIdentity } from "@/server/auth";
import { pgData } from "@/server/pg-data.mjs";
import { withRequestContext } from "../cloudsql-client";

// Retain the generated schema's compile-time projection inference during cutover.
export async function supabaseServer() {
  const identity = await requestIdentity();
  const db = pgData(async (fn: Parameters<typeof withRequestContext>[1]) =>
    withRequestContext(await identity.context(),fn));
  return { ...db, auth:identity.auth } as unknown as Pick<SupabaseClient<Database>,"from"|"rpc"> & Pick<typeof identity,"auth">;
}
