# Three exams for the paid Location Business Report, made from a public list of places only.
#
#   python tools/location/exams/places.py places-ph.parquet      (once, a few seconds)
#   python tools/location/exams/exam.py places-ph.parquet        (about two minutes; writes scorecard.json beside this file)
#
# The report says which business a spot backs. Nobody had held that against what really happened. These exams do,
# with shops that opened and shops that were marked closed on the open place list (see places.py):
#
#   1. Which kind opened. For every place new to the list since 2022: was its kind among the three a rule would have
#      named for that spot, from what stood there before? Each kind counts equally, so food places do not decide it.
#   2. Which chain branches closed. Branches of known chains are the cleanest closing record on the list. A rule sorts
#      them by risk. In equally busy places, how often is its riskiest third marked closed, against its safest third?
#   3. Which shops closed later. Shops open at the end of 2022, sorted by what a rule knew then. Same question for
#      the closings of 2023 and 2024.
#
# Every exam scores the same rules: the report's rule as it was ("fewer of this kind than usual means room") and as it
# is now (the same, but a kind with none within 1 km comes last: none nearby is a question, not a gap), the
# lessons from the trials (its own kind and fitting neighbours nearby; closed shops and a crowded field as warnings),
# and a formula learned from the list and tested on areas it never saw, which shows how much the list can teach. That
# formula knows only the place: how busy it is, the people, closed shops and its own kind nearby, a mall beside it.
#
# What the exams cannot say: the share of shops that fail. The list misses most closings, and marks more of them
# where more people use the app. So closings are always compared inside equally busy places, and the scorecard holds
# no odds. Change the report's score only when a change does better here, and say so with the numbers.
import sys, os, json, math, datetime
import numpy as np
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
COUNTRY = os.path.join(HERE, "..", "..", "..", "data", "location-snapshot", "country.npz")

# The kinds of shop the exams know, by the last word of the list's category.
KINDS = {
    "Food place": ["Filipino Restaurant", "Fast Food Restaurant", "BBQ Joint", "Snack Place", "Burger Joint", "Pizzeria", "Asian Restaurant", "Restaurant", "Chinese Restaurant", "Japanese Restaurant", "Korean Restaurant", "Fried Chicken Joint", "Diner"],
    "Cafe": ["Café", "Coffee Shop", "Bubble Tea Shop", "Tea Room"],
    "Bakery": ["Bakery", "Dessert Shop", "Donut Shop", "Pastry Shop"],
    "Convenience store": ["Convenience Store"],
    "Salon or barber": ["Hair Salon", "Nail Salon", "Barbershop", "Salon / Barbershop"],
    "Gym": ["Gym", "Gym and Studio"],
    "Bar": ["Bar", "Pub", "Beer Garden", "Karaoke Bar", "Cocktail Bar", "Sports Bar"],
    "Laundry shop": ["Laundry Service", "Laundromat"],
    "Pharmacy": ["Pharmacy", "Drugstore"],
    "Car wash": ["Car Wash and Detail"],
    "Hardware store": ["Hardware Store", "Construction Supplies Store"],
    "Clothing store": ["Clothing Store", "Women's Store", "Men's Store", "Boutique"],
    "Spa or massage": ["Spa", "Massage Clinic"],
    "Auto repair": ["Automotive Repair Shop", "Motorcycle Repair Shop", "Tire Repair Shop"],
    "Dentist": ["Dentist"],
    "Grocery": ["Grocery Store", "Supermarket"],
}
# What can stand beside a shop, by words in the list's category.
AROUND = {
    "School": "Primary and Secondary School|Elementary School|High School|Middle School|Preschool", "College": "College and University",
    "Office": "> Office|Coworking|Business Center", "Bank": "> Bank|ATM", "Church": "Spiritual Center",
    "Clinic or hospital": "Hospital|Doctor|Medical Center|Urgent Care", "Mall": "Shopping Mall|Shopping Plaza|Department Store",
    "Market or grocery": "Grocery Store|Supermarket|Market", "Bus, jeepney or port": "Bus Station|Bus Stop|Metro Station|Rail Station|Port|Boat or Ferry|Transport Hub|Tram|Pier",
    "Homes and condos": "Residential Building|Apartment or Condo|Housing Development", "Government office": "Government Building|City Hall|Town Hall",
    "Hotel or inn": "Lodging", "Gas station": "Fuel Station", "Factory or warehouse": "Industrial|Factory|Warehouse", "Sports place": "Sports and Recreation",
}
SHOPS = ["Dining and Drinking", "Retail", "Business and Professional Services", "Health and Medicine"]
# Chains by words in the name. A chain counts in exam 2 when the list holds at least 80 of its branches and 15 of them
# are marked closed, between 1.5% and 25% of all: fewer says nothing, and more is the chain leaving the country.
CHAINS = {
    "7-Eleven": "7-eleven|7 eleven|7eleven", "Mercury Drug": "mercury drug", "Jollibee": "jollibee", "Puregold": "puregold", "Alfamart": "alfamart",
    "Andok's": "andok", "Palawan Pawnshop": "palawan pawn|palawan express", "Cebuana Lhuillier": "cebuana", "Generika": "generika",
    "The Generics Pharmacy": "generics pharmacy|^tgp", "Julie's Bakeshop": "julie's bake|julies bake", "Mang Inasal": "mang inasal", "Chowking": "chowking",
    "Angel's Burger": "angel's burger|angels burger", "Savemore": "savemore", "Watsons": "watsons", "Goldilocks": "goldilocks", "Red Ribbon": "red ribbon",
    "McDonald's": "mcdonald", "Starbucks": "starbucks", "LBC": "^lbc", "Potato Corner": "potato corner", "Dunkin": "dunkin", "Greenwich": "greenwich",
    "Shakey's": "shakey", "KFC": "^kfc", "BDO": "^bdo", "BPI": "^bpi", "Metrobank": "metrobank", "M Lhuillier": "m lhuillier|mlhuillier",
    "South Star Drug": "south star", "Bench": "^bench", "Penshoppe": "penshoppe", "National Book Store": "national book", "Max's": "^max's",
    "Yellow Cab": "yellow cab", "Pizza Hut": "pizza hut", "Burger King": "burger king", "Wendy's": "wendy's", "Tokyo Tokyo": "tokyo tokyo",
    "Krispy Kreme": "krispy kreme", "J.CO": r"j\.co|jco donut", "Bo's Coffee": "bo's coffee", "Coffee Bean": "coffee bean", "Tim Hortons": "tim hortons",
    "Family Mart": "familymart|family mart", "Lawson": "^lawson", "Mini Stop": "ministop|mini stop", "CD-R King": "cd-r king|cdr king",
    "Robinsons Supermarket": "robinsons supermarket", "Mr DIY": r"mr\.? ?d\.?i\.?y", "Handyman": "handyman", "Ace Hardware": "ace hardware",
    "Petron": "^petron", "Shell": "^shell", "Caltex": "^caltex", "Zagu": "^zagu", "Chatime": "chatime", "Gong Cha": "gong cha",
    "Macao Imperial": "macao imperial", "Infinitea": "infinitea", "Army Navy": "army navy", "Bonchon": "bonchon", "Pancake House": "pancake house",
    "Kenny Rogers": "kenny rogers",
}
# Pass marks. Exam 1: better than the best simple rule found in the trials. Exams 2 and 3: the riskiest third is marked
# closed at least twice as often as the safest third, in equally busy places.
PASS_TOP3, PASS_TIMES = 32.0, 2.0


# ---- the measures (numpy only, so tests/location_exams.py can check them) ----

def top3(scores, truth):
    """How often the true kind is among a rule's first three, in percent: for all rows, and with each kind counted equally."""
    order = np.argsort(-scores, axis=1, kind="stable")
    place = np.array([np.nonzero(order[i] == truth[i])[0][0] for i in range(len(truth))])
    hit = place < 3
    return {"all": round(100 * float(hit.mean()), 1), "each_kind_equal": round(100 * float(np.mean([hit[truth == k].mean() for k in np.unique(truth)])), 1)}

def thirds(risk, shut, group, least=60):
    """Marked closed in the safest and in the riskiest third of a rule, in percent, compared inside each group (equally
    busy places of one chain or kind) and added up by the size of the groups. A group the rule cannot split is left out."""
    safe = risky = used = 0.0
    for g in np.unique(group):
        m = group == g
        if m.sum() < least: continue
        r, y = risk[m], shut[m]
        a, b = np.quantile(r, [1 / 3, 2 / 3])
        if a == b: continue
        low, high = y[r <= a], y[r >= b]
        if len(low) < least / 3 or len(high) < least / 3: continue
        safe += low.mean() * m.sum(); risky += high.mean() * m.sum(); used += m.sum()
    if not used: return {"safest_third": None, "riskiest_third": None, "times": None, "rows": 0}
    s, r = 100 * safe / used, 100 * risky / used
    return {"safest_third": round(s, 2), "riskiest_third": round(r, 2), "times": round(r / s, 2) if s > 0 else None, "rows": int(used)}

def bands(value, within, n):
    """Each row's band of `value` (0 the lowest of n) among the rows that share its `within`."""
    out = np.zeros(len(value), dtype=int)
    for g in np.unique(within):
        m = np.nonzero(within == g)[0]
        out[m[np.argsort(value[m], kind="stable")]] = np.arange(len(m)) * n // max(len(m), 1)
    return out

def rank01(v):
    """The place of each value among all, from 0 to 1 (ties share the middle)."""
    order = np.argsort(v, kind="stable"); r = np.empty(len(v)); r[order] = np.arange(len(v))
    for x in np.unique(v):
        m = v == x
        if m.sum() > 1: r[m] = r[m].mean()
    return r / max(len(v) - 1, 1)

def passed(result, kind):
    if kind == "top3": return bool(result["each_kind_equal"] > PASS_TOP3)
    return bool(result["times"] is not None and result["times"] >= PASS_TIMES)


# ---- the list ----

class Places:
    """The open place list as arrays: where each place is (km), whether and when it was marked closed, the year the list
    first saw it, its kind among KINDS (-1 for none), and what it is among AROUND. `people` is how many live within 1 km,
    from the report's own country file (not a number where no dot of that file is within 400 m)."""
    def __init__(s, path):
        import pandas as pd, pyarrow.parquet as pq
        t = pq.read_table(path).to_pandas()
        t = t[t.latitude.between(4.5, 21.2) & t.longitude.between(116.9, 126.8)].reset_index(drop=True)
        labels = [list(x) if x is not None else [] for x in t.fsq_category_labels]
        full = pd.Series([" | ".join(x) for x in labels])
        last = np.array([x[0].split(" > ")[-1] if x else "" for x in labels]); top = np.array([x[0].split(" > ")[0] if x else "" for x in labels])
        s.xy = km(t.latitude.values, t.longitude.values)
        s.closed = t.date_closed.notna().values
        s.made = pd.to_datetime(t.date_created, errors="coerce").dt.year.fillna(0).values.astype(int)
        s.shut = pd.to_datetime(t.date_closed, errors="coerce").dt.year.fillna(0).values.astype(int)
        s.shop = np.isin(top, SHOPS)
        s.kind = np.full(len(t), -1)
        for i, words in enumerate(KINDS.values()): s.kind[np.isin(last, words)] = i
        s.around = {g: full.str.contains(p, regex=True).values for g, p in AROUND.items()}
        s.name = t.name.str.lower().fillna("")
        with np.load(COUNTRY, allow_pickle=True) as z:
            dots = km(z["lat0"] + (z["row"] + .5) * z["step"], z["lon0"] + (z["col"] + .5) * z["step"]); people = np.exp(z["p1"] / 4000) - 1
        d, i = cKDTree(dots).query(s.xy)
        s.people = np.where(d < .4, people[i], np.nan)

def km(lat, lon):
    return np.c_[np.asarray(lat) * 111.0, np.asarray(lon) * 111.0 * math.cos(math.radians(12.5))]

def within(points, at, r):
    return cKDTree(points).query_ball_point(at, r, return_length=True, workers=-1) if len(points) else np.zeros(len(at), dtype=int)

def area(xy):
    """Squares of 25 km: a formula is tested on squares it did not learn from."""
    return (np.round(xy[:, 0] / 25) * 1000 + np.round(xy[:, 1] / 25)).astype(int)

def learned(X, y, groups):
    """What a formula learned from the list says of rows in areas it never saw: the chance of y for each row."""
    from sklearn.ensemble import HistGradientBoostingClassifier
    from sklearn.model_selection import GroupKFold
    out = np.zeros(len(y))
    for a, t in GroupKFold(5).split(X, y, groups):
        out[t] = HistGradientBoostingClassifier(max_depth=3, max_iter=80, learning_rate=.06, min_samples_leaf=50, random_state=0).fit(X[a], y[a]).predict_proba(X[t])[:, 1]
    return out

def usual_by_people(people, counts):
    """The usual number of a kind for a place with this many people: a curve through the spots of older shops."""
    ok = ~np.isnan(people)
    fit = np.polyfit(np.log1p(people[ok]), np.log1p(counts[ok]), 2)
    return lambda p: np.expm1(np.polyval(fit, np.log1p(np.where(np.isnan(p), np.nanmedian(people), p))))


# ---- exam 1: which kind opened ----

def exam_opened(L, rng):
    nk = len(KINDS)
    before = (L.made <= 2021) & (~L.closed | (L.shut >= 2022))
    new = np.nonzero((L.made >= 2022) & (L.kind >= 0))[0]; truth, at = L.kind[new], L.xy[new]
    of_kind = [L.xy[before & (L.kind == k)] for k in range(nk)]; of_group = [L.xy[before & m] for m in L.around.values()]
    near = lambda p, sets, r: np.c_[[within(x, p, r) for x in sets]].T
    c1, c2, g2 = near(at, of_kind, 1.0), near(at, of_kind, .2), near(at, of_group, .2)
    # The spots of older shops say what is usual. A shop does not count itself.
    old = np.nonzero(before & L.shop)[0]; ref = rng.choice(old, min(40000, len(old)), replace=False)
    own = lambda rows: np.eye(nk, dtype=int)[np.where(L.kind[rows] >= 0, L.kind[rows], 0)] * (L.kind[rows] >= 0)[:, None]
    mine = lambda rows: np.c_[[m[rows] for m in L.around.values()]].T.astype(int)
    r1, r2, rg = near(L.xy[ref], of_kind, 1.0) - own(ref), near(L.xy[ref], of_kind, .2) - own(ref), near(L.xy[ref], of_group, .2) - mine(ref)

    freq = np.bincount(L.kind[before & (L.kind >= 0)], minlength=nk) / (before & (L.kind >= 0)).sum()
    usual = np.c_[[usual_by_people(L.people[ref], r1[:, k])(L.people[new]) for k in range(nk)]].T
    room = (usual - c1) / (usual + 1)                      # the report's rule: fewer than usual means room
    proof = np.where(c1 > 0, room, room.min() - 1)         # the report's rule now: a kind with none within 1 km comes last
    next_door = np.log1p(c2) - np.log1p(r2.mean(0))        # more of its own kind next door than at an average shop

    # The lessons as one rule: what stands within 200 m of the older shops of each kind (its own kind, the other kinds,
    # schools, markets, gas stations and so on), against what stands near any shop.
    known = np.nonzero(before & (L.kind >= 0))[0]
    if len(known) > 150000: known = rng.choice(known, 150000, replace=False)
    seen = np.c_[near(L.xy[known], of_kind, .2) - own(known), near(L.xy[known], of_group, .2) - mine(known)] > 0
    here, anywhere = np.c_[c2, g2] > 0, (np.c_[r2, rg] > 0).mean(0).clip(.001, .999)
    fits = np.zeros((len(new), nk))
    for k in range(nk):
        p = ((seen[L.kind[known] == k].sum(0) + 1) / ((L.kind[known] == k).sum() + 2)).clip(.001, .999)
        fits[:, k] = np.where(here, np.log(p / anywhere), np.log((1 - p) / (1 - anywhere))).sum(1)

    X = np.c_[np.log1p(c2), np.log1p(c1), np.log1p(g2), np.log1p(within(L.xy[before & L.shop], at, .5)), np.log1p(np.nan_to_num(L.people[new], nan=np.nanmedian(L.people)))]
    from sklearn.ensemble import HistGradientBoostingClassifier
    from sklearn.model_selection import GroupKFold
    chance = np.zeros((len(new), nk))
    for a, t in GroupKFold(4).split(X, truth, area(at)):
        m = HistGradientBoostingClassifier(max_depth=4, learning_rate=.1, max_iter=60, min_samples_leaf=40, random_state=0).fit(X[a], truth[a])
        chance[np.ix_(t, m.classes_)] = m.predict_proba(X[t])
    rules = {
        "blind": top3(np.tile(freq, (len(new), 1)), truth),
        "report": top3(room, truth),
        "report_now": top3(proof, truth),
        "next_door": top3(next_door, truth),
        "lessons": top3(fits, truth),
        "learned": top3(chance / freq[None, :], truth),
    }
    # How many of the new places opened where their own kind already stood, in percent.
    had = lambda c: round(100 * float((c[np.arange(len(new)), truth] > 0).mean()), 1)
    return {"asks": "Was the kind that opened among a rule's first three for that spot? Percent, each kind counted equally.",
            "new_places": int(len(new)), "kinds": nk, "pass_mark": "above %g%%" % PASS_TOP3, "rules": rules,
            "own_kind_already_within": {"200 m": had(c2), "500 m": had(near(at, of_kind, .5)), "1 km": had(c1)},
            "passed": {r: passed(v, "top3") for r, v in rules.items()}}


# ---- exam 2: which chain branches closed ----

def exam_chains(L, rng):
    chain = np.full(len(L.xy), -1); names = list(CHAINS)
    for i, words in enumerate(CHAINS.values()):
        m = L.name.str.contains(words, regex=True).values
        chain[m & (chain < 0)] = i
    keep = []
    for i in range(len(names)):
        n, k = (chain == i).sum(), ((chain == i) & L.closed).sum()
        if n >= 80 and k >= 15 and 1.5 <= 100 * k / n <= 25: keep.append(i)
    rows = np.nonzero(np.isin(chain, keep) & (L.made <= 2021) & ~np.isnan(L.people))[0]
    at, shut, ch = L.xy[rows], L.closed[rows], chain[rows]
    busy = within(L.xy[L.shop], at, .5)
    closed_near = (within(L.xy[L.shop & L.closed], at, .5) - shut) / np.maximum(busy, 5)
    same_chain, same_kind, n1, usual = np.zeros(len(rows)), np.zeros(len(rows)), np.zeros(len(rows)), np.full(len(rows), np.nan)
    for i in keep:
        m = ch == i; same_chain[m] = within(L.xy[chain == i], at[m], .5) - 1
    ref = rng.choice(np.nonzero(L.shop)[0], 40000, replace=False)
    for k in np.unique(L.kind[rows]):
        if k < 0: continue
        m = L.kind[rows] == k; pts = L.xy[L.kind == k]
        same_kind[m] = within(pts, at[m], .3) - 1; n1[m] = within(pts, at[m], 1.0) - 1
        usual[m] = usual_by_people(L.people[ref], within(pts, L.xy[ref], 1.0) - (L.kind[ref] == k))(L.people[rows][m])
    has_kind = L.kind[rows] >= 0
    room = np.where(has_kind, (usual - n1) / (usual + 1), np.nan)
    proof = np.where(n1 > 0, room, np.nanmin(room) - 1)    # the report's rule now: none of its kind within 1 km is no room
    group = ch * 10 + bands(busy, ch, 5)                   # equally busy branches of one chain
    lessons = (rank01(closed_near) + rank01(same_chain) + rank01(same_kind)) / 3
    base = np.array([shut[ch == c].mean() for c in ch]); people = np.log1p(L.people[rows]); mall = within(L.xy[L.around["Mall"]], at, .15) > 0
    all_signs = learned(np.c_[base, busy, people, closed_near, same_chain, same_kind, mall], shut, area(at))
    busy_only = learned(np.c_[base, busy, people], shut, area(at))
    rules = {
        "report": thirds(-room[has_kind], shut[has_kind], group[has_kind]),
        "report_now": thirds(-proof[has_kind], shut[has_kind], group[has_kind]),
        "closed_nearby": thirds(closed_near, shut, group),
        "crowded": thirds(same_kind[has_kind], shut[has_kind], group[has_kind]),
        "lessons": thirds(lessons, shut, group),
        "learned": thirds(all_signs, shut, group),
    }
    return {"asks": "In equally busy places of the same chain: marked closed in the riskiest third of a rule against its safest third, in percent.",
            "chains": [names[i] for i in keep], "branches": int(len(rows)), "marked_closed": int(shut.sum()), "pass_mark": "at least %g times" % PASS_TIMES, "rules": rules,
            "passed": {r: passed(v, "times") for r, v in rules.items()},
            "not_held_equal": {"busy_places_alone": fifths(busy_only, shut), "all_signs": fifths(all_signs, shut)}}

def fifths(chance, shut):
    """Marked closed in the safest and the riskiest fifth of a formula, without holding busyness equal. Busy places are
    watched more, so this flatters any formula that knows how busy a place is."""
    order = np.argsort(chance, kind="stable"); q = len(order) // 5
    return {"safest_fifth": round(100 * float(shut[order[:q]].mean()), 2), "riskiest_fifth": round(100 * float(shut[order[-q:]].mean()), 2)}


# ---- exam 3: which shops closed later ----

def exam_later(L, rng):
    then = L.made <= 2022
    rows = np.nonzero(then & (L.kind >= 0) & (~L.closed | (L.shut >= 2023)) & ~np.isnan(L.people))[0]
    at, kind, shut = L.xy[rows], L.kind[rows], L.closed[rows] & (L.shut[rows] >= 2023)
    busy = within(L.xy[then & L.shop], at, .5)
    closed_near = within(L.xy[L.shop & L.closed & (L.shut <= 2022)], at, .5) / np.maximum(busy, 5)
    ref = rng.choice(np.nonzero(then & L.shop)[0], 40000, replace=False)
    same_kind, n1, usual = np.zeros(len(rows)), np.zeros(len(rows)), np.zeros(len(rows))
    for k in np.unique(kind):
        m = kind == k; pts = L.xy[then & (L.kind == k)]
        same_kind[m] = within(pts, at[m], .3) - 1; n1[m] = within(pts, at[m], 1.0) - 1
        usual[m] = usual_by_people(L.people[ref], within(pts, L.xy[ref], 1.0) - (L.kind[ref] == k))(L.people[rows][m])
    room = (usual - n1) / (usual + 1)
    proof = np.where(n1 > 0, room, room.min() - 1)         # the report's rule now: none of its kind within 1 km is no room
    # Convenience stores are left out of the sum: most of their closings are one chain leaving the country.
    names = list(KINDS); fair = kind != names.index("Convenience store")
    group = kind * 100 + bands(busy, kind, 10)
    lessons = (rank01(closed_near) + rank01(same_kind)) / 2
    base = np.array([shut[kind == k].mean() for k in range(len(names))])[kind]; people = np.log1p(L.people[rows]); mall = within(L.xy[L.around["Mall"]], at, .15) > 0
    pick = np.nonzero(fair)[0]
    if len(pick) > 200000: pick = np.sort(rng.choice(pick, 200000, replace=False))
    all_signs = learned(np.c_[base, busy, people, closed_near, same_kind, mall][pick], shut[pick], area(at[pick]))
    busy_only = learned(np.c_[base, busy, people][pick], shut[pick], area(at[pick]))
    rules = {
        "report": thirds(-room[fair], shut[fair], group[fair]),
        "report_now": thirds(-proof[fair], shut[fair], group[fair]),
        "closed_nearby": thirds(closed_near[fair], shut[fair], group[fair]),
        "crowded": thirds(same_kind[fair], shut[fair], group[fair]),
        "lessons": thirds(lessons[fair], shut[fair], group[fair]),
        "learned": thirds(all_signs, shut[pick], group[pick]),
    }
    by_kind = {names[k]: {"shops": int((kind == k).sum()), "marked_closed": int(shut[kind == k].sum())} for k in range(len(names))}
    return {"asks": "Shops open at the end of 2022, in equally busy places of the same kind: marked closed in 2023 and 2024 in the riskiest third of a rule against its safest third, in percent.",
            "shops": int(fair.sum()), "marked_closed": int(shut[fair].sum()), "left_out": "Convenience store", "pass_mark": "at least %g times" % PASS_TIMES, "rules": rules,
            "passed": {r: passed(v, "times") for r, v in rules.items()}, "by_kind": by_kind,
            "not_held_equal": {"busy_places_alone": fifths(busy_only, shut[pick]), "all_signs": fifths(all_signs, shut[pick])}}


RULES = {"blind": "Always the commonest kinds", "report": "The report's rule before the change", "report_now": "The report's rule now: none nearby comes last", "next_door": "Its own kind already next door",
         "closed_nearby": "Closed shops nearby", "crowded": "Many of its own kind within 300 m", "lessons": "The lessons together", "learned": "A formula learned from the list"}

def show(card):
    for key, title in (("opened", "1. Which kind opened"), ("chains", "2. Which chain branches closed"), ("later", "3. Which shops closed later")):
        e = card[key]; print("\n" + title + " (pass mark: " + e["pass_mark"] + ")")
        for r, v in e["rules"].items():
            line = "%5.1f%%" % v["each_kind_equal"] if "each_kind_equal" in v else ("  could not be split" if v["times"] is None and v["safest_third"] is None else "%5.2f%% against %5.2f%%, %s times" % (v["safest_third"], v["riskiest_third"], v["times"]))
            print("  %-48s %s  %s" % (RULES[r], line, "PASS" if e["passed"][r] else ""))

def main(path):
    L, rng = Places(path), np.random.default_rng(0)
    card = {"made": datetime.date.today().isoformat(), "list": "Foursquare OS Places, November 2024 (Apache 2.0)", "places": int(len(L.xy)),
            "note": "Closings are what app users marked. Most are missed and busy places are watched more. These are comparisons, never odds.",
            "opened": exam_opened(L, rng), "chains": exam_chains(L, rng), "later": exam_later(L, rng)}
    with open(os.path.join(HERE, "scorecard.json"), "w") as f: json.dump(card, f, indent=1); f.write("\n")
    show(card)
    return card

if __name__ == "__main__":
    if len(sys.argv) != 2: raise SystemExit("python tools/location/exams/exam.py places-ph.parquet")
    main(sys.argv[1])
