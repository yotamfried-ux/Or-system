import {expect,test} from "@playwright/test";
import {coachAndTrainee,login,sql,workoutToday} from "./fixtures";

test("chat hints use the linked active category and ignore archived alternatives",async({page})=>{
  const {coach,trainee,relationshipId:id}=await coachAndTrainee();
  const {exercises:[source,target]}=await workoutToday(coach,id);
  sql(`insert into exercise_alternatives(exercise_id,alternative_id) values('${source}','${target}');
    insert into chat_messages(relationship_id,sender_id,client_message_id,body)
    values('${id}','${trainee.id}',gen_random_uuid(),'כואבת לי הברך');`);
  await login(page,coach);
  await page.goto("/coach/messages/"+id);
  await expect(page.locator(".sg__swaps")).toContainText("חתירה בדיקה");
  sql(`update exercises set archived_at=now() where id='${target}'`);
  await page.reload();
  await expect(page.locator(".sg__quote")).toContainText("כואבת לי הברך");
  await expect(page.locator(".sg__swaps")).toHaveCount(0);
});
