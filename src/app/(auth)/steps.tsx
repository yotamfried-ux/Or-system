import { Icon } from "@/components/ui/icons";

const labels = ["פרטים", "אישור אימייל", "היכרות"] as const;

/** Three-step progress for self-registration; the current step is announced, completed ones carry a check. */
export function Steps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol className="auth-steps" aria-label={`שלב ${current} מתוך 3`}>
      {labels.map((l, i) => {
        const n = i + 1, state = n < current ? "done" : n === current ? "now" : "next";
        return (
          <li key={l} data-state={state} aria-current={state === "now" ? "step" : undefined}>
            <span className="auth-steps__n" aria-hidden="true">{state === "done" ? <Icon name="check" size={14} /> : n}</span>{l}
          </li>
        );
      })}
    </ol>
  );
}
