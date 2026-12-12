import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { reviewTools } from "@/lib/review";

// Review screenshots live outside public/ so a public deployment can never serve them.
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  if (!reviewTools()) return new Response("Not found", { status: 404 });
  const { name } = await params;
  if (!/^[a-z0-9-]+\.jpg$/.test(name)) return new Response("Not found", { status: 404 });
  try {
    const body = await readFile(join(process.cwd(), "review-assets", "shots", name));
    return new Response(body, { headers: { "content-type": "image/jpeg", "cache-control": "no-store" } });
  } catch { return new Response("Not found", { status: 404 }); }
}
