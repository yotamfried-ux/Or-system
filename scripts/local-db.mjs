import { spawnSync } from "node:child_process";

const excluded = "realtime,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor";
const result = spawnSync("supabase", ["start", "-x", excluded], { stdio: "inherit" });
if (result.status !== 0) {
  console.error("Local Supabase did not start. Check that Docker is running, that ports are free, and that there is enough disk space.");
  process.exitCode = result.status || 1;
} else {
  console.log("Local Supabase started.");
}
