import {randomUUID} from "node:crypto";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import sharp from "sharp";
import {validClearanceImage} from "@/server/clearance-image";
import {POST} from "@/app/api/v1/health/clearance/route";

vi.mock("server-only",()=>({}));
const mocks=vi.hoisted(()=>({
  query:vi.fn(),putObject:vi.fn(),removeObject:vi.fn(),getSession:vi.fn(),sameOrigin:vi.fn()
}));
vi.mock("@/lib/session",()=>({getSession:mocks.getSession}));
vi.mock("@/server/auth",()=>({sameOrigin:mocks.sameOrigin}));
vi.mock("@/server/gcs",()=>({putObject:mocks.putObject,removeObject:mocks.removeObject}));
vi.mock("@/server/trainee",()=>({asUser:(run:(db:{query:typeof mocks.query})=>unknown)=>run({query:mocks.query})}));

async function image() {
  return new Uint8Array(await sharp({create:{width:8,height:8,channels:3,background:"#eeeeee"}}).png().toBuffer());
}
async function request(share=false) {
  const form=new FormData;
  form.set("issued","2026-12-10");
  form.set("policy","1");
  form.set("declaration",randomUUID());
  form.set("notice",randomUUID());
  if(share) form.set("share","on");
  form.set("file",new File([await image()],"synthetic.png",{type:"image/png"}));
  const req=new Request("http://127.0.0.1/api/v1/health/clearance",{method:"POST",body:form});
  req.headers.set("content-length",String((await req.clone().arrayBuffer()).byteLength));
  return req;
}
beforeEach(()=>{
  vi.stubEnv("GCS_MEDICAL_BUCKET","isolated-medical");
  mocks.getSession.mockResolvedValue({role:"trainee",relationshipId:randomUUID()});
  mocks.sameOrigin.mockReturnValue(true);
  mocks.query.mockResolvedValue({rows:[]});
  mocks.putObject.mockResolvedValue(undefined);
  mocks.removeObject.mockResolvedValue(undefined);
});
afterEach(()=>{vi.resetAllMocks();vi.unstubAllEnvs();});

it("accepts decodable supported images and rejects header-only and mismatched inputs",async()=>{
  const bytes=await image();
  expect(await validClearanceImage(new File([bytes],"test.png",{type:"image/png"}))).toBe(true);
  expect(await validClearanceImage(new File([bytes.slice(0,18)],"test.png",{type:"image/png"}))).toBe(false);
  expect(await validClearanceImage(new File([bytes],"test.jpeg",{type:"image/jpeg"}))).toBe(false);
});

it("rejects sharing, foreign origin, coach and a bucket shared with public content",async()=>{
  expect((await POST(await request(true))).status).toBe(400);
  mocks.sameOrigin.mockReturnValueOnce(false);
  expect((await POST(await request())).status).toBe(403);
  mocks.getSession.mockResolvedValueOnce({role:"coach"});
  expect((await POST(await request())).status).toBe(403);
  vi.stubEnv("GCS_SITE_BUCKET","isolated-medical");
  expect((await POST(await request())).status).toBe(503);
  expect(mocks.query).not.toHaveBeenCalled();
  expect(mocks.putObject).not.toHaveBeenCalled();
});

it("does not send a file if the reviewed notice or declaration changed",async()=>{
  mocks.query.mockRejectedValueOnce({code:"PT409"});
  expect((await POST(await request())).status).toBe(409);
  expect(mocks.putObject).not.toHaveBeenCalled();
});

it("uses the same context and opaque object id for both stages",async()=>{
  const res=await POST(await request());
  expect(res.status).toBe(201);
  expect(res.headers.get("cache-control")).toContain("no-store");
  const first=mocks.query.mock.calls[0][1];
  expect(mocks.query.mock.calls[1][1]).toEqual([...first.slice(0,-1),true]);
  expect(mocks.putObject).toHaveBeenCalledWith("or-medical-documents",first[5],expect.any(File));
  expect(mocks.removeObject).not.toHaveBeenCalled();
});

it("an ambiguous final commit cannot cause deletion of a ready document",async()=>{
  mocks.query.mockResolvedValueOnce({rows:[]}).mockRejectedValueOnce(new Error("lost")).mockRejectedValueOnce({code:"PT409"});
  expect((await POST(await request())).status).toBe(503);
  expect(mocks.removeObject).not.toHaveBeenCalled();
});

it("compensates for a failed upload after confirming the reservation was closed",async()=>{
  mocks.putObject.mockRejectedValueOnce(new Error("offline"));
  mocks.query.mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[{state:"failed"}]});
  expect((await POST(await request())).status).toBe(503);
  expect(mocks.removeObject).toHaveBeenCalledWith("or-medical-documents",mocks.query.mock.calls[0][1][5]);
});
