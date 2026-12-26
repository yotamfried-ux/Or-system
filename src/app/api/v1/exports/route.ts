import { rosterSituations } from "@/lib/coach";
import { asUser } from "@/server/trainee";
import { sameOrigin } from "@/server/auth";
// B13–B15: owner-only private export. Authorization, scope validation,
// rate/concurrency limits and audit are enforced in the database; generation is
// server-side and the file is stored only until its one-time download.
import { z } from "zod";
import { withRequestContext } from "@/lib/cloudsql-client";
import { getSession } from "@/lib/session";
import { generateExport, pgServiceRpc } from "@/server/exports";
import { errorResponse, jsonResponse, rpcError } from "@/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const body = z.object({
  id: z.uuid(),
  preview:z.union([z.literal(true),z.string().regex(/^[a-f0-9]{64}$/)]).optional(),
  kind: z.enum(["customers", "financial", "business"]),
  filters: z.record(z.string().max(40), z.union([z.string().max(100), z.number().int()])).default({}),
  columns: z.array(z.string().regex(/^[a-z_]{1,40}$/)).min(1).max(20),
}).strict();

export async function POST(request: Request) {
  if (!sameOrigin(request)) return errorResponse("forbidden", 403);
  const session = await getSession();
  if (!session) return errorResponse("login_required", 401);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse("invalid_export_scope", 400);

  if (!session.caps.owner) return errorResponse("owner_required",403);
  const {id,kind,columns,preview}=parsed.data;
  if (!preview) return errorResponse("preview_required",409);
  try {
    const {rows}=await asUser(async client=>{
      const filters:Record<string,unknown>={...parsed.data.filters};
      delete filters.attention;
      // The same people as under "דורשות טיפול" on the screen.
      if(kind==="customers" && filters.quick==="attention") {
        const {attention}=await rosterSituations(client,session.userId,true);
        if(attention) filters.attention=attention;
      }
      return client.query<{job:{state?:string}}>("select or_private.prepare_workbook($1,$2,$3,$4,$5) job",
        [id,kind,filters,columns,preview===true?null:preview]);
    });
    const job=rows[0].job;
    if(preview===true || job.state!=="generating") return jsonResponse({id,...job});
    // nosemgrep -- owner + immutable scope were validated by prepare_workbook above.
    const generated=await withRequestContext({uid:null,role:"service_role"},async client=>{
      const lock=await client.query<{locked:boolean}>(
        "select pg_try_advisory_xact_lock(hashtextextended('workbook:'||$1::text,0)) locked",[id]);
      if(!lock.rows[0].locked) return null;
      return generateExport(pgServiceRpc(client),id);
    });
    if(!generated) return errorResponse("export_in_progress",409);
    if(!generated.ok) return errorResponse(generated.code,generated.status);
    return jsonResponse({id,state:"ready",rowCount:generated.rowCount,
      downloadToken:generated.downloadToken,expiresAt:generated.expiresAt},201);
  } catch(err) { return rpcError(err as {code?:string;message?:string}); }
}
