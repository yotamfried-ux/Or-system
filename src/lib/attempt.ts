import { unstable_rethrow } from "next/navigation";

/**
 * Runs a server action from the browser. When the connection drops, the action rejects and React replaces the whole
 * screen with the error page, together with everything typed on it. This turns that into an ordinary refusal instead.
 */
export async function attempt<T>(run: () => Promise<T>): Promise<T | { ok: false; code: string; message: string }> {
  try { return await run(); }
  catch (error) { unstable_rethrow(error); return { ok: false, code: "no_answer", message: noAnswer }; }
}

export const noAnswer = "לא התקבל אישור מהשרת. מה שהוקלד נשאר כאן. בודקים את החיבור ומנסים שוב.";

/** The same for a form's action state: what the form shows stays, with `failed` on top of it. */
export function attemptState<S>(action: (state: Awaited<S>, form: FormData) => S | Promise<S>, failed: (state: Awaited<S>) => S) {
  return async (state: Awaited<S>, form: FormData): Promise<S> => {
    try { return await action(state, form); }
    catch (error) { unstable_rethrow(error); return failed(state); }
  };
}
