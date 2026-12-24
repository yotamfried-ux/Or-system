import { expect, it } from "vitest";
import { redirect } from "next/navigation";
import { attempt, attemptState } from "@/lib/attempt";

it("turns a dropped connection into a refusal and lets redirects through", async () => {
  expect(await attempt(async () => ({ ok: true as const }))).toEqual({ ok: true });
  expect(await attempt(async () => { throw new TypeError("Failed to fetch"); })).toMatchObject({ ok: false, code: "no_answer" });
  await expect(attempt(async () => redirect("/login"))).rejects.toThrow("NEXT_REDIRECT");
  const action = attemptState<{ seed?: string; error?: string }>(async () => { throw new TypeError("Failed to fetch"); }, (state) => ({ ...state, error: "lost" }));
  expect(await action({ seed: "kept" }, new FormData())).toEqual({ seed: "kept", error: "lost" });
});
