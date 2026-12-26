import { redirect } from "next/navigation";

/** The calendar became part of the program. This address stands in messages that were already sent, so it stays, with the page of the list that it asks for. */
export default async function OldCalendar({ searchParams }: { searchParams: Promise<{ upcoming?: string; history?: string }> }) {
  const params = await searchParams, page = (v: unknown) => typeof v === "string" && /^[1-9]\d{0,6}$/.test(v) && v !== "1" ? v : null;
  const history = page(params.history), upcoming = page(params.upcoming);
  redirect(history ? `/app/program?part=history&history=${history}` : upcoming ? `/app/program?upcoming=${upcoming}` : "/app/program");
}
