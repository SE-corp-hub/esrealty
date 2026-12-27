"""How customers reach the pin (tools/location/access.py), on small made-up maps, one for each kind of spot:
at the road, set back, off the road, no road, a dirt track, a footpath, a river, a lake, an expressway or a
railway in between, a dead end, a private street, roads the map shows cut off, streets with no cars, a road
still being built, the sea, and homes that are near in a straight line but far on foot. No network.
Run: python3 tests/location_access.py"""
import math, os, sys
import shapely
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools", "location"))
import access  # noqa: E402

LAT, LON = 13.8, 121.0
SX, SY = 111320 * math.cos(math.radians(LAT)), -110900
checks = []


def c(name, ok, detail=""):
    checks.append((name, bool(ok), str(detail)[:400]))


def wkb(points, area=False):
    p = [(LON + x / SX, LAT + y / SY) for x, y in points]
    return shapely.to_wkb(shapely.Polygon(p) if area else shapely.LineString(p))


def road(cls, points, name="", kind="road", **more):
    """A road through these points (metres, x east and y south). Roads that share a point meet there."""
    d = [0.0]
    for a, b in zip(points, points[1:]):
        d.append(d[-1] + math.dist(a, b))
    meet = [{"connector_id": f"{x},{y}", "at": s / d[-1]} for (x, y), s in zip(points, d)]
    return {"class": cls, "subclass": None, "subtype": kind, "names": {"primary": name} if name else None, "geometry": wkb(points),
            "connectors": meet if kind == "road" else [], "access_restrictions": None, "road_flags": None, "road_surface": None, **more}


def ask(roads, water=(), **more):
    def over(theme, cols, lat, lon, reach):
        if "segment" in theme:
            return list(roads)
        if theme == "theme=base/type=water":
            return [{"class": k, "geometry": wkb(p, True)} for k, p in water]
        return []
    out = access.access(LAT, LON, over, **more)
    return out["facts"], out["map"]


# A national road 500 m to the west, and a street that leaves it and runs past the pin at the given distance to the south.
def town(m, cls="residential", **more):
    return [road("primary", [(-500, -2000), (-500, m), (-500, 2000)], "National Highway"), road(cls, [(-500, m), (0, m), (600, m)], "Mabini Street", **more)]


# ---- how far the road is ----
f, m = ask(town(12))
c("a lot at the road", f["level"] == "road" and f["road"]["name"] == "Mabini Street" and f["road"]["m"] == 12, f)
c("the way in is measured along the road, from the main road", f["main"]["name"] == "National Highway" and f["main"]["m"] == 500 and [s["name"] for s in f["main"]["steps"]] == ["Mabini Street"] and m["way"].startswith("M"), f.get("main"))
f, m = ask(town(90))
c("a lot set back from the road, with the missing piece drawn", f["level"] == "setback" and f["road"]["m"] == 90 and m["gap"] == "0,90", (f["level"], m.get("gap")))
f, m = ask(town(300))
c("a lot off the road", f["level"] == "off" and f["road"]["m"] == 300 and f["road"]["side"] == "S", f)
f, m = ask([road("primary", [(-1500, -2000), (-1500, 900), (-1500, 2000)], "National Highway"), road("residential", [(-1500, 900), (0, 900), (600, 900)], "Mabini Street")])
c("a lot with no road near it", f["level"] == "none" and f["road"]["m"] == 900, f)
f, m = ask(town(1200) + [road("track", [(-200, 15), (0, 15), (0, 1200)])])
c("a dirt track passes the lot", f["level"] == "track" and f["road"]["label"] == "Dirt track" and f["road"]["surface"] == "rough", f)
f, m = ask(town(600) + [road("footway", [(5, 0), (5, 600)])])
c("only a footpath reaches the lot: the nearest road for a car is named too", f["level"] == "path" and f["path_m"] == 5 and f["road"]["m"] == 500, f)
c("a long road with no side street is not a dead end", "dead_end" not in f, f)
f, m = ask([])
c("the sea, or a place with no roads at all, still answers", f["level"] == "none" and "road" not in f and m["half_m"] > 0, f)

# ---- what stands in between ----
river = [("river", [(-3000, 40), (3000, 40), (3000, 70), (-3000, 70)])]
back = [road("tertiary", [(-500, -2000), (-500, -350), (0, -350), (600, -350)], "Rizal Street"), road("primary", [(-900, -2000), (-500, -2000), (900, -2000)], "National Highway")]
f, m = ask([road("residential", [(-600, 100), (0, 100), (600, 100)], "Across Street")] + back, river)
c("a street across a river does not count: the one on the same side does", f["road"]["name"] == "Rizal Street" and f["road"]["m"] == 350 and f["blocked"] == {"m": 100, "what": "a river"}, f)
f, m = ask([road("residential", [(-600, 100), (0, 100), (600, 100)], "Across Street")] + back, [("lake", river[0][1])])
c("the same for a lake", f.get("blocked", {}).get("what") == "a lake" and f["road"]["name"] == "Rizal Street", f)
f, m = ask([road("residential", [(-600, 100), (0, 100), (600, 100)], "Across Street"), road("motorway", [(-3000, 50), (3000, 50)], "Star Tollway")] + back)
c("the same for an expressway, which is never the lot's own road", f.get("blocked", {}).get("what") == "expressway" and f["road"]["name"] == "Rizal Street", f)
f, m = ask([road("residential", [(-600, 100), (0, 100), (600, 100)], "Across Street"), road("rail", [(-3000, 50), (3000, 50)], kind="rail")] + back)
c("the same for a railway", f.get("blocked", {}).get("what") == "railway" and f["road"]["name"] == "Rizal Street", f)
f, m = ask([road("motorway", [(-3000, 10), (3000, 10)], "Star Tollway")])
c("a lot beside an expressway and nothing else has no road", f["level"] == "none" and "road" not in f, f)

# ---- what kind of street it is ----
f, m = ask([road("primary", [(-500, -2000), (-500, 10), (-500, 2000)], "National Highway"), road("residential", [(-500, 10), (0, 10), (200, 10)], "Sampaguita Street")])
c("a dead end is seen, with what is behind the lot", f["dead_end"]["behind_m"] == 200, f)
loop = town(10) + [road("residential", [(600, 10), (600, -800), (-500, -800)], "Loop Road")]
loop[0] = road("primary", [(-500, -2000), (-500, -800), (-500, 10), (-500, 2000)], "National Highway")
c("a street with two ways out is not a dead end", "dead_end" not in ask(loop)[0], ask(loop)[0])
f, m = ask(town(10, access_restrictions=[{"access_type": "denied", "when": {"recognized": ["as_private"]}}]))
c("a private street is used, and said to be private", f["level"] == "road" and f["road"]["private"] is True and f["main"]["private_m"] == 500, f)
f, m = ask(town(10, road_flags=[{"values": ["is_under_construction"]}]))
c("a road still being built does not count", f["road"]["name"] == "National Highway" and f["road"]["m"] == 500, f)
f, m = ask(town(10, access_restrictions=[{"access_type": "denied", "when": {}}]))
c("a closed road does not count", f["road"]["name"] == "National Highway", f)
f, m = ask([road("residential", [(-300, 10), (0, 10), (300, 10)], "Island Street")])
c("streets with no main road joined to them are said to be cut off", "main" not in f and f["cut_off"]["km"] == 0.6, f)
f, m = ask([road("pedestrian", [(-300, 10), (0, 10), (300, 10)], "White Beach Path")])
c("a place where no car can go says so", f["level"] == "path" and f.get("no_cars") is True, f)
f, m = ask(town(10, road_surface=[{"value": "gravel"}]))
c("a rough way in is measured", f["road"]["surface"] == "rough" and f["main"]["rough_m"] == 500, f)

# ---- who can walk there ----
import numpy as np  # noqa: E402
west = town(10)
homes = [(-20 * i, 20) for i in range(1, 25)] + [(20, 220 + i) for i in range(30)]  # 24 along the street, 30 behind a river with no bridge
wall = [("river", [(-3000, 100), (3000, 100), (3000, 130), (-3000, 130)])]
south = [road("residential", [(-400, 230), (0, 230), (400, 230)], "Other Side")]
f, m = ask(west + south, wall, homes=homes, people=(np.array(homes, float), np.ones(len(homes)) * 5))
c("homes across a river with no bridge cannot walk here, however near they are", f["homes"]["walk10"] == 24 and f["homes"]["km1"] == 54 and f["walkers"]["min10"] == 120 and f["walkers"]["km1"] == 270, (f["homes"], f["walkers"]))
f, m = ask(west + south + [road("footway", [(0, 10), (0, 230)])], [], homes=homes, people=(np.array(homes, float), np.ones(len(homes)) * 5))
c("with a footbridge they can", f["homes"]["walk10"] == 54 and f["walkers"]["min10"] == 270, (f["homes"], f["walkers"]))
f, m = ask(west, people=(np.array([(500, 15), (550, 15), (-300, 15)], float), np.array([100, 50, 30.0])), town=(-500, -1500, "Bauan"))
c("the people whose way to the town centre runs past the lot are counted", f["pass"] == {"people": 150, "of": 180, "to": "town"} and f["town"]["name"] == "Bauan", (f.get("pass"), f.get("town")))

# ---- the places nearby ----
spots = [(30, 12, "Bauan Public Market", "farmers_market"), (60, 12, "San Roque Elementary School", "elementary_school"), (90, 12, "Holy Child Academy", "school"), (120, 12, "Third School", "school"), (150, 12, "Old Town Hall", "town_hall"), (1500, 12, "Far Hospital", "hospital"), (200, 12, "Lucky Bakery", "bakery")]
f, m = ask(town(10) + [road("residential", [(600, 10), (2000, 10)], "Mabini Street")], places=spots)
names = [x["name"] for x in f["near"]]
c("the places within a 10-minute walk are named, nearest first, at most two of a kind", names == ["Bauan Public Market", "San Roque Elementary School", "Holy Child Academy", "Lucky Bakery"], names)
c("each has its walk in metres and minutes", all(x["m"] <= 750 and 1 <= x["min"] <= 10 for x in f["near"]) and f["near"][0]["m"] < f["near"][1]["m"], f["near"])
c("a name that does not match its kind on the map is not used", access.kind_of("shopping_mall", "Aling Nena's House") is None and access.kind_of("hospital", "Bauan Doctors General Hospital") == "hospital" and access.kind_of("school", "Former Lipa School") is None)

ok = all(x[1] for x in checks)
print(f"[location_access] {len(checks)} checks")
for n, good, detail in checks:
    print(f"  [{'PASS' if good else 'FAIL'}] {n}" + ("" if good else "  " + detail))
print("ALL PASS" if ok else "FAILURES PRESENT")
sys.exit(0 if ok else 1)
