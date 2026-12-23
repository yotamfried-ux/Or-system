"use client";
import { useEffect } from "react";

/** Our messages link to a form as `/reset#email=…`, so the reader does not type the address again. A fragment never
 *  reaches the server or its logs, and it is removed from the address bar at once. Anything already typed stays. */
export function PrefillEmail({ target }: { target: string }) {
  useEffect(() => {
    const email = new URLSearchParams(location.hash.slice(1)).get("email");
    if (!email) return;
    history.replaceState(history.state, "", location.pathname + location.search);
    const input = document.getElementById(target);
    if (input instanceof HTMLInputElement && !input.value && email.length <= 254) input.defaultValue = email;
  }, [target]);
  return null;
}
