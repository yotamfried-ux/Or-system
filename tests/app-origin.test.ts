import {describe,expect,it} from "vitest";
import {appOrigin,appOrigins,bareDomainTarget,currentLink} from "../src/server/app-origin";

describe("server links and cookie origin",()=>{
  it("uses the deployed origin and keeps verification ports distinct",()=>{
    const env={NEXT_PUBLIC_APP_URL:"http://127.0.0.1:3100/",APP_ORIGIN:"http://127.0.0.1:3102"};
    expect(appOrigin(env)).toBe("http://127.0.0.1:3102");
    expect(appOrigin({NEXT_PUBLIC_APP_URL:"https://app.example.com/"})).toBe("https://app.example.com");
  });
  it.each(["","https://user@host.test","http://app.example.com","https://host.test/a","file:///","https://host.test/?code=123","broken"])("rejects invalid origin %s",raw=>{
    expect(appOrigin({APP_ORIGIN:raw,NEXT_PUBLIC_APP_URL:"https://fallback.test"})).toBeNull();
  });
  const moved={APP_ORIGIN:"https://app.example.com",APP_ORIGIN_PREVIOUS:"https://old.example.net"};
  it("accepts the replaced origin next to the current one, and nothing that is not an origin",()=>{
    expect(appOrigins(moved)).toEqual(["https://app.example.com","https://old.example.net"]);
    expect(appOrigins({APP_ORIGIN:"https://app.example.com"})).toEqual(["https://app.example.com"]);
    expect(appOrigins({...moved,APP_ORIGIN_PREVIOUS:"*"})).toEqual(["https://app.example.com"]);
    expect(appOrigins({...moved,APP_ORIGIN_PREVIOUS:"http://old.example.net"})).toEqual(["https://app.example.com"]);
  });
  it("moves only links of the replaced origin",()=>{
    expect(currentLink("https://old.example.net/api/v1/demos/a.mp4",moved)).toBe("https://app.example.com/api/v1/demos/a.mp4");
    for(const link of ["https://old.example.net.evil.test/a","https://video.example.org/a"]) expect(currentLink(link,moved)).toBe(link);
    expect(currentLink("https://old.example.net/a",{APP_ORIGIN:"https://app.example.com"})).toBe("https://old.example.net/a");
  });
  it("sends the bare domain to the application, and leaves every other address alone",()=>{
    const env={APP_ORIGIN:"https://app.example.com"};
    for(const host of ["example.com","www.example.com","EXAMPLE.com:443"]) expect(bareDomainTarget(host,"/join?a=1",env)).toBe("https://app.example.com/join?a=1");
    expect(bareDomainTarget("example.com","//evil.test/a",env)).toBe("https://app.example.com/evil.test/a");
    for(const host of ["app.example.com","or-system.run.app","evil.test","notexample.com","com","",null]) expect(bareDomainTarget(host,"/",env)).toBeNull();
  });
});
