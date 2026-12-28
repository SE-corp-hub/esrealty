# Free location snapshot for one province: a grid of about 550 m squares with the people, the
# businesses on the map, the house roofs and the land cover around each square, worked out in one
# pass. The page (js/location_report.js) reads the file at once, so a visitor sees real numbers
# for a pin without anything running on a server.
#
#   python tools/location/snapshot.py Batangas 13.94 121.16 data/location-snapshot/batangas.json
#
# It also writes the shops of the province, one small file for each 0.05 degree (folder "shops"), so the
# page can ask the customer which of the shops near the pin have closed, before they pay.
#
# The two numbers are any point inside the province (used to find its outline). Run monthly by
# .github/workflows/location-snapshot.yml. Uses the same free data as loc.py, no key.
import sys, os, json, math, datetime, collections, numpy as np, rasterio, rasterio.features, shapely, shapely.prepared, pyarrow.dataset as ds
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
sys.argv, ARGV = sys.argv[:1], sys.argv
import loc

STEP = 4          # every fourth grid cell: 0.005 degrees, about 550 m
RING_CELLS = 2    # land cover is read at half of a grid cell (about 70 m)

def province(name, lat, lon):
    b = lambda k: ds.field("bbox", k)
    rows = ds.dataset(f"{loc.rel}/theme=divisions/type=division_area/", filesystem=loc.s3).to_table(
        columns=["subtype", "names", "geometry", "is_land"],
        filter=(b("xmin") <= lon) & (b("xmax") >= lon) & (b("ymin") <= lat) & (b("ymax") >= lat) & (ds.field("country") == "PH")).to_pylist()
    pt = shapely.Point(lon, lat)
    for r in rows:
        if r["subtype"] == "county" and r["is_land"] and r["names"]["primary"] == name:
            g = shapely.from_wkb(r["geometry"])
            if g.contains(pt): return g
    raise SystemExit(f"No province outline named {name} contains {lat},{lon}")

def names(name, box):
    # Towns and barangays of the province, from the map's place-name points.
    b = lambda k: ds.field("bbox", k)
    rows = ds.dataset(f"{loc.rel}/theme=divisions/type=division/", filesystem=loc.s3).to_table(
        columns=["subtype", "names", "bbox", "hierarchies"],
        filter=(b("xmin") > box[0]) & (b("xmin") < box[2]) & (b("ymin") > box[1]) & (b("ymin") < box[3]) & (ds.field("country") == "PH")).to_pylist()
    towns, bgys = {}, {}
    for r in rows:
        h = [(x["subtype"], x["name"]) for x in (r["hierarchies"] or [[]])[0]]
        if ("county", name) not in h: continue
        after = h[h.index(("county", name)) + 1:]
        la, lo = round(r["bbox"]["ymin"], 4), round(r["bbox"]["xmin"], 4)
        if len(after) == 1 and r["subtype"] == "locality": towns[after[0][1]] = [after[0][1], la, lo]
        elif len(after) == 2: bgys.setdefault((after[1][1], after[0][1]), [after[1][1], after[0][1], la, lo])
    return sorted(towns.values()), sorted(bgys.values(), key=lambda x: (x[1], x[0]))

CUT = 0.05        # one file of shops covers this many degrees each way

def shops(A, g, folder):
    # Every shop the calculator counts, with the kinds it counts as: [id, name, latitude, longitude, kinds].
    kinds = list(loc.B); of = collections.defaultdict(list); made = {}
    for k, b in enumerate(kinds):
        for p in A.find(b): of[p[8]].append(k)
    box = shapely.prepared.prep(g.buffer(0.012)); files = collections.defaultdict(list)
    for p in A.every():
        if p[8] in of and p[2] and box.contains(shapely.Point(p[1], p[0])):
            y, x = round(p[0], 5), round(p[1], 5)
            files[f"{math.floor(y / CUT + 1e-9) * CUT:.2f}_{math.floor(x / CUT + 1e-9) * CUT:.2f}"].append([p[8], p[2][:60], y, x, of[p[8]]])
    os.makedirs(folder, exist_ok=True)
    for f in os.listdir(folder): os.remove(os.path.join(folder, f))
    for f, rows in files.items():
        with open(os.path.join(folder, f + ".json"), "w") as o: json.dump(sorted(rows), o, separators=(",", ":"), ensure_ascii=False)
    with open(os.path.join(folder, "index.json"), "w") as o:
        json.dump({"release": loc.rel.split("/")[-1], "cut": CUT, "kinds": [[b, loc.B[b][2]] for b in kinds], "files": sorted(files)}, o, separators=(",", ":"))
    print(f"{sum(map(len, files.values())):,} shops in {len(files)} files")

def main(name, lat, lon, out_path):
    g = province(name, lat, lon); x0, y0, x1, y1 = g.bounds
    half = max(x1 - x0, y1 - y0) / 2 + 0.06
    if half > 0.9: raise SystemExit("The province is too large for one pass; split it")
    loc.HALF = max(0.45, round(half + 0.005, 2))
    A = loc.Area((y0 + y1) / 2, (x0 + x1) / 2); n, S = A.n, loc.S
    print(f"{name}: grid {n} x {n}, {len(A.P)} places, map release {loc.rel.split('/')[-1]}", flush=True)
    shops(A, g, os.path.join(os.path.dirname(out_path), "shops"))
    # The visitor sees what is within a walk, 500 m and 1 km. The 3 km ring only tells how full the map is there.
    places = A.grid([p[0] for p in A.P], [p[1] for p in A.P])
    P05, P1, P3 = A.ring(A.pop, .5), A.ring(A.pop, 1), A.ring(A.pop, 3)
    B1, B3 = A.ring(places, 1).round(), A.ring(places, 3).round()
    # The province as a mask on the grid (row 0 is the south edge, as in loc.Area).
    t = rasterio.transform.from_origin(A.x0, A.y0 + n * S, S, S)
    land = rasterio.features.geometry_mask([g], (n, n), t, invert=True)[::-1]
    # The usual number of mapped places for the people within 3 km, from the province's own cells.
    L = np.log(P3 + 1); m = land & (P3 > 300)
    e = np.quantile(L[m], np.linspace(0, 1, 21)); k = [m & (L >= u) & (L <= v) for u, v in zip(e, e[1:])]
    U3 = np.interp(L, [L[q].mean() for q in k], [B3[q].mean() for q in k])
    L1 = np.log(P1 + 1); m = land & (P1 > 50)
    e = np.quantile(L1[m], np.linspace(0, 1, 21)); k = [m & (L1 >= u) & (L1 <= v) for u, v in zip(e, e[1:])]
    U1 = np.interp(L1, [L1[q].mean() for q in k], [B1[q].mean() for q in k])
    # House-size roofs within 1 km, from the building outlines' boxes (a box is a little larger than its roof).
    b = lambda q: ds.field("bbox", q)
    T = ds.dataset(f"{loc.rel}/theme=buildings/type=building/", filesystem=loc.s3).to_table(columns=["bbox"],
        filter=(b("xmin") > A.x0) & (b("xmin") < A.x0 + n * S) & (b("ymin") > A.y0) & (b("ymin") < A.y0 + n * S))
    bb = T.column("bbox").combine_chunks()
    bx0, bx1, by0, by1 = (np.asarray(bb.field(f)) for f in ("xmin", "xmax", "ymin", "ymax"))
    sqm = (bx1 - bx0) * 111e3 * A.k * (by1 - by0) * 111e3 * 0.8
    house = sqm < 150
    print(f"{len(sqm):,} buildings, {int(house.sum()):,} house-size", flush=True)
    R1 = A.ring(A.grid((by0 + by1)[house] / 2, (bx0 + bx1)[house] / 2), 1).round()
    # Land cover within 1 km (ESA WorldCover 2021), read coarse and averaged over the ring.
    tiles = {(int(la // 3 * 3), int(lo // 3 * 3)) for la in (A.y0, A.y0 + n * S) for lo in (A.x0, A.x0 + n * S)}
    if len(tiles) != 1: raise SystemExit("The province crosses a land cover tile edge; not handled yet")
    tla, tlo = tiles.pop()
    with rasterio.open(f"/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{tla:02d}E{tlo:03d}_Map.tif") as r:
        w = from_bounds(A.x0, A.y0, A.x0 + n * S, A.y0 + n * S, r.transform)
        c = r.read(1, window=w, out_shape=(n * RING_CELLS, n * RING_CELLS), resampling=Resampling.nearest, boundless=True)[::-1]
    ones = A.ring(np.ones((n, n)), 1)
    def share(code):
        f = (c == code).reshape(n, RING_CELLS, n, RING_CELLS).mean(axis=(1, 3))
        return np.clip(100 * A.ring(f, 1) / ones, 0, 100).round()
    TREES, CROPS, BUILT, GRASS = share(10), share(40), share(50), share(30)
    cells = []; strength = collections.Counter()
    for i in range(0, n, STEP):
        for j in range(0, n, STEP):
            if not land[i, j]: continue
            ratio = B3[i, j] / max(U3[i, j], 1)
            s = "weak" if (ratio < .5 or P3[i, j] < 500) else "fair" if ratio < .8 else "strong"
            strength[s] += 1
            cells.append([i // STEP, j // STEP, int(P05[i, j]), int(P1[i, j]), int(B1[i, j]), int(round(U1[i, j])), int(R1[i, j]), int(TREES[i, j]), int(CROPS[i, j]), int(BUILT[i, j]), int(GRASS[i, j]), s[0]])
    towns, bgys = names(name, (x0, y0, x1, y1))
    out = {"v": 1, "province": name, "release": loc.rel.split("/")[-1], "made": datetime.date.today().isoformat(), "population_year": 2020,
           "household_people": loc.REG["PH-40"][2] if name == "Batangas" else loc.REG[""][2],
           "lat0": round(A.y0 + S / 2, 6), "lon0": round(A.x0 + S / 2, 6), "step": S * STEP,
           "cols": ["i", "j", "p05", "p1", "b1", "u1", "roofs", "trees", "crops", "built", "grass", "s"],
           "cells": cells, "towns": towns, "barangays": bgys}
    with open(out_path, "w") as f: json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    print(f"{len(cells):,} cells ({dict(strength)}), {len(towns)} towns, {len(bgys)} barangays -> {out_path}")

if __name__ == "__main__":
    if len(ARGV) != 5: raise SystemExit(__doc__ or "usage: snapshot.py PROVINCE LAT LON OUT.json")
    main(ARGV[1], float(ARGV[2]), float(ARGV[3]), ARGV[4])
