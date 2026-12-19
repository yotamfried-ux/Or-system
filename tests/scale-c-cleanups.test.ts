import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getPool, hasDatabaseConfig, pool, withRequestContext } from "../src/lib/cloudsql-client";
import { clampLimit, clampOffset, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT, parsePageParam } from "../src/lib/coach";

describe("cloudsql-client database config guard", () => {
  const originalCloudSql = process.env.CLOUD_SQL_DATABASE_URL;
  const originalDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    delete process.env.CLOUD_SQL_DATABASE_URL;
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    if (originalCloudSql === undefined) delete process.env.CLOUD_SQL_DATABASE_URL;
    else process.env.CLOUD_SQL_DATABASE_URL = originalCloudSql;
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
  });

  it("hasDatabaseConfig returns false when unset or blank", () => {
    expect(hasDatabaseConfig({})).toBe(false);
    expect(hasDatabaseConfig({ CLOUD_SQL_DATABASE_URL: "", DATABASE_URL: "   " })).toBe(false);
    expect(hasDatabaseConfig()).toBe(false);
  });

  it("hasDatabaseConfig returns true when either connection env var is set", () => {
    expect(hasDatabaseConfig({ CLOUD_SQL_DATABASE_URL: "postgres://user:pass@host/db" })).toBe(true);
    expect(hasDatabaseConfig({ DATABASE_URL: "postgres://user:pass@host/db" })).toBe(true);
  });

  it("getPool and pool proxy throw clean database_not_configured error when unset", async () => {
    expect(() => getPool()).toThrowError("database_not_configured");
    expect(() => pool.query("select 1")).toThrowError("database_not_configured");
    expect((pool as unknown as { then?: unknown }).then).toBeUndefined();
    await expect(
      withRequestContext({ uid: null, role: "anon" }, async () => 1),
    ).rejects.toThrowError("database_not_configured");
  });
});

describe("coach pagination parameter parsing", () => {
  it("falls back to page 1 for missing, blank, zero, negative, NaN, or non-finite values", () => {
    expect(parsePageParam(undefined, 5)).toBe(1);
    expect(parsePageParam("", 5)).toBe(1);
    expect(parsePageParam("   ", 5)).toBe(1);
    expect(parsePageParam("0", 5)).toBe(1);
    expect(parsePageParam("-3", 5)).toBe(1);
    expect(parsePageParam("NaN", 5)).toBe(1);
    expect(parsePageParam("abc", 5)).toBe(1);
    expect(parsePageParam("Infinity", 5)).toBe(1);
    expect(parsePageParam(Number.NaN, 5)).toBe(1);
    expect(parsePageParam(Number.POSITIVE_INFINITY, 5)).toBe(1);
  });

  it("floors valid values and clamps huge page numbers to totalPages", () => {
    expect(parsePageParam("2.9", 5)).toBe(2);
    expect(parsePageParam("3", 5)).toBe(3);
    expect(parsePageParam("999999", 5)).toBe(5);
    expect(parsePageParam("1e30", 5)).toBe(5);
    expect(parsePageParam(42, 4)).toBe(4);
    expect(parsePageParam("3", 0)).toBe(1);
    expect(parsePageParam("3", -2)).toBe(1);
  });

  it("clamps limit and offset to safe bounds", () => {
    expect(clampLimit(undefined)).toBe(DEFAULT_PAGE_LIMIT);
    expect(clampLimit(MAX_PAGE_LIMIT + 100)).toBe(MAX_PAGE_LIMIT);
    expect(clampLimit(0)).toBe(1);
    expect(clampOffset(-10)).toBe(0);
    expect(clampOffset(Number.NaN)).toBe(0);
    expect(clampOffset(25.8)).toBe(25);
  });
});
