"""Independent workbook reader for tests (openpyxl). Prints JSON of every sheet."""
import json, sys
from openpyxl import load_workbook

wb = load_workbook(sys.argv[1], data_only=False)
out = {}
for ws in wb.worksheets:
    out[ws.title] = {
        "rtl": bool(ws.sheet_view.rightToLeft),
        "frozen": ws.freeze_panes,
        "rows": [[{"v": c.value, "t": c.data_type} for c in row] for row in ws.iter_rows()],
    }
print(json.dumps(out, ensure_ascii=False, default=str))
