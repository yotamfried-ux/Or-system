#!/usr/bin/env node
/**
 * Operator helper for Q04 / Q23: exchanges a Google OAuth 2.0 authorization code
 * (minimum `https://www.googleapis.com/auth/gmail.send` scope) for a refresh token
 * and optionally writes it directly to GCP Secret Manager without printing secrets.
 *
 * Usage:
 *   1. Print authorization URL:
 *      node scripts/ops/gmail-oauth-setup.mjs auth-url --client-id=<ID> --redirect-uri=http://127.0.0.1:8765/cb
 *   2. Exchange code (never pass tokens in chat; run locally in operator shell):
 *      node scripts/ops/gmail-oauth-setup.mjs exchange --client-id=<ID> --client-secret=<SECRET> --code=<CODE> --redirect-uri=http://127.0.0.1:8765/cb --project=or-review-client --write-secrets
 */
import { execFileSync } from "node:child_process";

const args = Object.fromEntries(
  process.argv.slice(3).map((a) => {
    const [k, ...v] = a.replace(/^--/, "").split("=");
    return [k, v.length ? v.join("=") : "true"];
  }),
);
const cmd = process.argv[2];

if (cmd === "auth-url") {
  if (!args["client-id"]) throw new Error("--client-id is required");
  const redirect = args["redirect-uri"] || "http://127.0.0.1:8765/cb";
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", args["client-id"]);
  url.searchParams.set("redirect_uri", redirect);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "https://www.googleapis.com/auth/gmail.send");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  console.log(url.toString());
} else if (cmd === "exchange") {
  const clientId = args["client-id"];
  const clientSecret = args["client-secret"];
  const code = args.code;
  const redirectUri = args["redirect-uri"] || "http://127.0.0.1:8765/cb";
  if (!clientId || !clientSecret || !code) {
    throw new Error("--client-id, --client-secret, and --code are required");
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }).toString(),
  });
  const body = await res.json();
  if (!res.ok || !body.refresh_token) {
    throw new Error(`Token exchange failed (${res.status}): ${body.error ?? "no refresh_token"}`);
  }
  if (args["write-secrets"] === "true") {
    const project = args.project || "or-review-client";
    const upsertSecret = (name, value) => {
      try {
        execFileSync("gcloud", ["secrets", "describe", name, `--project=${project}`], { stdio: "ignore" });
      } catch {
        execFileSync("gcloud", ["secrets", "create", name, `--project=${project}`, "--replication-policy=automatic"], { stdio: "inherit" });
      }
      execFileSync("gcloud", ["secrets", "versions", "add", name, `--project=${project}`, "--data-file=-"], {
        input: value,
        stdio: ["pipe", "inherit", "inherit"],
      });
    };
    upsertSecret("GMAIL_OAUTH_CLIENT_ID", clientId);
    upsertSecret("GMAIL_OAUTH_CLIENT_SECRET", clientSecret);
    upsertSecret("GMAIL_OAUTH_REFRESH_TOKEN", body.refresh_token);
    if (args["email-from"]) upsertSecret("EMAIL_FROM", args["email-from"]);
    console.log("Updated Secret Manager secrets (values redacted).");
  } else {
    console.log("Token exchange succeeded (refresh_token received; re-run with --write-secrets to store in Secret Manager).");
  }
} else {
  console.log("Usage: auth-url | exchange");
  process.exit(1);
}
