import { describe, expect, it } from "vitest";
import { messageParts } from "../src/lib/message-links";

const links = (body: string) => messageParts(body).filter((p) => p.href).map((p) => p.href);

describe("links in a message", () => {
  it("finds web addresses and leaves the sentence around them", () => {
    expect(messageParts("הסרטון כאן: https://example.com/a?b=1&c=2. תגידי איך הלך")).toEqual([
      { text: "הסרטון כאן: " }, { text: "https://example.com/a?b=1&c=2", href: "https://example.com/a?b=1&c=2" }, { text: ". תגידי איך הלך" }]);
    expect(links("(https://example.com/x_(y)) וגם www.example.co.il/דף!")).toEqual(["https://example.com/x_(y)", "https://www.example.co.il/%D7%93%D7%A3"]);
  });
  it("never loses or changes a character", () => {
    for (const body of ["", "בלי קישור", "https://", "http://a.b\nhttps://c.d/", "שורה\n\nhttps://e.f)))", "<b>https://g.h</b>"])
      expect(messageParts(body).map((p) => p.text).join("")).toBe(body);
  });
  it("does not make anything else a link", () => {
    for (const body of ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "ftp://example.com", "file:///etc/passwd", "a@www.example.com",
      "xhttps://example.com", "https://bank.example@evil.example/", "https://localhost/x", "JaVaScRiPt://example.com/%0aalert(1)"])
      expect(links(body), body).toEqual([]);
  });
  it("stops an address at markup and at hidden direction marks", () => {
    expect(links('https://example.com/"onmouseover="alert(1)')).toEqual(["https://example.com/"]);
    expect(links("https://example.com/\u202egnp.exe")).toEqual(["https://example.com/"]);
  });
});
