import { Icon } from "@/components/ui/icons";
import { formatShortDate } from "@/lib/dates";
import { CertificateList, type CertificateState } from "@/components/health/certificate";
import { Fold } from "@/components/ui/fold";
import type { Declaration } from "@/server/declaration";

export function DeclarationPanel({ declaration: d, certificates }: { declaration: Declaration | null; certificates: CertificateState }) {
  return (
    <Fold id="health" title={<h2 className="fold__t">הצהרת בריאות</h2>} open={!!d?.shared && (d.positive || d.expired)}
      value={!d ? "עוד לא נחתמה" : <>{!d.shared ? "התשובות סגורות" : d.expired ? "פגה" : d.positive ? "יש תשובת ״כן״" : "כל התשובות ״לא״"}{certificates.files.length > 0 ? " · צורף אישור" : certificates.needed ? " · חסר אישור" : ""}{d.shared && <> · נחתמה ב-<bdi className="num">{formatShortDate(d.signed_at)}</bdi></>}</>}>
      {!d ? <p className="muted">עוד לא נחתמה הצהרת בריאות.</p>
        : !d.shared ? <p className="muted">ההצהרה נחתמה לפני שהטופס ציין שהיא מוצגת לך, ולכן התשובות סגורות. אפשר לבקש לשתף אותה בלחיצה באזור החשבון.</p>
        : <>
          {d.expired && <p className="banner banner--info"><Icon name="info" size={18} />ההצהרה פגה. לפני האימון הבא תידרש חתימה על הצהרה חדשה.</p>}
          {d.positive ? <p className="banner banner--urgent"><Icon name="alert" size={18} /><span>סומנה תשובה ״כן״ בלפחות שאלה אחת.</span></p>
            : <p className="banner banner--ok"><Icon name="check" size={18} />כל התשובות הן ״לא״.</p>}
          {d.details && <div><h3>הפירוט שנכתב</h3><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><bdi>{d.details}</bdi></p></div>}
          <details open={d.positive}><summary>כל השאלות והתשובות</summary>
            <ul className="cp-list">{d.answers.map((a, i) => <li key={i}><span>{a.text}</span><b className={a.yes ? "cp-yes" : undefined}>{a.yes ? "כן" : "לא"}</b></li>)}</ul>
          </details>
          <p className="meta">חתימה: <bdi>{d.signed_name}</bdi> · בתוקף עד <bdi className="num">{formatShortDate(d.expires_on)}</bdi></p>
        </>}
      {(certificates.needed || certificates.files.length > 0) && <div className="stack-sm"><h3>אישור רפואי</h3>
        {certificates.files.length > 0 ? <CertificateList files={certificates.files} /> : <p className="muted">עוד לא צורף אישור רפואי.</p>}</div>}
    </Fold>
  );
}
