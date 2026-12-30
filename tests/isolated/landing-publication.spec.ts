import {test,expect} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {rpc,sql} from "../e2e/fixtures";
import {synthetic} from "../../scripts/verify/fixture.mjs";

// The site has no editor in the application. Its content is published through the functions, and visitors see exactly what was published.
test("photo visibility, publishing, rollback that keeps the draft, and withdrawal",async({page,browser,baseURL})=>{
  test.setTimeout(120000);
  expect(process.env.ISOLATED_CATALOG_TEST).toBe("1");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  expect(process.env.GCS_SITE_BUCKET).toBe("synthetic-site");
  type Saved={revision:number};
  type State={draft:{revision:number;content:Record<string,unknown>&{hero:{title:string}}};state:{revision:number;live_version:number|null}};
  const owner=await synthetic("site"+randomUUID()+"@e2e.or.test",randomUUID(),true,true);
  sql(`insert into or_private.owner_grants(profile_id) values('${owner.id}') on conflict do nothing`);
  await page.context().addCookies([{name:"or_session",value:owner.token,url:baseURL!}]);
  const now=()=>rpc<State>(owner.client,"landing_admin_v1",{});
  const visitor=await browser.newPage({baseURL});
  const title="בדיקת גרסה "+randomUUID().slice(0,8), next=title+" המשך";

  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBOgAAAAASUVORK5CYII=","base64");
  await page.goto("/coach/settings");
  const upload=await page.evaluate(async bytes=>{
    const form=new FormData();
    form.set("kind","landing-media"); form.set("id",crypto.randomUUID()); form.set("request_id",crypto.randomUUID());
    form.set("file",new File([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],"test.png",{type:"image/png"}));
    const r=await fetch("/api/v1/media",{method:"POST",body:form});
    return {status:r.status,body:await r.json().catch(()=>null)};
  },png.toString("base64"));
  expect(upload.status,JSON.stringify(upload.body)).toBe(201);
  const object=upload.body.object as string, media="/api/v1/landing/media/"+object.slice(8);

  async function save(text:string) {
    const {draft}=await now(), {content}=draft;
    return rpc<Saved>(owner.client,"save_landing_draft_v1",{p_expected_revision:draft.revision,
      p_content:{...content,hero:{...content.hero,title:text},photos:[{slot:"hero",object,alt:"תמונה לבדיקה"}]}});
  }
  const publish=(revision:number)=>rpc(owner.client,"publish_landing_v1",{p_request_id:randomUUID(),p_expected_revision:revision});

  const draft=await save(title);
  expect((await page.request.get(media+"?preview=draft")).status(),"the owner may read a photo of the draft").toBe(200);
  expect((await visitor.request.get(media+"?preview=draft")).status()).toBe(404);
  expect((await visitor.request.get(media)).status()).toBe(404);
  await visitor.goto("/");
  const published=await visitor.locator("#txt-hero-title").innerText();
  expect(published).toContain("הרגלים שנשארים.");
  await expect(visitor.locator("#txt-hero-title")).not.toHaveText(title);

  await publish(draft.revision);
  await expect(publish(draft.revision-1),"an older draft cannot be published over a newer one").rejects.toThrow();
  await expect.poll(async()=>{await visitor.reload();return visitor.locator("#txt-hero-title").innerText();}).toBe(title);
  const photo=await visitor.request.get(media);
  expect(photo.headers()["cache-control"]).toContain("no-store");
  expect(await photo.body()).toEqual(png);

  await save(next);
  await rpc(owner.client,"restore_landing_version_v1",{p_request_id:randomUUID(),p_version:1,p_expected_state_revision:(await now()).state.revision});
  expect((await now()).draft.content.hero.title,"what was being written stays").toBe(next);
  await expect.poll(async()=>{await visitor.reload();return visitor.locator("#txt-hero-title").innerText();}).toBe(published);
  expect((await visitor.request.get(media)).status()).toBe(404);

  await rpc(owner.client,"unpublish_landing_v1",{p_expected_state_revision:(await now()).state.revision});
  for(const path of ["/","/online"]) {
    await visitor.goto(path);
    await expect(visitor.getByText("הדף עוד לא פורסם")).toBeVisible();
  }
  await rpc(owner.client,"restore_landing_version_v1",{p_request_id:randomUUID(),p_version:1,p_expected_state_revision:(await now()).state.revision});
  await expect.poll(async()=>{await visitor.goto("/");return visitor.locator("#txt-hero-title").innerText();}).toBe(published);
  await visitor.close();
});
