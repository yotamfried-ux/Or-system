import "server-only";
import { createCloudSqlSupabaseCompat } from "../cloudsql-client";

export function supabaseService() {
  return createCloudSqlSupabaseCompat(null, false);
}
