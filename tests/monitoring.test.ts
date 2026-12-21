import {expect,it} from "vitest";
import {policies} from "../scripts/ops/monitoring-policies.mjs";

it("renders scoped alert conditions with metric-appropriate alignment and no hardcoded contact",()=>{
  const fixture={service:"momentus-test",channel:"projects/isolated/notificationChannels/1",uptime:"test-check",database:"isolated:db",maxConnections:75};
  const plan=policies(fixture);
  expect(new Set(plan.map(p=>p.displayName)).size).toBe(8);
  for(const policy of plan){
    const item=JSON.parse(JSON.stringify(policy));
    expect(item.notificationChannels).toEqual([fixture.channel]);
    const t=item.conditions[0].conditionThreshold;
    expect(t.filter).toMatch(/(service_name="momentus-test"|database_id="isolated:db"|check_id="test-check")/);
    if(t.filter.includes("num_backends")) expect(t.thresholdValue).toBe(60);
    if(t.filter.includes("check_passed")) expect(t.aggregations[0].perSeriesAligner).toBe("ALIGN_FRACTION_TRUE");
    if(t.filter.includes("latencies")) expect(t.aggregations[0].perSeriesAligner).toBe("ALIGN_PERCENTILE_95");
  }
  expect(()=>policies({...fixture,service:'bad"'})).toThrow();
  expect(()=>policies({...fixture,maxConnections:NaN})).toThrow();
});
