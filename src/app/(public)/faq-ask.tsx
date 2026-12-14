"use client";
import { useState } from "react";
import { waLink } from "@/content/business";
import { WaIcon } from "./wa";

const SUGGESTIONS = ["כמה זה עולה?", "מתי המחזור הבא?", "מתאים למתחילות?"];

export function FaqAsk() {
  const [question, setQuestion] = useState("מתאים למתחילות?");

  const href = waLink({
    text: question.trim()
      ? `היי אור, שאלה מהירה מהאתר: ${question.trim()}`
      : "היי אור, אשמח לשאול שאלה לגבי הליווי",
  });

  return (
    <div className="lp-faq-ask">
      <label htmlFor="faq-quick-q" className="lp-faq-ask__label">שאלה מהירה</label>
      <textarea
        id="faq-quick-q"
        className="lp-faq-ask__input"
        rows={3}
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder="מתאים למתחילות?"
      />
      <div className="lp-faq-ask__pills" role="group" aria-label="שאלות מוצעות">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className="lp-faq-ask__pill"
            aria-pressed={question.trim() === s}
            onClick={() => setQuestion(s)}
          >
            {s}
          </button>
        ))}
      </div>
      <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn--quiet lp-cta" data-wa="faq-custom">
        <WaIcon />
        <span>לשלוח בוואטסאפ</span>
        <span className="sr-only"> (וואטסאפ, נפתח בחלון חדש)</span>
      </a>
    </div>
  );
}
