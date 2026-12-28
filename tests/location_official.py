"""Shops counted from a government licence list (tools/location/official.py): which rows of the FDA's search are kept,
and how they join the pharmacies of the open map without counting a shop twice. Made-up rows, then the file the
report really reads. No network."""
import datetime, json, os, sys, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools", "location"))
import official

today = datetime.date(2026, 12, 28)
row = lambda n, name, la, lo, kind="Drugstore", status="Active", until="31 December 2027": {"LTO_NUMBER": f"CDRR-{n}", "ESTABLISHMENT_NAME": name, "ESTABLISHMENT_OWNER": "A PERSON", "PRIMARY_ACTIVITY": kind, "ADDRESS": "A STREET", "LATITUDE": la, "LONGITUDE": lo, "LTO_VALIDITY": until, "ESTABLISHMENT_STATUS": status}
found = [row(1, "MERCURY DRUG - BAUAN", "13.79170", "121.00850"), row(1, "MERCURY DRUG - BAUAN", "13.79170", "121.00850"),  # the same row from two searches
         row(2, "ALMAR DRUGSTORE", 13.7925, 121.0092), row(3, "MINI MART", 13.79, 121.0, kind="Retail Outlet for Non-Prescription Drugs"),
         row(4, "OLD BOTIKA", 13.80, 121.01, until="31 January 2025"), row(5, "SHUT PHARMACY", 13.80, 121.01, status="Cancelled"),
         row(6, "NO POINT PHARMACY", None, None), row(7, "ABROAD PHARMACY", 40.7, -74.0), row(10, "ROUGH PHARMACY", 13.79, 121.0123),
         row(8, "D.I.A.'S DRUGHOUSE", 13.7931, 121.0101), row(9, "D.I.A'S DRUG HOUSE", 13.79315, 121.01015)]  # one shop, two licences
found += [row(20 + i, f"HEAD OFFICE {i}", 14.4127, 121.0421) for i in range(7)]  # a point that many licences share
rows, why = official.clean(found, today)
names = [r[2] for r in rows]

folder = tempfile.mkdtemp(); path = os.path.join(folder, "official.json")
with open(path, "w") as f: json.dump({"v": 1, "made": "2026-12-28", "source": "test", "kinds": {"pharmacy": rows}}, f)
at = lambda name, la, lo, basic="pharmacy", id="a": (la, lo, name, basic, "Bauan", "", "", .9, id)
same = at("Mercury Drug", 13.7918, 121.0086, id="m1")           # 20 m from the listed one
named = at("Almar Drug Store Bauan", 13.7935, 121.0100, id="m2")  # 140 m away, the same name
other = at("Nique's Pharmacy", 13.7990, 121.0150, id="m3")       # nobody licensed near it under that name
grocer = at("Bauan Grocery", 13.7918, 121.0086, "grocery_store", "g1")
P = [same, named, other, grocer]
O = official.merge(P, lambda kind: [p for p in P if p[3] == "pharmacy"], (13.7, 13.9, 120.9, 121.1), path)
gone, more = O["pharmacy"]
far = official.merge(P, lambda kind: [], (10, 10.2, 120, 120.2), path)

with open(official.FILE, encoding="utf-8") as f: real = json.load(f)
drug = real["kinds"]["pharmacy"]

checks = [
    ("the file of the report holds the country's drugstores, each with a point, a name and an id, and nothing more", real["v"] == 1 and len(real["made"]) == 10 and set(real["kinds"]) == set(official.LISTS) and 15000 < len(drug) < 60000
        and all(len(r) == 4 and 4.2 < r[0] < 21.3 and 116.5 < r[1] < 127.2 and 0 < len(r[2]) <= 60 and len(r[3]) == 8 for r in drug) and len({r[3] for r in drug}) == len(drug)),
    ("and it is light enough to sit in the repository", os.path.getsize(official.FILE) < 3e6),
    ("a name as the FDA's site sends it, with a backslash before an apostrophe, is kept without the backslash", official.name("WELLNESS\\'S PHARMACY") == "Wellness's Pharmacy" and not any("\\" in r[2] for r in drug)),
    ("only drugstores with a valid licence and a point in the country are kept", sorted(names) in (["Almar Drugstore", "D.i.a's Drug House", "Mercury Drug - Bauan"], ["Almar Drugstore", "D.i.a.'s Drughouse", "Mercury Drug - Bauan"])),
    ("and each row says why another was left", why["not a drugstore"] == 1 and why["not active"] == 1 and why["licence ended"] == 1 and why["no point in the country"] == 2 and why["a point to the nearest kilometre"] == 1 and why["a point many share"] == 7 and why["licensed twice"] == 1),
    ("the owner and the address are not kept, only where it is, its name and a short id", all(len(r) == 4 and isinstance(r[2], str) and "PERSON" not in json.dumps(r).upper() and "STREET" not in json.dumps(r).upper() for r in rows)),
    ("the id reads like the map's, so a customer can mark the shop closed", all(len(r[3]) == 8 and all(ch in "0123456789abcdef" for ch in r[3]) for r in rows) and len({r[3] for r in rows}) == len(rows)),
    ("a pharmacy of the map that is a licensed one leaves the count: at the same spot, or near under the same name", id(same) in gone and id(named) in gone),
    ("one the list does not have stays, and a grocery is no pharmacy", id(other) not in gone and id(grocer) not in gone),
    ("the licensed ones join the count as pharmacies, three for three", len(more) == 3 and all(p[3] == "pharmacy" and p[6] == "official" and p[7] == 1.0 for p in more)),
    ("so the three licensed and the one unknown make four, where the map alone said three", len(more) + sum(1 for p in P if p[3] == "pharmacy" and id(p) not in gone) == 4),
    ("the map's own places are left as they were", P == [same, named, other, grocer]),
    ("far from every listed shop nothing changes", far == {}),
    ("the report names the list and its month, and no list for a kind without one", official.says("pharmacy", path) == "the FDA's list of licensed drugstores, December 2026" and official.says("LPG", path) == ""),
    ("without the file the map counts alone", official.merge(P, lambda kind: P, (13.7, 13.9, 120.9, 121.1), os.path.join(folder, "none.json")) == {} and official.says("pharmacy", os.path.join(folder, "none.json")) == ""),
]
for name, ok in checks: print(f"  [{'PASS' if ok else 'FAIL'}] {name}")
print("ALL PASS" if all(ok for _, ok in checks) else "FAILURES PRESENT")
sys.exit(0 if all(ok for _, ok in checks) else 1)
