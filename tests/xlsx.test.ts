// Adapted from Tori tests/unit/xlsx.test.ts @ 57f30cb (same owner); OR adds an
// independent reader (openpyxl) instead of only inspecting our own XML.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildExportWorkbook, payloadSheets, type ExportPayload } from "../src/server/exports";
import { buildXlsx, sanitizeCellText, XLSX_MIME } from "../src/server/xlsx";

type Cell = { v: unknown; t: string };
function readBack(bytes: Uint8Array): Record<string, { rtl: boolean; frozen: string | null; language:string; title:string; wrapped:boolean; tables:{range:string;headers:string[];headerRows:number}[]; rows: Cell[][] }> {
  const result = spawnSync(process.env.OR_TEST_PYTHON ?? "python3", ["-I", join(__dirname, "tools", "read_xlsx.py"), "-"], { input:bytes, encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}

describe("buildXlsx", () => {
  it("produces a workbook an independent reader opens: RTL, frozen header, Hebrew, numbers", () => {
    const book = readBack(buildXlsx([
      { name: "לקוחות", headers: ["שם", "יתרה", "טלפון"], rows: [["נועה כהן", 12.5, "0501234567"], ["Avi", 0, "+972-50"]] },
    ]));
    const sheet = book["לקוחות"];
    expect(sheet.rtl).toBe(true);
    expect(sheet.language).toBe("he-IL");
    expect(sheet.title).toBe("לקוחות");
    expect(sheet.wrapped).toBe(true);
    expect(sheet.tables).toEqual([{range:"A1:C3",headers:["שם","יתרה","טלפון"],headerRows:1}]);
    expect(sheet.frozen).toBe("A2");
    expect(sheet.rows[1][0].v).toBe("נועה כהן");
    expect(sheet.rows[1][1]).toEqual({ v: 12.5, t: "n" });
    expect(sheet.rows[2][1]).toEqual({ v: 0, t: "n" });
    expect(sheet.rows[1][2]).toEqual({ v: "0501234567", t: "s" }); // leading zero preserved as text
    expect(XLSX_MIME).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  });

  it("associates data with unambiguous table headers after an empty sheet and past Z",()=>{
    const headers=["שם","שם","A&B","=abc",...Array.from({length:23},(_,i)=>String(i))];
    const book=readBack(buildXlsx([
      {name:"ריק",headers:["כותרת"],rows:[]},
      {name:"מלא",headers,rows:[headers.map((_,i)=>i)]},
    ]));
    expect(book["ריק"].tables).toEqual([]);
    expect(book["ריק"].rows).toHaveLength(1);
    const sheet=book["מלא"];
    expect(sheet.title).toBe("ריק · מלא");
    expect(sheet.tables[0].range).toBe("A1:AA2");
    expect(sheet.tables[0].headers.slice(0,4)).toEqual(["שם","שם (2)","A&B","'=abc"]);
    expect(sheet.tables[0].headers).toEqual(sheet.rows[0].map(c=>c.v));
    expect(sheet.rows[1][26].v).toBe(26);
    expect(()=>buildXlsx([{name:"x",headers:["a"],rows:[[1,2]]}])).toThrow("invalid_export_columns");
    expect(()=>buildXlsx([{name:"x",headers:[" "],rows:[[1]]}])).toThrow("invalid_export_header");
  });

  it("stores malicious text as inert strings, never formulas", () => {
    const payloads = ["=HYPERLINK(\"http://evil.example\",\"x\")", " =1+1", "＝SUM(A1)", "+cmd|' /C calc'!A0", "@SUM(1)", "-2+3"];
    const book = readBack(buildXlsx([{ name: "x", headers: ["v"], rows: payloads.map((p) => [p]) }]));
    const cells = book.x.rows.slice(1).map((r) => r[0]);
    for (const [i, cell] of cells.entries()) {
      expect(cell.t).toBe("s");
      expect(String(cell.v)).toBe(`'${payloads[i]}`);
    }
  });

  it("escapes XML, strips control characters and unpaired surrogates", () => {
    const book = readBack(buildXlsx([{ name: "x", headers: ["v"], rows: [["<a>&\"'\u0001\uD800ok"]] }]));
    expect(book.x.rows[1][0].v).toBe("<a>&\"'ok");
  });

  it("deduplicates and sanitizes sheet names, and enforces limits", () => {
    const book = readBack(buildXlsx([
      { name: "a/b", headers: ["h"], rows: [] }, { name: "a b", headers: ["h"], rows: [] }, { name: "A B", headers: ["h"], rows: [] },
    ]));
    expect(Object.keys(book)).toEqual(["a b", "a b (2)", "A B (3)"]);
    expect(() => buildXlsx([{ name: "big", headers: ["h"], rows: Array.from({ length: 20001 }, () => ["x"]) }])).toThrow("export_too_large");
    expect(sanitizeCellText("x".repeat(40000)).length).toBe(32766);
  });
});

describe("export payload mapping (B13/B14)", () => {
  const financial: ExportPayload = {
    kind: "financial", columns: ["summary", "payments", "refunds", "outstanding"], filters: { from: "2026-11-01", to: "2026-11-30" },
    snapshot_at: "2026-12-01T10:00:00Z",
    report: {
      period: { from: "2026-11-01", to: "2026-11-30", time_zone: "Asia/Jerusalem" },
      by_currency: { ILS: { received_gross_minor: 80000, refunded_minor: 10000, net_received_minor: 70000, contracted_minor: 120000, outstanding_active_minor: 50000, outstanding_ended_minor: 0, customer_credit_minor: 0 } },
      unknown: { memberships_without_price: 2, payments_not_linked_to_membership: 0, balances_unknown_renewal_price: 1, balances_unknown_tier_change: 0 },
      payments: [{ id: "p1", received_on: "2026-11-05", amount_minor: 50000, currency: "ILS", method: "cash", external_reference: null },
        { id: "p2", received_on: "2026-11-06", amount_minor: 30000, currency: "ILS", method: "bit", external_reference: "=X" }],
      refunds: [{ id: "r1", payment_id: "p2", refunded_on: "2026-11-07", amount_minor: 10000, currency: "ILS" }],
      outstanding: [{ membership_id: "m1", customer_name: "נועה", tier: "personal", membership_status: "active", contracted_minor: 120000, paid_minor: 80000, refunded_minor: 10000, outstanding_minor: 50000, currency: "ILS" },
        { membership_id: "m2", customer_name: null, tier: "basic", membership_status: "active", contracted_minor: 30000, paid_minor: 60000, refunded_minor: 0, outstanding_minor: null, currency: "ILS" }],
    },
  };

  it("financial workbook totals reconcile exactly with the source rows", () => {
    const book = readBack(buildExportWorkbook(financial).bytes);
    expect(Object.keys(book)).toEqual(["סיכום", "תשלומים", "החזרים", "יתרות פתוחות"]);
    const summary = Object.fromEntries(book["סיכום"].rows.slice(1).map((r) => [r[1].v, r[2].v]));
    const paid = book["תשלומים"].rows.slice(1).reduce((s, r) => s + Number(r[1].v), 0);
    const refunded = book["החזרים"].rows.slice(1).reduce((s, r) => s + Number(r[1].v), 0);
    expect(summary["התקבל (ברוטו)"]).toBe(paid);
    expect(summary["החזרים"]).toBe(refunded);
    expect(summary["התקבל נטו לפני עלויות"]).toBe(paid - refunded);
    expect(summary["מנויים ללא מחיר רשום (לא ידוע)"]).toBe(2);
    expect(book["תשלומים"].rows[1][4].v).toBe("לא נרשם");
    expect(book["תשלומים"].rows[2][4]).toEqual({ v: "'=X", t: "s" });
    expect(book["יתרות פתוחות"].rows[2][6].v).toBe("לא ידוע");
    expect(summary["יתרות לא ידועות — חידוש ללא מחיר"]).toBe(1);
  });

  it("customer workbook only emits allowlisted columns and rejects others", () => {
    const payload: ExportPayload = { kind: "customers", columns: ["name", "status", "remaining_sessions"], filters: {}, snapshot_at: "x",
      rows: [{ name: "נועה", status: "active", remaining_sessions: 0, email: "secret@example.test" }] };
    const { sheets, rowCount } = payloadSheets(payload);
    expect(rowCount).toBe(1);
    expect(sheets[0].headers).toEqual(["שם", "סטטוס", "אימונים שנותרו"]);
    expect(JSON.stringify(sheets)).not.toContain("secret@example.test");
    expect(() => payloadSheets({ ...payload, columns: ["name", "email"] })).toThrow("invalid_export_scope");
    expect(() => payloadSheets({ ...financial, report: { ...financial.report!, payments: [{ amount_minor: 1.5 }] } })).toThrow("invalid_amount");
  });

  it("says from when until when a membership is, and what it says is no guess", () => {
    const row = (over: object) => ({ name: "x", status: "active", tier: "basic", plan_title: null, starts_on: "2026-11-01", ends_on: "2027-02-01", ended_at: null, ...over });
    const payload: ExportPayload = { kind: "customers", columns: ["name", "plan", "status", "starts_on", "ends_on"], snapshot_at: "2026-12-01T10:00:00Z",
      filters: { quick: "attention", query: "סוד", attention: { coach: "c", ids: ["one-id"] } },
      rows: [row({}), row({ status: "onboarding", tier: null, starts_on: null, ends_on: null }), row({ status: "ended", ended_at: "2026-12-10T22:30:00Z" }), row({ status: "onboarding", starts_on: "2027-01-01", ends_on: "2027-04-01" })] };
    const { sheets } = payloadSheets(payload);
    expect(sheets[0].headers.slice(3)).toEqual(["תחילת המסגרת", "סיום המסגרת"]);
    expect(sheets[0].rows.map((r) => r.slice(3)), "nothing without a membership, the closing day in Israel, the dates of a future one")
      .toEqual([["2026-11-01", "2027-02-01"], [null, null], ["2026-11-01", "2026-12-11"], ["2027-01-01", "2027-04-01"]]);
    expect(sheets[0].rows[1][1]).toBe("עוד אין מסגרת");
    const about = Object.fromEntries(sheets[1].rows.map((r) => [r[0], r[1]]));
    expect(about["סינון"]).toBe("דורשות טיפול, חיפוש");
    expect(about["סיום המסגרת"]).toContain("יום הסגירה");
    expect(JSON.stringify(sheets)).not.toMatch(/one-id|סוד/);
    const book = readBack(buildExportWorkbook(payload).bytes);
    expect(book["לקוחות"].rows[1][3].t, "a real date, which sorts and filters").toBe(readBack(buildXlsx([{ name: "d", headers: ["d"], rows: [["2026-11-01"]] }]))["d"].rows[1][0].t);
  });

  it("business workbook has the chosen sheets, no contact or medical field, and money that adds up", () => {
    const payload: ExportPayload = { kind: "business", columns: ["clients", "payments", "workouts"], filters: { from: "2026-11-01", to: "2026-11-30" }, snapshot_at: "x",
      report: { clients: [{ name: "נועה", plan: "ליווי חודשי", tier: "basic", starts_on: "2026-11-01", until: "2027-02-01", active: true, remaining_sessions: null, total: 4, done: 3, owed: [{ minor: 12050, currency: "ILS" }], email: "secret@example.test" },
        { name: "דן", plan: null, tier: null, starts_on: null, until: null, active: false, remaining_sessions: null, total: 0, done: 0, owed: null }],
        payments: [{ on_date: "2026-11-05", name: "נועה", kind: "payment", amount_minor: 50000, currency: "ILS", method: "bit", plan: "ליווי חודשי", starts_on: "2026-11-01", until: "2027-02-01", reference: "=X" },
          { on_date: "2026-11-06", name: "נועה", kind: "refund", amount_minor: -10000, currency: "ILS", method: "bit", plan: null, reference: null }],
        workouts: [{ on_date: "2026-11-07", name: "נועה", workout: "A", state: "partial" }] } as unknown as ExportPayload["report"] };
    const book = readBack(buildExportWorkbook(payload).bytes);
    expect(Object.keys(book)).toEqual(["מתאמנים", "תשלומים", "אימונים"]);
    expect(book["מתאמנים"].rows[1].map((c) => c?.v)).toContain(120.5);
    expect(book["מתאמנים"].rows[2][1].v).toBe("בלי מסגרת");
    expect(book["תשלומים"].rows.slice(1).map((r) => [r[2].v, r[3].v])).toEqual([["תשלום", 500], ["החזר", -100]]);
    expect(payloadSheets(payload).sheets[1].rows.map((r) => r.slice(8, 10)), "each payment says for which period").toEqual([["2026-11-01", "2027-02-01"], [null, null]]);
    expect(book["אימונים"].rows[1][3].v).toBe("בוצע חלקית");
    expect(JSON.stringify(book)).not.toContain("secret@example.test");
    expect(payloadSheets({ ...payload, columns: ["payments"] }).sheets).toHaveLength(1);
    expect(() => payloadSheets({ ...payload, columns: ["health"] })).toThrow("invalid_export_scope");
  });
});
