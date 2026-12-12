// Verification runs only in a disposable PostgreSQL cluster with a dedicated database.
export function isolatedDatabase(value=process.env.OR_REVIEW_DB_URL) {
  const u=new URL(value);
  if(!["postgres:","postgresql:"].includes(u.protocol)||u.hostname!=="127.0.0.1"||
    !u.port||u.pathname!=="/or_verify"||u.search||u.hash||process.env.OR_EPHEMERAL!=="1") {
    throw Error("Expected a disposable loopback or_verify database");
  }
  return value;
}
