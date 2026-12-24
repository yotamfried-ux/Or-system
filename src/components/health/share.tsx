"use client";
import { attempt } from "@/lib/attempt";
import { useState, useTransition } from "react";
import { shareDeclaration } from "./actions";

export function ShareDeclaration({ id }: { id: string }) {
  const [pending, start] = useTransition(); const [error, setError] = useState("");
  return (
    <div className="stack-sm">
      <p>ההצהרה הזאת נחתמה כשהתשובות לא הוצגו לאור. כדי שאור תוכל להתאים את האימונים, אפשר לשתף אותה.</p>
      {error && <p className="banner banner--urgent" role="alert">{error}</p>}
      <button type="button" className="btn btn--quiet" style={{ justifySelf: "start" }} disabled={pending} onClick={() => start(async () => {
        setError(""); const r = await attempt(() => shareDeclaration(id)); if (!r.ok) setError(r.message);
      })}>{pending ? "משתף…" : "שיתוף ההצהרה עם אור"}</button>
    </div>
  );
}
