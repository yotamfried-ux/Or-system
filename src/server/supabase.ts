import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const connection = z.object({ url: z.url(), key: z.string().min(1) });

function serverClient(key: string | undefined, token?: string) {
  const config = connection.safeParse({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, key });
  if (!config.success) return null;
  return createClient(config.data.url, config.data.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(token && { accessToken: async () => token }),
  });
}

export function userClient(token: string) {
  return serverClient(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, token);
}

export function jobClient() {
  return serverClient(process.env.SUPABASE_SECRET_KEY);
}
