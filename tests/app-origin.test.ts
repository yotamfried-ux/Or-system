import {describe,expect,it} from "vitest";
import {appOrigin} from "../src/server/app-origin";

describe("server links and cookie origin",()=>{
  it("uses the deployed origin and keeps verification ports distinct",()=>{
    const env={NEXT_PUBLIC_APP_URL:"http://127.0.0.1:3100/",APP_ORIGIN:"http://127.0.0.1:3102"};
    expect(appOrigin(env)).toBe("http://127.0.0.1:3102");
    expect(appOrigin({NEXT_PUBLIC_APP_URL:"https://app.example.com/"})).toBe("https://app.example.com");
  });
  it.each(["","https://user@host.test","http://app.example.com","https://host.test/a","file:///","https://host.test/?code=123","broken"])("rejects invalid origin %s",raw=>{
    expect(appOrigin({APP_ORIGIN:raw,NEXT_PUBLIC_APP_URL:"https://fallback.test"})).toBeNull();
  });
});
