import { messageParts } from "@/lib/message-links";

/** Plain text with working web links. React escapes everything, so nothing in a message can become markup. */
export function MessageText({ body }: { body: string }) {
  return messageParts(body).map((part, i) => part.href
    ? <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" dir="ltr">{part.text}<span className="sr-only"> (נפתח בחלון חדש)</span></a>
    : part.text);
}
