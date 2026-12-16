import { describe, expect, it, vi } from "vitest";
import { hasLettersAndNumbers, isValidPassword } from "../src/lib/auth/password-policy";

vi.mock("server-only", () => ({}));

const { hashPassword, verifyPassword } = await import(
  "../src/lib/auth/password"
);

describe("password helper", () => {
  it("verifies a hash against the same password", async () => {
    const password = "correct-horse-battery-staple";
    const hash = await hashPassword(password);

    expect(hash).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(await verifyPassword(password, hash)).toBe(true);
  });

  it("fails verification for a wrong password", async () => {
    const hash = await hashPassword("right-password");

    expect(await verifyPassword("wrong-password", hash)).toBe(false);
  });

  it("fails verification for malformed stored values without throwing", async () => {
    const malformedValues = [
      "",
      "garbage",
      "not-hex:still-not-hex",
      "abcd:ef01",
      "aa:bb:cc",
      `${"a".repeat(32)}:${"z".repeat(128)}`,
    ];

    for (const stored of malformedValues) {
      await expect(verifyPassword("any-password", stored)).resolves.toBe(false);
    }
  });
});

describe("password policy", () => {
  it("requires at least 8 characters with letters and numbers", () => {
    expect(isValidPassword("Or123456")).toBe(true);
    expect(isValidPassword("אבגד1234")).toBe(true);
    expect(isValidPassword("Or12345")).toBe(false);
    expect(isValidPassword("onlyletters")).toBe(false);
    expect(isValidPassword("12345678")).toBe(false);
    expect(hasLettersAndNumbers("a1")).toBe(true);
  });
});
