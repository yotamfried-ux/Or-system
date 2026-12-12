import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseService } from "@/lib/supabase/service";
import { sameOrigin } from "./auth";

export async function userClient(request:Request) {
  if(request.method!=="GET" && !sameOrigin(request)) return null;
  const client=await supabaseServer();
  if(!(await client.auth.getUser()).data.user) return null;
  return client as unknown as Pick<SupabaseClient,"rpc">;
}

export function jobClient() {
  return supabaseService() as unknown as Pick<SupabaseClient,"rpc">;
}
