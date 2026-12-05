"use client";
import { Icon } from "@/components/ui/icons";

// Shown when a read fails: never an empty list pretending there is no data.
export default function RouteError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="panel stack" role="alert" style={{ maxWidth: 560, marginInline: "auto", width: "100%" }}>
      <h1 className="display" style={{ fontSize: 26 }}><Icon name="cloudOff" /> לא הצלחנו לטעון את המידע</h1>
      <p className="muted">ייתכן שיש בעיית חיבור. שום דבר לא נמחק — המידע שמור בשרת. אפשר לנסות שוב.</p>
      <div className="row"><button className="btn btn--primary" onClick={reset}>לנסות שוב</button><a className="btn btn--quiet" href="/">לדף הבית</a></div>
    </div>
  );
}
