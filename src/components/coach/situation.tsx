import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icons";
import type { Situation } from "@/lib/contact-rules";
import "./situation.css";

const icon: Record<Situation["tone"], IconName> = { urgent: "alert", todo: "info", wait: "clock", ok: "check" };

/** What the trainee's situation is, and the next step where there is one. `by` is the id of the name beside it, in a list. */
export function SituationLine({ s, all = false, by }: { s: Situation; all?: boolean; by?: string }) {
  return (
    <div className={`now now--${s.tone}`}>
      <p className="now__t"><Icon name={icon[s.tone]} size={18} /><span>{s.text}</span></p>
      {all && s.also.length > 0 && <p className="meta now__also">{s.also.join(" · ")}</p>}
      {s.href && <Link className="now__go" href={s.href} aria-describedby={by}>{s.action}<Icon name="arrow" size={16} /></Link>}
    </div>
  );
}
