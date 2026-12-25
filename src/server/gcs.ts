import "server-only";
import { randomUUID } from "node:crypto";
import { withRequestContext } from "@/lib/cloudsql-client";

const prefix="http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/";
async function metadata(path:string) {
  const response=await fetch(prefix+path,{headers:{"Metadata-Flavor":"Google"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(3000)});
  if(!response.ok) throw Error("identity unavailable");
  return response;
}
async function authorization() {
  const {access_token}=await (await metadata("token")).json();
  return {Authorization:"Bearer "+access_token};
}
/** The coach's own videos have a place to be kept. Without one, only a link can be given. */
export const keepsVideos=()=>!!process.env.GCS_PROFESSIONAL_BUCKET;
function location(logical:string,name:string) {
  const buckets:Record<string,string|undefined>={
    "or-progress-photos":process.env.GCS_PROGRESS_BUCKET,
    "or-technique-videos":process.env.GCS_TECHNIQUE_BUCKET,
    "landing-media":process.env.GCS_SITE_BUCKET,
    "or-medical-documents":process.env.GCS_MEDICAL_BUCKET,
    "professional":process.env.GCS_PROFESSIONAL_BUCKET,
  };
  const bucket=buckets[logical];
  if(!bucket || !/^[a-z0-9-]{3,63}$/.test(bucket) || !/^(landing\/)?[a-f0-9-]{36}(\.(jpeg|jpg|png|webp|mp4|webm))?$/.test(name)) throw Error("unavailable");
  return {bucket,path:"/"+bucket+"/"+name,endpoint:"https://storage.googleapis.com/storage/v1/b/"+bucket+"/o/"+encodeURIComponent(name)};
}

// Cloud Run workload identity and IAM Credentials signBlob. No key file.
export async function privateUrl(logical:string,name:string) {
  const {path}=location(logical,name);
  const email=await (await metadata("email")).text();
  const expires=Math.floor(Date.now()/1000)+60;
  const payload=Buffer.from("GET\n\n\n"+expires+"\n"+path).toString("base64");
  const response=await fetch("https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/"+encodeURIComponent(email)+":signBlob",{
    method:"POST",headers:{...await authorization(),"Content-Type":"application/json"},body:JSON.stringify({payload}),cache:"no-store",
  });
  if(!response.ok) throw Error("signing failed");
  const {signedBlob}=await response.json();
  return "https://storage.googleapis.com"+path+"?"+new URLSearchParams({GoogleAccessId:email,Expires:String(expires),Signature:signedBlob});
}

export async function sitePhoto(name:string) {
  const {endpoint}=location("landing-media",name);
  const response=await fetch(endpoint+"?alt=media",{headers:await authorization(),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  if(!response.ok || !/^image\/(jpeg|webp|png)$/.test(response.headers.get("content-type")??"")) throw Error("unavailable");
  return response.blob();
}

const privateCachePolicy = "private, no-store";

// Cloud Storage uses the Castagnoli CRC32C, encoded as big-endian base64.
// Stream the file to avoid an additional full-size buffer for large videos.
const crcTable=Uint32Array.from({length:256},(_,n)=>{
  let value=n;
  for(let i=0;i<8;i++) value=(value>>>1)^((value&1)?0x82f63b78:0);
  return value;
});
async function checksum(file:File) {
  let crc=0xffffffff;
  const reader=file.stream().getReader();
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done) break;
      for(const byte of value) crc=crcTable[(crc^byte)&255]^(crc>>>8);
    }
  } finally { reader.releaseLock(); }
  const bytes=Buffer.alloc(4);
  bytes.writeUInt32BE((~crc)>>>0);
  return bytes.toString("base64");
}

// A signed GET is served by Storage directly. Set the object's response policy
// atomically with its bytes, without a second write or an overwrite window.
function privateUpload(name: string, file: File, crc32c: string) {
  const boundary = "or-" + randomUUID();
  const metadata = JSON.stringify({ name, cacheControl: privateCachePolicy, contentType: file.type, crc32c });
  return new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
    `--${boundary}\r\nContent-Type: ${file.type}\r\n\r\n`,
    file,
    `\r\n--${boundary}--\r\n`,
  ], { type: "multipart/related; boundary=" + boundary });
}

export async function putObject(logical:string,name:string,file:File) {
  const {bucket}=location(logical,name);
  const isPrivate = logical.startsWith("or-");
  const crc32c = isPrivate ? await checksum(file) : "";
  const body = isPrivate ? privateUpload(name, file, crc32c) : file;
  const params = new URLSearchParams({ uploadType: isPrivate ? "multipart" : "media", ifGenerationMatch: "0", name });
  const url = "https://storage.googleapis.com/upload/storage/v1/b/"+bucket+"/o?"+params;
  const response=await fetch(url,{method:"POST",headers:{...await authorization(),"Content-Type":body.type},body,cache:"no-store"});
  if(!response.ok) throw Error("upload_failed");
  const object=await response.json();
  if(object.name!==name || object.bucket!==bucket || Number(object.size)!==file.size) throw Error("invalid_receipt");
  if (!isPrivate) return;
  if (object.cacheControl !== privateCachePolicy || object.crc32c !== crc32c ||
      object.contentType !== file.type || typeof object.generation !== "string" ||
      !/^[1-9]\d*$/.test(object.generation)) throw Error("invalid_receipt");
  await withRequestContext({uid:null,role:"service_role"},db=>db.query(
    "select or_private.media_receipt($1,$2,$3)",[logical,name,{size:file.size,mimetype:file.type,generation:object.generation,crc32c:object.crc32c}]));
}

export async function removeObject(logical:string,name:string) {
  const {endpoint}=location(logical,name);
  const response=await fetch(endpoint,{headers:await authorization(),method:"DELETE"});
  if(!response.ok && response.status!==404) throw Error("delete failed");
  await withRequestContext({uid:null,role:"service_role"},db=>db.query("select or_private.media_receipt($1,$2,null)",[logical,name]));
}
