import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { pgData } from "@/server/pg-data.mjs";
import { withRequestContext } from "../cloudsql-client";

export function supabaseService() {
  const db = pgData((fn: Parameters<typeof withRequestContext>[1]) =>
    withRequestContext({uid:null,role:"service_role"},fn));
  return db as unknown as Pick<SupabaseClient<Database>,"rpc">;
}
