// Explicit --import in both Next and node --test. No application imports.
// Disposable loopback only. This covers the HTTP contract, not Google IAM.
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {readFileSync,writeFileSync,unlinkSync,statSync,existsSync} from "node:fs";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";
if(process.env.OR_REVIEW_DB_URL) isolatedDatabase();
assert.equal(new URL(isolatedDatabase(process.env.CLOUD_SQL_DATABASE_URL)).username,"or_runtime");
assert.equal(process.env.GCS_PROGRESS_BUCKET,"synthetic-progress");
const dir=process.env.TEST_STORE;
assert.match(dir,/^\/tmp\/or-store-[a-zA-Z0-9]+$/);
assert.equal(statSync(dir).mode & 0o777,0o700);
const signer="synthetic@example.invalid";
const sign=value=>createHmac("sha256",readFileSync(dir+"/key")).update(value).digest("base64");
const localFetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
  const url=new URL(typeof input==="string"?input:input.url??input.href);
  if(url.hostname==="127.0.0.1"||url.hostname==="localhost") return localFetch(input,init);
  const req=new Request(input,init);
  if(url.hostname==="metadata.google.internal"){
    assert.equal(req.headers.get("metadata-flavor"),"Google");
    return url.pathname.endsWith("/email")?new Response(signer):Response.json({access_token:"synthetic"});
  }
  if(url.hostname==="iamcredentials.googleapis.com"){
    assert.equal(req.headers.get("authorization"),"Bearer synthetic");
    return Response.json({signedBlob:sign(Buffer.from((await req.json()).payload,"base64"))});
  }
  assert.equal(url.hostname,"storage.googleapis.com");
  const q=url.searchParams;
  const name=q.get("name")||url.pathname.split("/").at(-1);
  if(url.pathname.includes("/b/synthetic-site/")) {
    assert.equal(req.headers.get("authorization"),"Bearer synthetic");
    const key=decodeURIComponent(name);
    assert.match(key,/^landing\/[a-f0-9-]{36}\.(jpeg|png|webp)$/);
    const file=dir+"/site-"+key.slice(8);
    if(req.method==="GET"){
      assert.equal(q.get("alt"),"media");
      if(!existsSync(file)) return new Response(null,{status:404});
      return new Response(readFileSync(file),{headers:{"content-type":"image/"+key.split(".").at(-1)}});
    }
    assert.equal(req.method,"POST");
    assert.equal(q.get("uploadType"),"media");
    assert.equal(q.get("ifGenerationMatch"),"0");
    const bytes=Buffer.from(await req.arrayBuffer());
    writeFileSync(file,bytes,{flag:"wx",mode:0o600});
    return Response.json({name:key,size:bytes.length,bucket:"synthetic-site"});
  }
  // Demonstration videos: stored in one request, read through a signed address.
  if(url.pathname.includes("/synthetic-professional/")) {
    assert.match(name,/^[a-f0-9-]{36}\.(mp4|webm)$/);
    const file=dir+"/"+name;
    if(req.method==="GET") return existsSync(file)?new Response(readFileSync(file)):new Response(null,{status:404});
    assert.equal(req.method,"POST");
    assert.equal(q.get("ifGenerationMatch"),"0");
    const bytes=Buffer.from(await req.arrayBuffer());
    writeFileSync(file,bytes,{flag:"wx",mode:0o600});
    return Response.json({name,size:bytes.length,bucket:"synthetic-professional"});
  }
  assert.match(name,/^[a-f0-9-]{36}$/);
  const bucket=url.pathname.includes("/synthetic-medical/")?"synthetic-medical":url.pathname.includes("/synthetic-technique/")?"synthetic-technique":"synthetic-progress";
  const file=dir+"/"+name;
  if(req.method==="GET"){
    const expires=q.get("Expires");
    if(Number(expires)<=Date.now()/1000||q.get("GoogleAccessId")!==signer||
      q.get("Signature")!==sign("GET\n\n\n"+expires+"\n"+url.pathname)) return new Response(null,{status:403});
    if(!existsSync(file)) return new Response(null,{status:404});
    const object=JSON.parse(readFileSync(file));
    return new Response(Buffer.from(object.body,"base64"),{headers:{"Cache-Control":object.cacheControl}});
  }
  assert.equal(req.headers.get("authorization"),"Bearer synthetic");
  if(req.method==="DELETE"){
    assert.equal(url.pathname,"/storage/v1/b/"+bucket+"/o/"+name);
    if(!existsSync(file)) return new Response(null,{status:404});
    unlinkSync(file);
    return new Response(null,{status:204});
  }
  assert.equal(req.method,"POST");
  assert.equal(url.pathname,"/upload/storage/v1/b/"+bucket+"/o");
  assert.equal(q.get("uploadType"),"multipart");
  assert.equal(q.get("ifGenerationMatch"),"0");
  if(existsSync(file)) return new Response(null,{status:412});
  const boundary=req.headers.get("content-type").split("boundary=")[1];
  const parts=Buffer.from(await req.arrayBuffer()).toString("latin1").split("--"+boundary);
  assert.equal(parts.length,4);
  const part=i=>parts[i].slice(parts[i].indexOf("\r\n\r\n")+4,-2);
  const meta=JSON.parse(part(1));
  assert.equal(meta.name,name);
  const bytes=Buffer.from(part(2),"latin1");
  const mode=existsSync(dir+"/fault")?readFileSync(dir+"/fault","utf8"):"";
  if(mode==="offline") return new Response(null,{status:503});
  const stored=mode==="partial"?bytes.subarray(0,3):bytes;
  if(mode==="corrupt") stored[0]^=1;
  // Independent bit-at-a-time reference over the actual stored bytes.
  let crc=0xffffffff;
  for(const byte of stored) {
    crc^=byte;
    for(let bit=0;bit<8;bit++) crc=crc&1?(crc>>>1)^0x82f63b78:crc>>>1;
  }
  const sum=Buffer.alloc(4);
  sum.writeUInt32BE((~crc)>>>0);
  const crc32c=sum.toString("base64");
  if(!mode) assert.equal(meta.crc32c,crc32c);
  assert.ok(parts[2].startsWith("\r\nContent-Type: "+meta.contentType+"\r\n"));
  writeFileSync(file,JSON.stringify({...meta,crc32c,body:stored.toString("base64")}),{flag:"wx",mode:0o600});
  if(mode==="lost") throw Error("simulated ambiguous object write");
  return Response.json({...meta,size:stored.length,bucket,generation:"1",crc32c});
};
