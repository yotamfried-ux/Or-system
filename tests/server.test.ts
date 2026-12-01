import { describe, expect, it } from "vitest";
import { bearerCredential, cronAuthorized, providerStatus, jsonResponse } from "../src/server/http";

describe("API boundary", () => {
  it("requires one bearer credential", () => {
    expect(bearerCredential("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(bearerCredential("bearer test-token")).toBe("test-token");
    expect(bearerCredential("Bearer abc, Bearer def")).toBeNull();
    expect(bearerCredential("Basic abc")).toBeNull();
  });

  it("requires the complete cron secret and a configured secret", () => {
    expect(cronAuthorized("Bearer receiver", "receiver")).toBe(true);
    expect(cronAuthorized("Bearer receive", "receiver")).toBe(false);
    expect(cronAuthorized("Bearer receiveR", "receiver")).toBe(false);
    expect(cronAuthorized("Bearer receiver", "")).toBe(false);
  });

  it("normalizes provider authorization and operational errors", () => {
    expect(providerStatus("42501")).toBe(404);
    expect(providerStatus("PT429")).toBe(429);
    expect(providerStatus("XX000")).toBe(503);
  });

  it("disables browser and intermediary caching for authenticated responses", () => {
    expect(jsonResponse({ ok: true }).headers.get("cache-control")).toBe("private, no-store");
  });
});
