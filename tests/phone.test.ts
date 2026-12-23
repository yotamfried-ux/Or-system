import { expect, test } from "vitest";
import { waNumber } from "@/lib/phone";

test("lead phone numbers become chat links only when the country is clear", () => {
  expect(waNumber("050-1234567")).toBe("972501234567");
  expect(waNumber("+972 50 123 4567")).toBe("972501234567");
  expect(waNumber("972501234567")).toBe("972501234567");
  expect(waNumber("0044 7700 900123")).toBe("447700900123");
  expect(waNumber("1234567")).toBeNull();
  expect(waNumber("0-0-0")).toBeNull();
});
