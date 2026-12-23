import Link from "next/link";
import { waNumber } from "@/lib/phone";

/** Answering a lead in one press: a chat for a phone number, a filled-in invitation for an email address. */
export function LeadContact({ name, kind, contact }: { name: string; kind: string; contact: string }) {
  const chat = kind === "phone" ? waNumber(contact) : null;
  return <>
    <bdi className="ltr">{contact}</bdi>
    {chat && <a className="meta" style={{ display: "block" }} href={`https://wa.me/${chat}`} target="_blank" rel="noopener noreferrer">מענה בוואטסאפ<span className="sr-only"> ל{name}</span></a>}
    {/* The address stays in the fragment: it must not reach the server's request log. */}
    {kind === "email" && <Link className="meta" style={{ display: "block" }} href={`/coach/clients?invite=1#email=${encodeURIComponent(contact)}`}>שליחת הזמנה<span className="sr-only"> ל{name}</span></Link>}
  </>;
}
