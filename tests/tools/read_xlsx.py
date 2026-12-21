"""Independent workbook reader for tests (openpyxl). Prints JSON of every sheet."""
import io, json, sys
from openpyxl import load_workbook

wb = load_workbook(io.BytesIO(sys.stdin.buffer.read()) if sys.argv[1] == "-" else sys.argv[1], data_only=False)
out = {}
for ws in wb.worksheets:
    out[ws.title] = {
        "rtl": bool(ws.sheet_view.rightToLeft),
        "frozen": ws.freeze_panes,
        "language": wb.properties.language,
        "title": wb.properties.title,
        "tables": [{"range": t.ref, "headers": t.column_names, "headerRows": t.headerRowCount}
                   for t in ws.tables.values()],
        "wrapped": bool(ws["A1"].alignment.wrap_text),
        "rows": [[{"v": c.value, "t": c.data_type} for c in row] for row in ws.iter_rows()],
    }
print(json.dumps(out, ensure_ascii=False, default=str))
