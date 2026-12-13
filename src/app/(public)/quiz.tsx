"use client";
import { useId, useState } from "react";
import { quiz, recommend } from "@/content/landing-2026-12-12";
import { WA_MESSAGES } from "@/content/business";
import { WaIcon, WaLink } from "./wa";

/**
 * Or's suitability questionnaire (Dec 12 question 4). Answers stay in the browser; nothing is stored or sent by the
 * site. The recommendation decides the WhatsApp message; the short, non-sensitive answer summary is appended so the
 * visitor can review and edit it in WhatsApp before sending.
 */
export function Quiz() {
  const uid = useId();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const done = quiz.questions.filter((q) => answers[q.id]).length;
  const rec = recommend(answers);
  const label = (qid: string) => quiz.questions.find((q) => q.id === qid)?.a.find((a) => a.id === answers[qid])?.label.split(" — ")[0];
  const summary = quiz.questions.filter((q) => answers[q.id]).map((q) => `${q.q} ${label(q.id)}`).join("\n");
  const text = `${WA_MESSAGES[rec?.topic ?? "general"]}${summary ? `\n\n${summary}` : ""}`;
  return (
    <form className="lp-quiz__card" onSubmit={(e) => e.preventDefault()} aria-describedby={`${uid}-n`}>
      {quiz.questions.map((q, i) => (
        <fieldset key={q.id} className="lp-quiz__q">
          <legend><span className="num">{i + 1}.</span> {q.q}</legend>
          <div className="lp-chips">
            {q.a.map((a) => (
              <label key={a.id} className="lp-chip">
                <input type="radio" name={`${uid}-${q.id}`} value={a.id} checked={answers[q.id] === a.id} onChange={() => setAnswers((s) => ({ ...s, [q.id]: a.id }))} />
                <span>{a.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="lp-quiz__result" aria-live="polite">
        {rec ? <><p className="lp-quiz__rec">הכיוון שמתאים לכם: <strong>{rec.title}</strong></p><p>{rec.text}</p></>
          : <p className="lp-quiz__rec">ענו על השאלות, או פשוט שלחו הודעה.</p>}
      </div>
      <WaLink text={text} className="btn btn--primary lp-quiz__send"><WaIcon />{quiz.send}</WaLink>
      <p className="meta" id={`${uid}-n`}><span className="num">{done}/{quiz.questions.length}</span> שאלות · {quiz.note}</p>
    </form>
  );
}
