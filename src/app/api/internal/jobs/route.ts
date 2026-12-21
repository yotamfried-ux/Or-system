import { removeObject } from "@/server/gcs";
import { deliverPendingAuthEmails, emailQueueHealth } from "@/server/email";
import { cronAuthorized, errorResponse, jsonResponse } from "@/server/http";
import { deliverNextReport, eosConfig } from "@/server/eos-export";
import { jobClient } from "@/server/clients";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type JobClient = NonNullable<ReturnType<typeof jobClient>>;
type Job = "membership" | "engagement" | "media_deletion" | "export_purge" | "retention" | "eos_export" | "email_delivery";

async function deleteApprovedMedia(client: JobClient): Promise<boolean> {
  const { data, error } = await client.rpc("private_media_deletion_queue_v1", { p_limit: 15 });
  if (error || !data) return false;

  const outcomes = await Promise.all(
    data.map(async ({ media_id, bucket_id, object_name }: {
      media_id: string;
      bucket_id: string;
      object_name: string;
    }) => {
      try { await removeObject(bucket_id,object_name); } catch {return false;}
      const confirmation = await client.rpc("confirm_private_media_deletion_v1", { p_media_id: media_id });
      return !confirmation.error;
    }),
  );
  return outcomes.every((ok) => ok);
}

export async function GET(request: Request) {
  if (!cronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return errorResponse("login_required", 401);
  }
  const client = jobClient();
  if (!client) return errorResponse("service_unavailable", 503);

  const jobs: Record<Job, () => Promise<boolean | "busy">> = {
    membership: async () => !(await client.rpc("run_membership_jobs", { p_limit: 100 })).error,
    engagement: async () => {
      const {data,error}=await client.rpc("run_engagement_jobs");
      if (error || !data || typeof data!=="object" || Array.isArray(data)) return false;
      return data.busy===true ? "busy" : true;
    },
    media_deletion: () => deleteApprovedMedia(client),
    export_purge: async () => !(await client.rpc("purge_exports_v1")).error,
    // Deletes only datasets with an approved retention policy (none approved yet, O08).
    // A07: sends at most one queued aggregate report per run; no-op unless enabled and approved.
    eos_export: async () => {
      const built = await client.rpc("pi_build_due_v1");
      if (built.error) return false;
      const outcome = await deliverNextReport((fn, args) => client.rpc(fn as "pi_next_report_v1"|"pi_record_delivery_v2"|"pi_confirm_claim_v1", args as never), eosConfig());
      return !outcome.attempted || outcome.status === 200 || outcome.status === 201;
    },
    retention: async () => !(await client.rpc("run_retention_v1", { p_dry_run: false, p_limit: 1000 })).error,
    email_delivery: async () => {
      const ok = await deliverPendingAuthEmails(20);
      const counts = await emailQueueHealth();
      const warning = !ok || counts.expired || counts.dead || counts.adverse || counts.due;
      console.info(JSON.stringify({event:"email_queue", severity:warning ? "WARNING" : "INFO", ...counts}));
      return ok;
    },
  };
  const run = async (job: Job) => {
    const attemptedAt = new Date().toISOString();
    let succeeded = false;
    try {
      const result = await jobs[job]();
      if (result === "busy") {
        // Only the worker that holds the advisory lock can report its outcome.
        console.info(JSON.stringify({event:"job_busy",severity:"INFO",job}));
        return {job,ok:true,skipped:"busy" as const};
      }
      succeeded = result;
    } catch {
      succeeded = false;
    }
    let recorded = false;
    try {
      const heartbeat = await client.rpc("record_job_run_v1", {
        p_job: job, p_ok: succeeded, p_attempted_at: attemptedAt,
      });
      recorded = !heartbeat.error;
    } catch {
      recorded = false;
    }
    if (!succeeded || !recorded) {
      console.error(JSON.stringify({event:"job_failed",severity:"ERROR",job,succeeded,recorded}));
    }
    return { job, ok: succeeded && recorded };
  };
  const selected = new URL(request.url).searchParams.getAll("job");
  if (selected.length) {
    if (selected.length !== 1 || !Object.hasOwn(jobs, selected[0])) return errorResponse("invalid_job", 400);
    const outcome = await run(selected[0] as Job);
    return jsonResponse({jobs:[outcome]}, outcome.skipped ? 202 : outcome.ok ? 200 : 503);
  }
  const deletion = run("media_deletion");
  const delivery = run("email_delivery");
  const membership = await run("membership");
  const engagement = await run("engagement");
  const purge = await run("export_purge");
  const retention = await run("retention");
  const eosExport = await run("eos_export");
  const outcomes = [membership, engagement, purge, retention, eosExport, await deletion, await delivery];
  return jsonResponse({ jobs: outcomes }, outcomes.every(({ ok }) => ok) ? 200 : 503);
}


// Cloud Scheduler uses POST with an explicit job. Preserve the local GET sweep.
export async function POST(request: Request) {
  if (!cronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return errorResponse("login_required", 401);
  }
  if (!new URL(request.url).searchParams.has("job")) return errorResponse("invalid_job", 400);
  return GET(request);
}
