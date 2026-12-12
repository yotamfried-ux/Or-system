import "server-only";
import { createCloudSqlSupabaseCompat, getCookieSessionUser } from "../cloudsql-client";

export async function supabaseServer() {
  const user = await getCookieSessionUser();
  return createCloudSqlSupabaseCompat(user, true);
}
