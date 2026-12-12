import "server-only";
import type { DataAccess } from "@/lib/db/types";
import { pgData } from "@/server/pg-data.mjs";
import { withRequestContext } from "../cloudsql-client";

export function serviceDb() {
  const db = pgData((fn: Parameters<typeof withRequestContext>[1]) =>
    withRequestContext({uid:null,role:"service_role"},fn));
  return db as unknown as Pick<DataAccess,"rpc">;
}
