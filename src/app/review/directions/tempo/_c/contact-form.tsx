"use client";
import { useState } from "react";
import { Icon } from "./icons";

export function ContactForm({ plans }: { plans: string[] }) {
  const [sent, setSent] = useState(false);
  if (sent) return <p className="t-finish__ok" role="status"><Icon name="check" /> תודה. זו הדגמה חזותית, ולכן שום דבר לא נשלח.</p>;
  return (
    <form className="t-contact" onSubmit={(e) => { e.preventDefault(); setSent(true); }}>
      <div className="t-field">
        <label htmlFor="cn">שם</label>
        <input id="cn" name="name" autoComplete="name" required />
      </div>
      <div className="t-field">
        <label htmlFor="cp">טלפון או אימייל</label>
        <input id="cp" name="contact" autoComplete="tel" required />
      </div>
      <div className="t-field">
        <label htmlFor="cl">מסלול שמעניין אותך <em>אופציונלי</em></label>
        <select id="cl" name="plan" defaultValue="">
          <option value="">עוד לא יודעת</option>
          {plans.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>
      <p className="t-privacy"><Icon name="heart" size={16} /> אין צורך לפתוח חשבון או למסור מידע רפואי</p>
      <button type="submit" className="t-btn t-btn--lime t-btn--xl">לשיחת היכרות <Icon name="arrow" size={20} /></button>
    </form>
  );
}
