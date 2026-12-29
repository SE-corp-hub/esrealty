"""The monthly copy of the map's places (tools/location/keep.py) on three made-up places. No network."""
import os, sys, tempfile
import pyarrow as pa, pyarrow.parquet as pq
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools", "location"))
import keep

checks = []
def c(name, ok, detail=""): checks.append((name, bool(ok), detail))

src = pa.list_(pa.struct([("property", pa.string()), ("dataset", pa.string()), ("update_time", pa.string())]))
box = lambda la, lo: {"xmin": lo - .0001, "ymin": la - .0001, "xmax": lo + .0001, "ymax": la + .0001}
t = pa.table({
    "id": ["a1", "b2", "c3"],
    "names": pa.array([{"primary": "Aling Nena Bakery"}, {"primary": "Botika ng Bayan"}, {"primary": None}], pa.struct([("primary", pa.string())])),
    "basic_category": ["bakery", "pharmacy", None],
    "confidence": [0.91, 0.77, 0.4],
    "operating_status": [None, "open", "permanently_closed"],
    "bbox": pa.array([box(13.79, 121.01), box(14.6, 120.98), box(7.07, 125.6)], pa.struct([(k, pa.float64()) for k in ("xmin", "ymin", "xmax", "ymax")])),
    "sources": pa.array([[{"property": "", "dataset": "meta", "update_time": "2026-12-07T08:00:00Z"}, {"property": "/names", "dataset": "Microsoft", "update_time": "2025-01-01T00:00:00Z"}], [], None], src),
})
folder = tempfile.mkdtemp(); path = keep.write(t, "2026-12-16.0", folder); got = pq.read_table(path); rows = got.to_pylist()
c("the file is named after the map release", os.path.basename(path) == "places-2026-12-16.0.parquet" and got.schema.metadata[b"release"] == b"2026-12-16.0")
c("one row a place, with its name, kind and spot", len(rows) == 3 and rows[0]["name"] == "Aling Nena Bakery" and rows[1]["kind"] == "pharmacy" and abs(rows[0]["lat"] - 13.79) < 1e-4 and abs(rows[0]["lon"] - 121.01) < 1e-4, rows[0])
c("what the map says of closing is kept as it is", [r["status"] for r in rows] == [None, "open", "permanently_closed"])
c("the first source and its day are kept, and a place without sources is still kept", rows[0]["source"] == "meta" and rows[0]["updated"] == "2026-12-07" and rows[1]["source"] is None and rows[2]["source"] is None, rows)
c("a place without a name or a kind is still kept", rows[2]["name"] is None and rows[2]["kind"] is None and rows[2]["id"] == "c3")
flow = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".github", "workflows", "location-snapshot.yml")).read()
c("the monthly job keeps the copy outside the repository's files", "tools/location/keep.py" in flow and "gh release upload map-history" in flow and "git add data/location-snapshot\n" in flow)

bad = [x for x in checks if not x[1]]
for name, ok, detail in checks: print(("ok   " if ok else "FAIL ") + name + ("" if ok else "  " + str(detail)))
print(f"{len(checks) - len(bad)}/{len(checks)} passed")
sys.exit(1 if bad else 0)
