// Static review index. No production access, data sampling or automatic pass labels.
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {Client} from "pg";
import ts from "typescript";
import {isolatedDatabase} from "./guard.mjs";

const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const sha=git("rev-parse","HEAD");
const signals={
  limit:/\blimit\b/i, offset:/\boffset\b/i, cursor:/\b(?:before|after|cursor|keyset)\b/i,
  aggregate:/\b(?:jsonb?_agg|array_agg|count|string_agg|sum)\s*\(/i,
  sort:/\border\s+by\b|\.sort\(/i, set:/\b(?:any|in)\s*\(|\.in\(/i,
  loop:/\bloop\b|\.map\(|\bfor\s*\(/i, slice:/\.slice\(/,
  fanout:/Promise\.all(?:Settled)?\(/, retry:/\b(?:retry|attempts|lease_until|setInterval|setTimeout)\b/i,
  lock:/for (?:no key )?update|advisory|skip locked/i, cache:/\bcache\(|unstable_cache|revalidatePath/i,
  blob:/base64|bytea|Buffer\.from|arrayBuffer\(/i,
  write:/\b(?:insert\s+into|update\s+[\w.]+\s+set|merge into)\b/i,
  removal:/\b(?:delete\s+from|truncate|drop\s+table|deleteObject|deleteFile)\b/i,
};
const flags=text=>Object.keys(signals).filter(k=>signals[k].test(text)).join(",")||"-";
const files=git("ls-files","src").split("\n").filter(f=>/\.(?:[cm]?[jt]sx?)$/.test(f));
const source=[];
for(const file of files) {
  const code=readFileSync(file,"utf8");
  const tree=ts.createSourceFile(file,code,ts.ScriptTarget.Latest,true);
  const moduleAction=/^\s*["']use server["']/.test(code);
  const actions=[],calls=[];
  function visit(node) {
    const name=node.name?.getText(tree);
    if(ts.isFunctionDeclaration(node) && (moduleAction || /^\{\s*["']use server["']/.test(node.body?.getText(tree)||""))) {
      actions.push(name||"default");
    }
    if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)){
      const method=node.expression.name.getText(tree);
      if(["query","from","rpc","limit","offset","slice","all","allSettled","in"].includes(method)){
        const line=tree.getLineAndCharacterOfPosition(node.expression.name.getStart(tree)).line+1;
        calls.push(method+"@"+line);
      }
    }
    ts.forEachChild(node,visit);
  }
  visit(tree);
  const kind=/\/(?:page|route|layout)\./.test(file)?"entry":moduleAction?"actions":"module";
  source.push([kind,file,actions.join(",")||"-",calls.join(",")||"-",flags(code)].join("\t"));
}
const db=new Client({connectionString:isolatedDatabase()});
await db.connect();
try {
  await db.query("begin read only");
  const {rows}=await db.query(`
    select n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as name,
           p.prosecdef as privileged,p.prosrc as body
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','or_private','auth','storage') and p.prokind in ('f','p')
      and not exists (select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')
    order by 1`);
  await db.query("commit");
  console.log("# "+sha+" | static matching only | "+source.length+" files | "+rows.length+" non-extension routines");
  console.log("kind\tsource\tserver functions\tcall sites\ttext matches");
  for(const row of source) console.log(row);
  for(const row of rows) console.log([row.privileged?"definer":"invoker",row.name,"-","-",flags(row.body)].join("\t"));
} finally {await db.end();}
