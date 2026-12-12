import {readFileSync} from "node:fs";
import {Client} from "pg";
import {isolatedDatabase} from "./guard.mjs";
const client=new Client({connectionString:isolatedDatabase()});
await client.connect();
try {
  const schema=readFileSync("src/types/database.ts","utf8");
  const result=await client.query("select table_name,column_name from information_schema.columns where table_schema='public'");
  const tables=new Map();
  for(const {table_name:t,column_name:c} of result.rows) {
    if(!tables.has(t)) tables.set(t,new Set());
    tables.get(t).add(c);
  }
  let count=0;
  for(const [,name,row] of schema.matchAll(/"(\w+)":\s*\{\s*Row:\s*\{([^}]*)\}/g)) {
    for(const [,col] of row.matchAll(/"(\w+)":/g)) {
      if(!tables.get(name)?.has(col)) throw Error(name+"."+col+" missing from PostgreSQL");
      count++;
    }
  }
  const names=new Set((await client.query("select proname from pg_proc where pronamespace='public'::regnamespace")).rows.map(x=>x.proname));
  for(const [,name] of schema.matchAll(/"(\w+)":\s*\{\s*Args:/g)) if(!names.has(name)) throw Error(name+" missing");
  if(count<100||names.size<120) throw Error("incomplete schema");
  console.log("Checked typed projection names against catalog",count,"columns",names.size,"public procedures");
} finally {await client.end();}
