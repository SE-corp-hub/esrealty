"""The rule that leaves out the shops Facebook has stopped listing (tools/location/listed.py)."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools", "location"))
from listed import STALE, last, listed

def shop(day, dataset="meta", *more):
    src = [{"dataset": dataset, "property": "", "update_time": day + "T00:00:00.000Z"}]
    src += [{"dataset": d, "property": p, "update_time": t} for d, p, t in more]
    return {"sources": src + [{"dataset": "Overture", "property": "/properties/confidence", "update_time": "2026-12-11T15:27:28Z"}]}

new, week, late, gone = shop("2026-12-07"), shop("2026-11-30"), shop("2026-11-02"), shop("2026-10-12")
two = shop("2026-10-12", "meta", ("Foursquare", "", "2025-06-01"))
part = shop("2026-10-12", "meta", ("Uberall", "/properties/operating_status", "2026-12-01"))
other, bare, undated = shop("2025-05-01", "Microsoft"), {"sources": None}, {"sources": [{"dataset": "meta", "property": "", "update_time": None}]}
kept = lambda rows, x: any(r is x for r in listed(rows))
rows = [new, week, late, gone, two, part, other, bare, undated]
checks = [
    ("a shop on the newest list stays", kept(rows, new)),
    ("one or five weeks behind is not enough to leave it out", kept(rows, week) and kept(rows, late)),
    ("eight weeks behind, and on no other list: left out", not kept(rows, gone)),
    ("a second source keeps it", kept(rows, two) and kept(rows, part)),
    ("a shop that never came from Facebook is not judged by its date", kept(rows, other) and kept(rows, bare) and kept(rows, undated)),
    ("a place where every shop is equally old loses none", len(listed([gone, gone])) == 2),
    ("an empty area is not an error", listed([]) == []),
    ("the day is read from the shop itself, not from the map maker's own scoring", last(gone) == "2026-10-12" and last(other) == ""),
    ("the limit sits between what comes back and what goes", 35 < STALE < 49),
]
for name, ok in checks: print(f"  [{'PASS' if ok else 'FAIL'}] {name}")
print("ALL PASS" if all(ok for _, ok in checks) else "FAILURES PRESENT")
sys.exit(0 if all(ok for _, ok in checks) else 1)
