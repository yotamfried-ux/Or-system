import terms from "@/content/terms-v2.json";
import welcome from "@/content/welcome.json";
import { freezeLimit,responseSlaHours } from "@/lib/policy";

export function PolicyPreview() {
  return <details className="panel fold"><summary>{terms.title.replace(/\s*\(V2\)/, "")} · לעיון</summary>
    <p>גרסת {terms.version} לבדיקה בלבד. אין שינוי בהסכם שכבר נחתם.</p>
    <p>{welcome.hours} זמן המענה עד {responseSlaHours} שעות בימי עבודה.</p>
    <p>הקפאה באישור המאמנת בלבד · עד {freezeLimit(3)} ימים בשלושה חודשים ועד {freezeLimit(6)} ימים בשישה חודשים.</p>
    <ol>{terms.sections.map(section=><li key={section} style={{whiteSpace:"pre-line",marginBlock:12}}>{section}</li>)}</ol>
  </details>;
}
