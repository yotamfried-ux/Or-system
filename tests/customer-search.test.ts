import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/v1/owner/customers/route";

const { session, rpc } = vi.hoisted(() => ({
  session: vi.fn(async () => ({ caps: { owner: true } })),
  rpc: vi.fn(),
}));
vi.mock("@/lib/session", () => ({ getSession: session }));
vi.mock("@/lib/db/server", () => ({ requestDb: async () => ({ rpc }) }));
afterEach(() => vi.clearAllMocks());
const request = (params: string) => GET(new Request("https://example.test/customers?" + params));

it("forwards identical filters for page and count, including today and literal text", async () => {
  const row = { relationship_id: "00000000-0000-0000-0000-000000000012", name: "לקוח" };
  const scope = "quick=ending&status=active&tier=premium&expiring_within_days=0&plan_code=p1&query=%25";
  const filters = { quick: "ending", status: "active", tier: "premium", expiring_within_days: 0, plan_code: "p1", query: "%" };
  rpc.mockResolvedValueOnce({ data: { rows: [row], total: 26, offset: 25, limit: 25 } });
  const result = await request(scope + "&sort=expiry&offset=25");
  expect((await result.json()).rows).toEqual([row]);
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(rpc).toHaveBeenCalledWith("owner_customers_v1", { p_filters: filters, p_sort: "expiry", p_offset: 25, p_limit: 25 });
  rpc.mockResolvedValueOnce({ data: 26 });
  expect(await (await request(scope + "&mode=count")).json()).toEqual({ total: 26 });
  expect(rpc).toHaveBeenCalledWith("owner_customers_count_v1", { p_filters: filters });
});

it.each(["offset=-1", "offset=2147483648", "quick=x", "query=a&query=b", "expiring_within_days=1.5",
  "expiring_within_days=367", "tier=x", "status=missing", "mode=other", "sort=random", "limit=0", "unrecognized=1"])(
  "rejects invalid searches before reading contacts (%s)", async params => {
    expect((await request(params)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

it("distinguishes an empty tail from a lost or truncated response", async () => {
  rpc.mockResolvedValueOnce({ data: { rows: [], total: 25, offset: 25, limit: 25 } });
  expect((await request("offset=25")).status).toBe(200);
  for (const data of [null, { rows: [], total: 1, offset: 0, limit: 25 }]) {
    rpc.mockResolvedValueOnce({ data });
    expect((await request("")).status).toBe(500);
  }
  rpc.mockResolvedValueOnce({ data: null });
  expect((await request("mode=count")).status).toBe(500);
  rpc.mockRejectedValueOnce(new Error("connection lost"));
  expect((await request("")).status).toBe(500);
  rpc.mockResolvedValueOnce({ error: { message: "private" } });
  expect(await (await request("")).json()).toEqual({ error: "customer_search_failed" });
});

it("enforces ownership before parsing filters", async () => {
  session.mockResolvedValueOnce({ caps: { owner: false } });
  expect((await request("tier=x")).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
