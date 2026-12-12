import "server-only";
import type { DataAccess } from "@/lib/db/types";
import { requestDb } from "@/lib/db/server";
import { serviceDb } from "@/lib/db/service";
import { sameOrigin } from "./auth";

export async function userClient(request:Request) {
  if(request.method!=="GET" && !sameOrigin(request)) return null;
  const client=await requestDb();
  if(!(await client.auth.getUser()).data.user) return null;
  return client as unknown as Pick<DataAccess,"rpc">;
}

export function jobClient() {
  return serviceDb() as unknown as Pick<DataAccess,"rpc">;
}
