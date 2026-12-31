import {test,expect,type Page} from "./test";
import {randomUUID} from "node:crypto";
import {admin,createAccount,rpc,sql} from "./fixtures";
import {unfold} from "./coach-ui";
import {synthetic} from "../../scripts/verify/fixture.mjs";

/** The answer to the next press is lost after the server saved. The result waits until it is lost: a reload in the middle of it
 *  cancels the request that is being answered, and the browser can be left waiting for both. */
async function loseCommittedResponse(page:Page) {
  let lost!:()=>void;
  const over=new Promise<void>(resolve=>{ lost=resolve; });
  await page.route("**/coach/reports*",async route=>{
    if(!route.request().headers()["next-action"]) return route.continue();
    await route.fetch();
    await route.abort("failed");
    await page.unroute("**/coach/reports*");
    lost();
  });
  return ()=>over;
}

test("a confirmed choice survives search and lost payment and refund responses reconcile after reload",async({page,baseURL})=>{
  test.setTimeout(180000);
  const ref=randomUUID();
  const owner=await synthetic(ref+"@e2e.or.test",randomUUID(),true,true);
  await rpc(admin,"grant_owner_v1",{p_profile_id:owner.id});
  const customer=await createAccount("ledger","בדיקת "+ref.slice(0,8));
  const {token}=await rpc<{token:string}>(owner.client,"create_invitation_v1",{p_email:customer.email});
  const rel=await rpc<string>(customer.client,"accept_invitation_v1",{p_token:token});
  await page.context().addCookies([{name:"or_session",value:owner.token,url:baseURL!}]);
  // Earlier days are busier than one page. A payment made today still comes first.
  // Include yesterday explicitly even on the first day of the local month.
  const prior=await createAccount("prior","תשלומים קודמים");
  const invite=await rpc<{token:string}>(owner.client,"create_invitation_v1",{p_email:prior.email});
  const earlier=await rpc<string>(prior.client,"accept_invitation_v1",{p_token:invite.token});
  const yesterday=sql("select (now() at time zone 'Asia/Jerusalem')::date-1");
  sql(`insert into public.payment_records(id,relationship_id,amount_minor,currency,method,received_on,recorded_by,request)
    select gen_random_uuid(),'${earlier}',500,'ILS','cash','${yesterday}','${owner.id}',jsonb_build_object('n',n)
    from generate_series(1,60) n`);
  await page.goto("/coach/reports?view=payments&from="+yesterday);
  await unfold(page,"רישום תשלום שלא מופיע ברשימה");
  const choice=page.locator("#pay-client");
  const search=page.locator("#pay-client-q");
  const submit=page.getByRole("button",{name:/^רישום .*(₪|תשלום)/});
  await expect(choice).toHaveValue("");
  await submit.click(); // without a customer nothing is recorded: the press leads to the choice
  await expect(choice).toBeFocused();
  expect(sql(`select count(*) from payment_records where relationship_id='${rel}'`)).toBe("0");
  await search.fill(customer.name);
  await search.press("Enter");
  await choice.selectOption(rel);
  await search.fill("absent-"+ref);
  await search.press("Enter");
  await expect(page.getByText("אין מתאמנות תואמות.")).toBeVisible();
  await expect(choice).toHaveValue(rel);
  await page.locator("#pay-amount").fill("123.45");
  await page.locator("#pay-ref").fill(ref);
  const paymentLost=await loseCommittedResponse(page);
  await submit.click();
  const ledger=`select count(*),sum(amount_minor) from payment_records where relationship_id='${rel}'`;
  await expect.poll(()=>sql(ledger)).toBe("1|12345");
  await paymentLost();
  await page.reload();
  await page.getByText("בדיקת מצב הרישום").click();
  await expect(page.getByText(/הפעולה הקודמת כבר נרשמה/)).toBeVisible();
  await page.getByText("התחלת פעולה חדשה").click();
  const row=page.locator(".rp-money > li").filter({hasText:ref});
  await expect(row).toHaveCount(1);
  const pager=page.getByRole("navigation",{name:"עמודי תשלומים",exact:true});
  await pager.getByRole("link",{name:"הבא",exact:true}).click();
  await expect(pager).toContainText("עמוד 2 מתוך");
  await expect(row).toHaveCount(0);
  await pager.getByRole("link",{name:"הקודם",exact:true}).click();
  await expect(row).toContainText("123.45");
  await row.getByRole("button",{name:"החזר",exact:true}).click();
  await row.getByLabel("סכום החזר").fill("23.45");
  await row.getByLabel("סיבת החזר").fill("החזר חלקי");
  const refundLost=await loseCommittedResponse(page);
  await row.getByText("אישור החזר").click();
  const refunds=`select count(*),sum(r.amount_minor) from payment_refunds r join payment_records p on p.id=r.payment_id where p.relationship_id='${rel}'`;
  await expect.poll(()=>sql(refunds)).toBe("1|2345");
  await refundLost();
  await page.reload();
  await row.getByRole("button",{name:"החזר",exact:true}).click();
  await row.getByText("בדיקת מצב הרישום").click();
  await expect(row.getByText(/הפעולה הקודמת כבר נרשמה/)).toBeVisible();
  expect(sql(ledger)).toBe("1|12345");
  expect(sql(refunds)).toBe("1|2345");
});

test("a payment can be recorded without a reference",async({page,baseURL})=>{
  const owner=await synthetic(randomUUID()+"@e2e.or.test",randomUUID(),true,true);
  await rpc(admin,"grant_owner_v1",{p_profile_id:owner.id});
  const customer=await createAccount("noref","תשלום בלי אסמכתא");
  const {token}=await rpc<{token:string}>(owner.client,"create_invitation_v1",{p_email:customer.email});
  const rel=await rpc<string>(customer.client,"accept_invitation_v1",{p_token:token});
  await page.context().addCookies([{name:"or_session",value:owner.token,url:baseURL!}]);
  await page.goto("/coach/reports?view=payments");
  await unfold(page,"רישום תשלום שלא מופיע ברשימה");
  await page.locator("#pay-client-q").fill(customer.name);
  await page.locator("#pay-client-q").press("Enter");
  await page.locator("#pay-client").selectOption(rel);
  await page.locator("#pay-amount").fill("250");
  await page.getByRole("button",{name:/^רישום .*(₪|תשלום)/}).click();
  await expect(page.getByText("התשלום נרשם.")).toBeVisible();
  expect(sql(`select amount_minor,external_reference is null from payment_records where relationship_id='${rel}'`)).toBe("25000|t");
  await page.goto(`/coach/clients/${rel}?tab=membership`);
  const entry=page.locator("section[aria-labelledby=cpay-t] .rp-money > li").filter({hasText:"250"});
  await expect(entry).toHaveCount(1);
  await expect(entry).not.toContainText("אסמכתה");
});
