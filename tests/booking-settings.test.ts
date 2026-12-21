import {it,expect} from "vitest";
import {readBooking} from "../src/lib/booking-settings";

function standard() {
  const form=new FormData();
  for(const mode of ["personal","group","online"]) form.set(mode+".schedule","any");
  form.set("group.schedule","limited");
  form.set("group.day0","09:00-10:00, 16:00-24:00");
  form.set("group.min_interval_minutes","75");
  form.set("group.capacity","8");
  form.set("approval","on");
  return form;
}
it("round-trips weekly slots, closed days, gaps, approval and dormant no-show settings",()=>{
  const base={no_show:{auto_restrict_after:3}};
  const result=readBooking(standard(),base);
  expect(result).toEqual({...base,approval_required:true,exception_dates:[],modes:{
    personal:{},online:{},group:{min_interval_minutes:75,capacity:8,availability:{"0":[["09:00","10:00"],["16:00","24:00"]]}}
  }});
});
it.each([["group.day0","24:00-24:01"],["group.day0","12:00-11:00"],["group.day0","08:00-24:01"],
  ["dates","2028-02-31"],["group.capacity","0"],["group.min_interval_minutes","10081"],["online.schedule",""]])(
  "rejects invalid %s input %s",(key,value)=>{
    const form=standard();
    form.set(key,value);
    expect(()=>readBooking(form,{})).toThrow();
  });
