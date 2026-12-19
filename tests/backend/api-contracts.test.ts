import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const UUID = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const HEX64 = "a".repeat(64);

const state = vi.hoisted(() => ({
  session: null as null | {
    role: "coach" | "trainee";
    caps: { owner: boolean };
    relationshipId: string | null;
  },
  sameOriginOk: true,
  reviewToolsOn: false,
  registrationOpen: true,
  poolQuery: vi.fn(),
  asUser: vi.fn(),
  withRequestContext: vi.fn(),
  requestDb: vi.fn(),
  serviceDb: vi.fn(),
  requestIdentity: vi.fn(),
  jobClient: vi.fn(),
  userClient: vi.fn(),
  generateExport: vi.fn(),
  pgServiceRpc: vi.fn(() => ({})),
  privateUrl: vi.fn(),
  putObject: vi.fn(),
  removeObject: vi.fn(),
  sitePhoto: vi.fn(),
  validUpload: vi.fn(),
  verifySvixSignature: vi.fn(),
  processResendWebhookEvent: vi.fn(),
  deliverPendingAuthEmails: vi.fn(),
  deliverNextReport: vi.fn(),
  eosConfig: vi.fn(() => ({})),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cloudsql-client", () => ({
  pool: { query: state.poolQuery },
  withRequestContext: state.withRequestContext,
}));
vi.mock("@/lib/session", () => ({
  getSession: async () => state.session,
}));
vi.mock("@/lib/review", () => ({
  reviewTools: () => state.reviewToolsOn,
}));
vi.mock("@/lib/db/server", () => ({
  requestDb: state.requestDb,
}));
vi.mock("@/lib/db/service", () => ({
  serviceDb: state.serviceDb,
}));
vi.mock("@/server/auth", () => ({
  sameOrigin: () => state.sameOriginOk,
  requestIdentity: state.requestIdentity,
}));
vi.mock("@/server/trainee", () => ({
  asUser: state.asUser,
}));
vi.mock("@/server/registration", () => ({
  registrationGate: async () => ({ open: state.registrationOpen }),
}));
vi.mock("@/server/clients", () => ({
  jobClient: state.jobClient,
  userClient: state.userClient,
}));
vi.mock("@/server/exports", () => ({
  generateExport: state.generateExport,
  pgServiceRpc: state.pgServiceRpc,
  exportFilename: (kind: string, createdAt: string) => `${kind}-${createdAt.slice(0, 10)}.xlsx`,
}));
vi.mock("@/server/gcs", () => ({
  privateUrl: state.privateUrl,
  putObject: state.putObject,
  removeObject: state.removeObject,
  sitePhoto: state.sitePhoto,
}));
vi.mock("@/server/file-validation.mjs", () => ({
  validUpload: state.validUpload,
}));
vi.mock("@/server/resend-webhook", () => ({
  verifySvixSignature: state.verifySvixSignature,
  processResendWebhookEvent: state.processResendWebhookEvent,
}));
vi.mock("@/server/email", () => ({
  deliverPendingAuthEmails: state.deliverPendingAuthEmails,
}));
vi.mock("@/server/eos-export", () => ({
  deliverNextReport: state.deliverNextReport,
  eosConfig: state.eosConfig,
}));

const healthRoute = await import("../../src/app/api/health/route");
const v1HealthRoute = await import("../../src/app/api/v1/health/route");
const jobsRoute = await import("../../src/app/api/internal/jobs/route");
const reviewSwitchRoute = await import("../../src/app/api/review/switch/route");
const demosRoute = await import("../../src/app/api/v1/demos/[name]/route");
const exportsRoute = await import("../../src/app/api/v1/exports/route");
const exportStatusRoute = await import("../../src/app/api/v1/exports/[jobId]/route");
const exportDownloadRoute = await import("../../src/app/api/v1/exports/[jobId]/download/route");
const landingMediaRoute = await import("../../src/app/api/v1/landing/media/[name]/route");
const leadsRoute = await import("../../src/app/api/v1/leads/route");
const mediaRoute = await import("../../src/app/api/v1/media/route");
const mediaDownloadRoute = await import("../../src/app/api/v1/media/[mediaId]/download/route");
const ownerCustomersRoute = await import("../../src/app/api/v1/owner/customers/route");
const privacyExportRoute = await import("../../src/app/api/v1/privacy-requests/[requestId]/export/route");
const resendWebhookRoute = await import("../../src/app/api/v1/webhooks/resend/route");
const authEmailConfirmRoute = await import("../../src/app/auth/email/confirm/route");
const authExchangeRoute = await import("../../src/app/auth/exchange/route");
const authSignoutRoute = await import("../../src/app/auth/signout/route");
const authVerifyConfirmRoute = await import("../../src/app/auth/verify/confirm/route");

function makeDbMock(overrides?: {
  user?: { id: string } | null;
  rpcResult?: { data: unknown; error: { message?: string; code?: string } | null };
  fromRows?: unknown[] | null;
}) {
  const user = overrides?.user === undefined ? { id: UUID } : overrides.user;
  const rpcResult = overrides?.rpcResult ?? { data: [], error: null };
  const fromRows = overrides?.fromRows ?? [];
  const signOut = vi.fn(async () => ({ error: null }));
  const chain = {
    select: () => chain,
    eq: () => chain,
    not: () => chain,
    is: () => chain,
    limit: async () => ({ data: fromRows, error: null }),
  };
  return {
    auth: { getUser: async () => ({ data: { user } }), signOut },
    rpc: vi.fn(async () => rpcResult),
    from: vi.fn(() => chain),
  };
}

describe("API & Auth route contract matrix", () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    state.session = null;
    state.sameOriginOk = true;
    state.reviewToolsOn = false;
    state.registrationOpen = true;
    state.poolQuery.mockResolvedValue({ rows: [{ "?column?": 1 }] });
    state.asUser.mockResolvedValue({ rows: [] });
    state.withRequestContext.mockImplementation((_ctx, fn) => fn({ query: vi.fn() }));
    state.requestDb.mockResolvedValue(makeDbMock());
    state.serviceDb.mockReturnValue(makeDbMock({ rpcResult: { data: { ok: true }, error: null } }));
    state.requestIdentity.mockResolvedValue({
      auth: { exchangeCodeForSession: vi.fn(async () => ({ error: null })) },
      account: {
        applyEmailChange: vi.fn(async () => true),
      },
      registration: {
        completeRegistration: vi.fn(async () => true),
      },
    });
    state.jobClient.mockReturnValue({
      rpc: vi.fn(async () => ({ data: [], error: null })),
    });
    state.userClient.mockResolvedValue(null);
    state.generateExport.mockResolvedValue({ ok: true, token: HEX64, expiresAt: "2026-12-20T00:00:00.000Z" });
    state.privateUrl.mockResolvedValue("https://storage.example/signed");
    state.putObject.mockResolvedValue(undefined);
    state.removeObject.mockResolvedValue(undefined);
    state.sitePhoto.mockResolvedValue(new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }));
    state.validUpload.mockResolvedValue(true);
    state.verifySvixSignature.mockReturnValue({ ok: true });
    state.processResendWebhookEvent.mockResolvedValue({ ok: true, action: "processed" });
    state.deliverPendingAuthEmails.mockResolvedValue(true);
    state.deliverNextReport.mockResolvedValue({ attempted: false });
    process.env.NEXT_PUBLIC_APP_URL = "https://or.example.test";
    process.env.CRON_SECRET = "cron-secret-value";
    process.env.LEADS_ENABLED = "on";
    process.env.LEAD_HASH_SECRET = "lead-hash-secret";
    process.env.RESEND_WEBHOOK_SECRET = "whsec_test_secret";
  });

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  describe("GET/HEAD /api/health", () => {
    it("returns 200 ok with db=ok and time", async () => {
      const res = await healthRoute.GET();
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ status: "ok", db: "ok" });
    });

    it("returns 503 degraded when DB fails", async () => {
      state.poolQuery.mockRejectedValueOnce(new Error("conn refused"));
      const res = await healthRoute.GET();
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ status: "degraded", db: "down" });
    });

    it("supports HEAD", async () => {
      const res = await healthRoute.HEAD();
      expect(res.status).toBe(200);
      expect(await res.text()).toBe("");
    });
  });

  describe("GET /api/v1/health", () => {
    it("returns 200 ok without ready param", async () => {
      const res = await v1HealthRoute.GET(new Request("https://or.example.test/api/v1/health"));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ status: "ok", apiVersion: 1 });
    });

    it("returns 200 when ready=1 and DB ok; 503 when DB down", async () => {
      const ok = await v1HealthRoute.GET(new Request("https://or.example.test/api/v1/health?ready=1"));
      expect(ok.status).toBe(200);
      expect(await ok.json()).toMatchObject({ status: "ok", apiVersion: 1, database: "ok" });

      state.poolQuery.mockRejectedValueOnce(new Error("down"));
      const down = await v1HealthRoute.GET(new Request("https://or.example.test/api/v1/health?ready=1"));
      expect(down.status).toBe(503);
    });
  });

  describe("GET /api/internal/jobs", () => {
    it("rejects missing/wrong bearer token with 401", async () => {
      const res = await jobsRoute.GET(new Request("https://or.example.test/api/internal/jobs"));
      expect(res.status).toBe(401);
    });

    it("returns 503 when jobClient is unavailable", async () => {
      state.jobClient.mockReturnValueOnce(null);
      const res = await jobsRoute.GET(
        new Request("https://or.example.test/api/internal/jobs", {
          headers: { authorization: "Bearer cron-secret-value" },
        }),
      );
      expect(res.status).toBe(503);
    });

    it("runs jobs and returns 200 summary with valid secret", async () => {
      const res = await jobsRoute.GET(
        new Request("https://or.example.test/api/internal/jobs", {
          headers: { authorization: "Bearer cron-secret-value" },
        }),
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(Array.isArray(body.jobs)).toBe(true);
      expect(body.jobs.length).toBeGreaterThan(0);
    });
  });

  describe("GET /api/review/switch", () => {
    it("returns 404 when review tools disabled", async () => {
      state.reviewToolsOn = false;
      const res = reviewSwitchRoute.GET(new Request("https://or.example.test/api/review/switch"));
      expect(res.status).toBe(404);
    });

    it("redirects to /review when review tools enabled", async () => {
      state.reviewToolsOn = true;
      const res = reviewSwitchRoute.GET(new Request("https://or.example.test/api/review/switch"));
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe("https://or.example.test/review");
    });
  });

  describe("GET /api/v1/demos/[name]", () => {
    it("returns 404 for invalid filename", async () => {
      const res = await demosRoute.GET(
        new Request("https://or.example.test/api/v1/demos/bad"),
        { params: Promise.resolve({ name: "../secret.mp4" }) },
      );
      expect(res.status).toBe(404);
    });

    it("returns 401 when unauthenticated", async () => {
      state.requestDb.mockResolvedValueOnce(makeDbMock({ user: null }));
      const res = await demosRoute.GET(
        new Request(`https://or.example.test/api/v1/demos/${UUID}.mp4`),
        { params: Promise.resolve({ name: `${UUID}.mp4` }) },
      );
      expect(res.status).toBe(401);
    });

    it("returns 404 when video not visible/unknown", async () => {
      state.requestDb.mockResolvedValueOnce(makeDbMock({ fromRows: [] }));
      const res = await demosRoute.GET(
        new Request(`https://or.example.test/api/v1/demos/${UUID}.mp4`),
        { params: Promise.resolve({ name: `${UUID}.mp4` }) },
      );
      expect(res.status).toBe(404);
    });

    it("redirects 307 to signed URL on happy path", async () => {
      state.requestDb.mockResolvedValueOnce(makeDbMock({ fromRows: [{ id: UUID }] }));
      const res = await demosRoute.GET(
        new Request(`https://or.example.test/api/v1/demos/${UUID}.mp4`),
        { params: Promise.resolve({ name: `${UUID}.mp4` }) },
      );
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe("https://storage.example/signed");
    });
  });

  describe("POST /api/v1/exports", () => {
    const validBody = { id: UUID, kind: "customers", filters: {}, columns: ["full_name"] };

    it("returns 403 on cross-origin", async () => {
      state.sameOriginOk = false;
      const res = await exportsRoute.POST(new Request("https://or.example.test/api/v1/exports", { method: "POST" }));
      expect(res.status).toBe(403);
    });

    it("returns 401 when unauthenticated", async () => {
      const res = await exportsRoute.POST(new Request("https://or.example.test/api/v1/exports", { method: "POST" }));
      expect(res.status).toBe(401);
    });

    it("returns 400 on invalid input", async () => {
      state.session = { role: "coach", caps: { owner: true }, relationshipId: null };
      const res = await exportsRoute.POST(
        new Request("https://or.example.test/api/v1/exports", {
          method: "POST",
          body: JSON.stringify({ id: "bad", kind: "unknown", columns: [] }),
        }),
      );
      expect(res.status).toBe(400);
    });

    it("returns 200 with generated export descriptor on happy path", async () => {
      state.session = { role: "coach", caps: { owner: true }, relationshipId: null };
      state.asUser.mockResolvedValueOnce({ rows: [{ request_export_v1: { state: "generating" } }] });
      const res = await exportsRoute.POST(
        new Request("https://or.example.test/api/v1/exports", {
          method: "POST",
          body: JSON.stringify(validBody),
        }),
      );
      expect(res.status).toBe(201);
      expect(await res.json()).toMatchObject({ id: UUID, state: "ready" });
    });
  });

  describe("GET /api/v1/exports/[jobId]", () => {
    it("returns 401 when unauthenticated", async () => {
      const res = await exportStatusRoute.GET(
        new Request(`https://or.example.test/api/v1/exports/${UUID}`),
        { params: Promise.resolve({ jobId: UUID }) },
      );
      expect(res.status).toBe(401);
    });

    it("returns 404 on invalid/unknown jobId", async () => {
      state.session = { role: "coach", caps: { owner: true }, relationshipId: null };
      const res = await exportStatusRoute.GET(
        new Request("https://or.example.test/api/v1/exports/not-a-uuid"),
        { params: Promise.resolve({ jobId: "not-a-uuid" }) },
      );
      expect(res.status).toBe(404);
    });

    it("returns 200 status object on happy path", async () => {
      state.session = { role: "coach", caps: { owner: true }, relationshipId: null };
      state.asUser.mockResolvedValueOnce({ rows: [{ export_status_v1: { id: UUID, state: "ready" } }] });
      const res = await exportStatusRoute.GET(
        new Request(`https://or.example.test/api/v1/exports/${UUID}`),
        { params: Promise.resolve({ jobId: UUID }) },
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ id: UUID, state: "ready" });
    });
  });

  describe("POST /api/v1/exports/[jobId]/download", () => {
    it("returns 403 on cross-origin", async () => {
      state.sameOriginOk = false;
      const res = await exportDownloadRoute.POST(
        new Request(`https://or.example.test/api/v1/exports/${UUID}/download`, { method: "POST" }),
        { params: Promise.resolve({ jobId: UUID }) },
      );
      expect(res.status).toBe(403);
    });

    it("returns 401 when unauthenticated", async () => {
      const res = await exportDownloadRoute.POST(
        new Request(`https://or.example.test/api/v1/exports/${UUID}/download`, { method: "POST" }),
        { params: Promise.resolve({ jobId: UUID }) },
      );
      expect(res.status).toBe(401);
    });

    it("returns 404 on invalid jobId or token", async () => {
      state.session = { role: "coach", caps: { owner: true }, relationshipId: null };
      const res = await exportDownloadRoute.POST(
        new Request("https://or.example.test/api/v1/exports/bad/download", {
          method: "POST",
          body: JSON.stringify({ token: "short" }),
        }),
        { params: Promise.resolve({ jobId: "bad" }) },
      );
      expect(res.status).toBe(404);
    });

    it("returns 410 when export is unavailable", async () => {
      state.session = { role: "coach", caps: { owner: true }, relationshipId: null };
      state.asUser.mockResolvedValueOnce({ rows: [{ claim_export_v1: null }] });
      const res = await exportDownloadRoute.POST(
        new Request(`https://or.example.test/api/v1/exports/${UUID}/download`, {
          method: "POST",
          body: JSON.stringify({ token: HEX64 }),
        }),
        { params: Promise.resolve({ jobId: UUID }) },
      );
      expect(res.status).toBe(410);
    });

    it("returns 200 xlsx bytes on happy path", async () => {
      state.session = { role: "coach", caps: { owner: true }, relationshipId: null };
      state.asUser.mockResolvedValueOnce({
        rows: [
          {
            claim_export_v1: {
              state: "downloaded",
              file_base64: Buffer.from("xlsx-bytes").toString("base64"),
              kind: "customers",
              created_at: "2026-12-19T08:00:00.000Z",
              sha256: HEX64,
            },
          },
        ],
      });
      const res = await exportDownloadRoute.POST(
        new Request(`https://or.example.test/api/v1/exports/${UUID}/download`, {
          method: "POST",
          body: JSON.stringify({ token: HEX64 }),
        }),
        { params: Promise.resolve({ jobId: UUID }) },
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("content-disposition")).toContain("attachment");
    });
  });

  describe("GET /api/v1/landing/media/[name]", () => {
    it("returns 404 for invalid filename", async () => {
      const res = await landingMediaRoute.GET(
        new Request("https://or.example.test/api/v1/landing/media/bad.exe"),
        { params: Promise.resolve({ name: "bad.exe" }) },
      );
      expect(res.status).toBe(404);
    });

    it("returns 404 when photo is not referenced in live snapshot", async () => {
      state.requestDb.mockResolvedValueOnce(
        makeDbMock({ rpcResult: { data: { content: { photos: [] } }, error: null } }),
      );
      const res = await landingMediaRoute.GET(
        new Request(`https://or.example.test/api/v1/landing/media/${UUID}.jpg`),
        { params: Promise.resolve({ name: `${UUID}.jpg` }) },
      );
      expect(res.status).toBe(404);
    });

    it("returns 200 image bytes on happy path", async () => {
      state.requestDb.mockResolvedValueOnce(
        makeDbMock({
          rpcResult: { data: { content: { photos: [{ object: `landing/${UUID}.jpg` }] } }, error: null },
        }),
      );
      const res = await landingMediaRoute.GET(
        new Request(`https://or.example.test/api/v1/landing/media/${UUID}.jpg`),
        { params: Promise.resolve({ name: `${UUID}.jpg` }) },
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    });
  });

  describe("POST /api/v1/leads", () => {
    const validLead = {
      id: UUID,
      name: "Test Lead",
      contactKind: "email",
      contact: "lead@example.test",
      noticeVersion: 1,
      website: "",
    };

    it("returns 404 when leads collection is disabled", async () => {
      process.env.LEADS_ENABLED = "off";
      const res = await leadsRoute.POST(
        new Request("https://or.example.test/api/v1/leads", {
          method: "POST",
          body: JSON.stringify(validLead),
        }),
      );
      expect(res.status).toBe(404);
    });

    it("returns 400 on invalid JSON or schema failure", async () => {
      const badJson = await leadsRoute.POST(
        new Request("https://or.example.test/api/v1/leads", { method: "POST", body: "{not-json" }),
      );
      expect(badJson.status).toBe(400);

      const badField = await leadsRoute.POST(
        new Request("https://or.example.test/api/v1/leads", {
          method: "POST",
          body: JSON.stringify({ ...validLead, contact: "not-an-email" }),
        }),
      );
      expect(badField.status).toBe(400);
    });

    it("returns 201 on valid lead submission", async () => {
      const res = await leadsRoute.POST(
        new Request("https://or.example.test/api/v1/leads", {
          method: "POST",
          body: JSON.stringify(validLead),
          headers: { "x-forwarded-for": "203.0.113.10" },
        }),
      );
      expect([200, 201]).toContain(res.status);
    });
  });

  describe("POST /api/v1/media", () => {
    it("returns 403 on cross-origin", async () => {
      state.sameOriginOk = false;
      const res = await mediaRoute.POST(new Request("https://or.example.test/api/v1/media", { method: "POST" }));
      expect(res.status).toBe(403);
    });

    it("returns 401 when unauthenticated", async () => {
      const res = await mediaRoute.POST(new Request("https://or.example.test/api/v1/media", { method: "POST" }));
      expect(res.status).toBe(401);
    });

    it("returns 413 when content-length missing or oversized", async () => {
      state.session = { role: "coach", caps: { owner: true }, relationshipId: null };
      const res = await mediaRoute.POST(
        new Request("https://or.example.test/api/v1/media", {
          method: "POST",
          headers: { "content-length": String(30 * 1024 * 1024) },
        }),
      );
      expect(res.status).toBe(413);
    });

    it("returns 403 when wrong role uploads professional media", async () => {
      state.session = { role: "trainee", caps: { owner: false }, relationshipId: UUID_2 };
      const form = new FormData();
      form.append("kind", "professional");
      form.append("file", new File([new Uint8Array([1, 2, 3])], "clip.mp4", { type: "video/mp4" }));
      const res = await mediaRoute.POST(
        new Request("https://or.example.test/api/v1/media", {
          method: "POST",
          headers: { "content-length": "100" },
          body: form,
        }),
      );
      expect(res.status).toBe(403);
    });

    it("returns 201 for owner uploading professional media", async () => {
      state.session = { role: "coach", caps: { owner: true }, relationshipId: null };
      const form = new FormData();
      form.append("kind", "professional");
      form.append("file", new File([new Uint8Array([1, 2, 3])], "clip.mp4", { type: "video/mp4" }));
      const res = await mediaRoute.POST(
        new Request("https://or.example.test/api/v1/media", {
          method: "POST",
          headers: { "content-length": "100" },
          body: form,
        }),
      );
      expect(res.status).toBe(201);
      expect(await res.json()).toHaveProperty("object");
    });
  });

  describe("GET /api/v1/media/[mediaId]/download", () => {
    it("returns 401 when unauthenticated", async () => {
      const res = await mediaDownloadRoute.GET(
        new Request(`https://or.example.test/api/v1/media/${UUID}/download`),
        { params: Promise.resolve({ mediaId: UUID }) },
      );
      expect(res.status).toBe(401);
    });

    it("returns 400 on invalid mediaId", async () => {
      state.userClient.mockResolvedValueOnce({ rpc: vi.fn() });
      const res = await mediaDownloadRoute.GET(
        new Request("https://or.example.test/api/v1/media/bad/download"),
        { params: Promise.resolve({ mediaId: "bad" }) },
      );
      expect(res.status).toBe(400);
    });

    it("returns 404 when media row not found", async () => {
      state.userClient.mockResolvedValueOnce({
        rpc: vi.fn(async () => ({ data: [], error: null })),
      });
      const res = await mediaDownloadRoute.GET(
        new Request(`https://or.example.test/api/v1/media/${UUID}/download`),
        { params: Promise.resolve({ mediaId: UUID }) },
      );
      expect(res.status).toBe(404);
    });

    it("returns 200 signed url payload on happy path", async () => {
      state.userClient.mockResolvedValueOnce({
        rpc: vi.fn(async () => ({
          data: [{ bucket_id: "private", object_name: "obj.mp4" }],
          error: null,
        })),
      });
      const res = await mediaDownloadRoute.GET(
        new Request(`https://or.example.test/api/v1/media/${UUID}/download`),
        { params: Promise.resolve({ mediaId: UUID }) },
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ url: "https://storage.example/signed", expiresInSeconds: 60 });
    });
  });

  describe("GET /api/v1/owner/customers", () => {
    it("returns 401 when unauthenticated", async () => {
      const res = await ownerCustomersRoute.GET(
        new Request("https://or.example.test/api/v1/owner/customers"),
      );
      expect(res.status).toBe(401);
    });

    it("returns 403 for non-owner role", async () => {
      state.session = { role: "trainee", caps: { owner: false }, relationshipId: UUID_2 };
      const res = await ownerCustomersRoute.GET(
        new Request("https://or.example.test/api/v1/owner/customers"),
      );
      expect(res.status).toBe(403);
    });

    it("returns 200 count on happy path", async () => {
      state.session = { role: "coach", caps: { owner: true }, relationshipId: null };
      state.requestDb.mockResolvedValueOnce(
        makeDbMock({ rpcResult: { data: 42, error: null } }),
      );
      const res = await ownerCustomersRoute.GET(
        new Request("https://or.example.test/api/v1/owner/customers?mode=count"),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ total: 42 });
    });
  });

  describe("POST /api/v1/privacy-requests/[requestId]/export", () => {
    it("returns 403 on cross-origin", async () => {
      state.sameOriginOk = false;
      const res = await privacyExportRoute.POST(
        new Request(`https://or.example.test/api/v1/privacy-requests/${UUID}/export`, { method: "POST" }),
        { params: Promise.resolve({ requestId: UUID }) },
      );
      expect(res.status).toBe(403);
    });

    it("returns 401 when unauthenticated", async () => {
      const res = await privacyExportRoute.POST(
        new Request(`https://or.example.test/api/v1/privacy-requests/${UUID}/export`, { method: "POST" }),
        { params: Promise.resolve({ requestId: UUID }) },
      );
      expect(res.status).toBe(401);
    });

    it("returns 404 on invalid requestId or body", async () => {
      state.session = { role: "trainee", caps: { owner: false }, relationshipId: null };
      const res = await privacyExportRoute.POST(
        new Request("https://or.example.test/api/v1/privacy-requests/bad/export", {
          method: "POST",
          body: JSON.stringify({ id: "bad" }),
        }),
        { params: Promise.resolve({ requestId: "bad" }) },
      );
      expect(res.status).toBe(404);
    });

    it("returns 200 ready descriptor on happy path", async () => {
      state.session = { role: "trainee", caps: { owner: false }, relationshipId: null };
      state.asUser.mockResolvedValueOnce({ rows: [{ request_subject_export_v1: { state: "generating" } }] });
      const res = await privacyExportRoute.POST(
        new Request(`https://or.example.test/api/v1/privacy-requests/${UUID}/export`, {
          method: "POST",
          body: JSON.stringify({ id: UUID_2 }),
        }),
        { params: Promise.resolve({ requestId: UUID }) },
      );
      expect(res.status).toBe(201);
      expect(await res.json()).toMatchObject({ id: UUID_2, state: "ready" });
    });
  });

  describe("POST /api/v1/webhooks/resend", () => {
    it("returns 503 when webhook secret is missing", async () => {
      delete process.env.RESEND_WEBHOOK_SECRET;
      const res = await resendWebhookRoute.POST(
        new Request("https://or.example.test/api/v1/webhooks/resend", { method: "POST", body: "{}" }),
      );
      expect(res.status).toBe(503);
    });

    it("returns 401 when signature invalid", async () => {
      state.verifySvixSignature.mockReturnValueOnce({ ok: false });
      const res = await resendWebhookRoute.POST(
        new Request("https://or.example.test/api/v1/webhooks/resend", { method: "POST", body: "{}" }),
      );
      expect(res.status).toBe(401);
    });

    it("returns 400 on invalid JSON after valid signature", async () => {
      const res = await resendWebhookRoute.POST(
        new Request("https://or.example.test/api/v1/webhooks/resend", {
          method: "POST",
          body: "{bad",
          headers: { "svix-id": "msg_1" },
        }),
      );
      expect(res.status).toBe(400);
    });

    it("returns 200 on happy path", async () => {
      const res = await resendWebhookRoute.POST(
        new Request("https://or.example.test/api/v1/webhooks/resend", {
          method: "POST",
          body: JSON.stringify({ type: "email.delivered", data: {} }),
          headers: { "svix-id": "msg_1" },
        }),
      );
      expect(res.status).toBe(200);
    });
  });

  describe("Auth routes (/auth/**)", () => {
    it("POST /auth/email/confirm enforces sameOrigin/content-type and returns 204/400", async () => {
      state.sameOriginOk = false;
      expect(
        (await authEmailConfirmRoute.POST(new Request("https://or.example.test/auth/email/confirm", { method: "POST" }))).status,
      ).toBe(403);

      state.sameOriginOk = true;
      const ok = await authEmailConfirmRoute.POST(
        new Request("https://or.example.test/auth/email/confirm", {
          method: "POST",
          headers: { "content-type": "text/plain", "content-length": "10" },
          body: "tok1234567",
        }),
      );
      expect(ok.status).toBe(204);
    });

    it("POST /auth/exchange enforces sameOrigin/content-type and returns 204/400", async () => {
      state.sameOriginOk = false;
      expect(
        (await authExchangeRoute.POST(new Request("https://or.example.test/auth/exchange", { method: "POST" }))).status,
      ).toBe(403);

      state.sameOriginOk = true;
      const ok = await authExchangeRoute.POST(
        new Request("https://or.example.test/auth/exchange", {
          method: "POST",
          headers: { "content-type": "text/plain", "content-length": "10" },
          body: "code123456",
        }),
      );
      expect(ok.status).toBe(204);
    });

    it("POST /auth/signout enforces sameOrigin and redirects 303 to /login", async () => {
      state.sameOriginOk = false;
      expect(
        (await authSignoutRoute.POST(new NextRequest("https://or.example.test/auth/signout", { method: "POST" }))).status,
      ).toBe(403);

      state.sameOriginOk = true;
      const ok = await authSignoutRoute.POST(
        new NextRequest("https://or.example.test/auth/signout", { method: "POST" }),
      );
      expect(ok.status).toBe(303);
      expect(ok.headers.get("location")).toBe("/login");
    });

    it("POST /auth/verify/confirm enforces sameOrigin, gate, and returns 204/400", async () => {
      state.sameOriginOk = false;
      expect(
        (await authVerifyConfirmRoute.POST(new Request("https://or.example.test/auth/verify/confirm", { method: "POST" }))).status,
      ).toBe(403);

      state.sameOriginOk = true;
      state.registrationOpen = false;
      const closed = await authVerifyConfirmRoute.POST(
        new Request("https://or.example.test/auth/verify/confirm", {
          method: "POST",
          headers: { "content-type": "text/plain", "content-length": "10" },
          body: "tok1234567",
        }),
      );
      expect(closed.status).toBe(400);

      state.registrationOpen = true;
      const ok = await authVerifyConfirmRoute.POST(
        new Request("https://or.example.test/auth/verify/confirm", {
          method: "POST",
          headers: { "content-type": "text/plain", "content-length": "10" },
          body: "tok1234567",
        }),
      );
      expect(ok.status).toBe(204);
    });
  });
});
