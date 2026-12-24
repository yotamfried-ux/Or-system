import { expect, test } from "vitest";
import { phoneQuery, waNumber } from "@/lib/phone";

test("lead phone numbers become chat links only when the country is clear", () => {
  expect(waNumber("050-1234567")).toBe("972501234567");
  expect(waNumber("+972 50 123 4567")).toBe("972501234567");
  expect(waNumber("972501234567")).toBe("972501234567");
  expect(waNumber("0044 7700 900123")).toBe("447700900123");
  expect(waNumber("1234567")).toBeNull();
  expect(waNumber("0-0-0")).toBeNull();
});

test("a local number finds the same number saved with the country code", () => {
  expect("972501234567".includes(phoneQuery("050-123"))).toBe(true);
  expect("0501234567".includes(phoneQuery("050 1234567"))).toBe(true);
  for (const other of ["דנה", "+97250", "0", "a0501"]) expect(phoneQuery(other)).toBe(other);
});
