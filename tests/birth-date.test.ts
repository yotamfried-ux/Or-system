import { describe, expect, it } from "vitest";
import { callName } from "@/lib/call-name";
import { finished, parsed, shown, typed } from "@/lib/birth-date";

/** Types one key at a time, as a person does. */
const keys = (text: string) => [...text].reduce((value, key) => typed(value + key), "");

describe("birth date typing", () => {
  it.each([["15061995", "15/06/1995"], ["15/06/1995", "15/06/1995"], ["15.6.1995", "15/06/1995"], ["561995", "05/06/1995"], ["5/6/1995", "05/06/1995"], ["31121980", "31/12/1980"], ["1.1.2000", "01/01/2000"]])
    ("%s becomes %s", (input, out) => expect(keys(input)).toBe(out));
  it("accepts a whole date at once, also as browsers fill it", () => {
    expect(typed("1995-06-15")).toBe("15/06/1995");
    expect(typed("15/06/1995")).toBe("15/06/1995");
  });
  it("lets every character be deleted", () => {
    let value = "15/06/1995";
    for (let i = 0; i < 12 && value; i++) value = typed(value.slice(0, -1), true);
    expect(value).toBe("");
  });
  it("completes a short year only on leaving the field", () => {
    expect(finished("05/06/95", 2026)).toBe("05/06/1995");
    expect(finished("05/06/04", 2026)).toBe("05/06/2004");
    expect(finished("05/06", 2026)).toBe("05/06");
  });
  it("knows which days exist", () => {
    expect(parsed("29/02/2000")).toBe("2000-02-29");
    expect(parsed("29/02/2001")).toBeNull();
    expect(parsed("15/06/19")).toBeNull();
    expect(shown("2000-02-29")).toBe("29/02/2000");
  });
});

describe("the name in a greeting", () => {
  it.each([["דני", "דניאל כהן", "דני"], ["את", "נועה לוי", "נועה"], ["אתה", "יותם לוי", "יותם"], ["בשם", "נועה לוי", "נועה"], ["", "נועה לוי", "נועה"], [null, "  נועה  לוי ", "נועה"], ["אתה, יוני", "יונתן לוי", "יוני"], ["אתה", "", ""], [null, null, ""]])
    ("%s · %s → %s", (preferred, full, name) => expect(callName(preferred, full)).toBe(name));
});
