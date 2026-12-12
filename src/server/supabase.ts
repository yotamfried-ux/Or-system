import { createCloudSqlSupabaseCompat, verifySessionToken } from "../lib/cloudsql-client";

export function userClient(token: string) {
  const user = verifySessionToken(token);
  if (!user) return null;
  return createCloudSqlSupabaseCompat(user, false);
}

export function jobClient() {
  return createCloudSqlSupabaseCompat(null, false);
}
