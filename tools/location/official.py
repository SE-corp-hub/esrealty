"""Shops that a government licence list counts better than the open map.

A drugstore cannot open without a licence of the Food and Drug Administration, and the FDA's public search
(verification.fda.gov.ph) gives every licensed one with its name and a point on the map. On 28 December 2026 it held
about 29,000 active drugstores; the open map held 9,400 pharmacies. Even where the map is full it showed 4 in 10 of the
licensed ones (Bauan: 10 of 29, Lipa: 52 of 170), so a count from the map alone called a town short of pharmacies when
it was not.

    python tools/location/official.py data/location-snapshot/official.json

asks the search for each of WORDS, keeps the drugstores with a valid licence and a believable point, and writes
[latitude, longitude, name, id] rows. Only the name of the business is kept, never its owner or its address. The search
has no "all" and answers by name, so the words are the ones drugstores are named with; the last ones added almost
nothing (17 words: 28,991; the last five: 666). The file is kept as it was when the site does not answer or returns far
fewer than before.

merge() gives loc.py and sure.py those rows for the count of pharmacies, and for nothing else: how full the map is
is still asked of the map alone. A drugstore with two licences counts once. A pharmacy of the open map that is one
of the listed ones (60 m, or 200 m and a name in common) leaves the count, so no shop counts twice; one the list does
not have stays.
"""
import datetime, hashlib, json, math, os, re, string, sys, time, urllib.parse, urllib.request
import numpy as np
from scipy.spatial import cKDTree

SEARCH = "https://verification.fda.gov.ph/api/search?q="
WORDS = ["drug", "pharmac", "botika", "botica", "farmacia", "medic", "watson", "med", "health", "care", "mart", "store", "enterprise", "trading", "corp", "inc", "shop"]
FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data", "location-snapshot", "official.json")
LISTS = {"pharmacy": ("pharmacy", "pharmacy_and_drug_store", "the FDA's list of licensed drugstores")}
SAME, NEAR, CROWD, LEAST = 0.06, 0.2, 5, 0.85  # km; rows on one point; share of the last file a new one must reach
PLAIN = {"the", "and", "of", "drug", "drugs", "drugstore", "store", "pharmacy", "pharma", "botika", "botica", "farmacia", "inc", "corp", "corporation", "co", "branch", "enterprises", "trading", "general", "merchandise"}


# ---- making the file ----
def ask(word, tries=3):
    for turn in range(tries):
        try:
            q = urllib.request.Request(SEARCH + urllib.parse.quote(word), headers={"User-Agent": "Mozilla/5.0 (compatible; data-job/1.0)", "Accept": "application/json"})
            with urllib.request.urlopen(q, timeout=180) as r: d = json.load(r)
            rows = d.get("lto_drugs") or []
            return list(rows.values()) if isinstance(rows, dict) else rows
        except Exception as e:
            if turn == tries - 1: raise
            print(f"{word}: {e}; again", file=sys.stderr); time.sleep(10 * (turn + 1))

def day(text):
    try: return datetime.datetime.strptime(str(text).strip(), "%d %B %Y").date()
    except ValueError: return None

def name(text):
    # The site sends some names with a backslash before the apostrophe.
    return re.sub(r"\s+", " ", string.capwords(str(text or "").replace("\\", "").lower())).strip()[:60]

def clean(found, today):
    """The drugstores of the search's rows that can be counted: [lat, lon, name, id], and why the others were left."""
    out, why, seen = [], {"not a drugstore": 0, "not active": 0, "licence ended": 0, "no point in the country": 0, "a point to the nearest kilometre": 0, "a point many share": 0, "licensed twice": 0}, set()
    rows = []
    for x in found:
        if x.get("PRIMARY_ACTIVITY") != "Drugstore" or x.get("LTO_NUMBER") in seen: why["not a drugstore"] += x.get("PRIMARY_ACTIVITY") != "Drugstore"; continue
        seen.add(x["LTO_NUMBER"]); end = day(x.get("LTO_VALIDITY"))
        if x.get("ESTABLISHMENT_STATUS") != "Active": why["not active"] += 1; continue
        if end and end < today: why["licence ended"] += 1; continue
        try: la, lo = float(x["LATITUDE"]), float(x["LONGITUDE"])
        except (TypeError, ValueError, KeyError): la = lo = float("nan")
        if not (4.2 < la < 21.3 and 116.5 < lo < 127.2): why["no point in the country"] += 1; continue
        if rough(la) or rough(lo): why["a point to the nearest kilometre"] += 1; continue
        rows.append((round(la, 5), round(lo, 5), name(x.get("ESTABLISHMENT_NAME")), "f" + hashlib.sha1(x["LTO_NUMBER"].encode()).hexdigest()[:7]))
    # A point that many licences share is a default (the FDA's own office holds hundreds), not where the shops stand.
    at = {}
    for r in rows: at[r[:2]] = at.get(r[:2], 0) + 1
    for r in rows:
        if at[r[:2]] > CROWD: why["a point many share"] += 1
        else: out.append(list(r))
    out = once(sorted(out)); why["licensed twice"] = len(rows) - why["a point many share"] - len(out)
    return out, why

def rough(v):
    """Written with two decimals or fewer: a kilometre or more of doubt, too much for a count within a walk."""
    return round(v, 2) == round(v, 5)

def once(rows):
    """Without the second licence of one shop: the same name within 30 m."""
    if not rows: return rows
    at = np.array([r[:2] for r in rows]); tree = cKDTree(np.c_[at[:, 0] * 111, at[:, 1] * 111 * np.cos(np.radians(at[:, 0]))])
    plain = [re.sub(r"[^a-z0-9]", "", r[2].lower()) for r in rows]
    twice = {j for i, j in tree.query_pairs(0.03) if plain[i] == plain[j]}
    return [r for i, r in enumerate(rows) if i not in twice]

def make(path):
    today = datetime.date.today(); found = []
    try:
        for w in WORDS:
            rows = ask(w); found += rows; print(f"{w}: {len(rows):,} rows", flush=True); time.sleep(2)
    except Exception as e:
        print(f"The FDA's search did not answer ({e}). The list is kept as it was."); return
    rows, why = clean(found, today); before = 0
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f: before = len(json.load(f)["kinds"]["pharmacy"])
    print(f"{len(rows):,} drugstores; left out: {why}; the file had {before:,}")
    if len(rows) < max(1000, LEAST * before): print("Far fewer than before. The list is kept as it was."); return
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"v": 1, "made": today.isoformat(), "source": "Food and Drug Administration, verification.fda.gov.ph", "kinds": {"pharmacy": rows}}, f, ensure_ascii=False, separators=(",", ":"))


# ---- using it ----
_held = {}
def held(path=None):
    path = path or FILE
    if path not in _held:
        try:
            with open(path, encoding="utf-8") as f: d = json.load(f)
        except FileNotFoundError: d = {"made": "", "kinds": {}}
        _held[path] = (d.get("made", ""), {k: (np.array([r[:2] for r in rows], dtype="float64").reshape(-1, 2), rows) for k, rows in d.get("kinds", {}).items() if k in LISTS})
    return _held[path]

def says(kind, path=None):
    """How the report names the list a count comes from, or "" when the kind has none."""
    made, kinds = held(path)
    if kind not in kinds or not made: return ""
    return LISTS[kind][2] + ", " + datetime.date.fromisoformat(made).strftime("%B %Y")

def words(text):
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 2 and w not in PLAIN}

def merge(P, of_kind, box, path=None):
    """For each kind that has a list: the places of `P` (loc.Area's rows) that leave its count, by id(), and the listed
    rows inside `box` (south, north, west, east) that join it, as rows like those of P. `of_kind(kind)` gives the rows
    of P that the map counts as that kind. P itself stays as it is: it still says how full the map is."""
    y0, y1, x0, x1 = box; out = {}
    for kind, (at, rows) in held(path)[1].items():
        inside = np.nonzero((at[:, 0] >= y0) & (at[:, 0] < y1) & (at[:, 1] >= x0) & (at[:, 1] < x1))[0]
        if not len(inside): continue
        k = math.cos(math.radians((y0 + y1) / 2)); km = lambda a: np.c_[a[:, 0] * 111, a[:, 1] * 111 * k]
        tree = cKDTree(km(at[inside])); mine = of_kind(kind); gone = set()
        for p, near in zip(mine, tree.query_ball_point(km(np.array([p[:2] for p in mine], dtype="float64").reshape(-1, 2)), NEAR) if mine else []):
            w = words(p[2])
            for i in near:
                r = rows[inside[i]]
                if math.hypot((r[0] - p[0]) * 111, (r[1] - p[1]) * 111 * k) <= SAME or w & words(r[2]): gone.add(id(p)); break
        basic, filed, _ = LISTS[kind]
        out[kind] = (gone, [(rows[i][0], rows[i][1], rows[i][2], basic, "", filed, "official", 1.0, rows[i][3]) for i in inside])
    return out


if __name__ == "__main__": make(sys.argv[1])
