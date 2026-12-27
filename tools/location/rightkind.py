"""What a shop's own name says about its trade.

The open map gives each place one category, and for small shops it is often wrong: a computer shop filed as a cafe, a
driving school as a private school, a bank's cash machine as a hospital. The name is the better witness. So a place that
the map files under a kind is not counted there when its name clearly says another trade and nothing of that kind.

SAYS lists the trades a name can tell: the words, and the kinds of loc.py's B those words speak for. An empty list is a
trade that is no business of the report (a church, a town hall, a cash machine).

The rule runs over every place around the pin, near and far, so "here" and "usual at similar places" are cleaned alike.
"""
import functools
import math
import re

FOOD = ["eatery/restaurant", "coffee shop", "milk tea/drinks", "bar/nightlife", "food stall/street food", "bakery"]
SHOP = ["sari-sari store", "convenience/minimart", "grocery/supermarket", "meat/frozen/rice", "fruit/vegetable stand"]
STAY = ["private pool/resort", "hotel/inn", "vacation rental/campsite", "events place", "dorm/apartment", "farm/agri-tourism"]
CARE = ["hospital", "medical clinic/lab"]
WHEELS = ["auto/motor repair", "auto/motor parts", "car/motorcycle dealer", "car wash", "gas station"]
BEAUTY = ["salon/barber", "spa/massage"]

SAYS = [
    (r"caf[eé]|coffee|kape|kaffe|\bteas?\b|milk ?tea|resto\b|resto ?bar|restaurant|eatery|carinderia|kainan|lomi|grill(e|er|ers|ed|s)?\b|brew|bistro|diner|pizza|burger|lechon|bulalo|goto\b|pares|ramen|samgyup|kitchen|\bdeli(s|catess\w*|cac\w*|2go)?\b|takoyaki|siomai|shawarma|ihaw|\bbar\b|pub\b|bakery|bakeshop|panaderia|cakes?\b|pastr(y|ies)|bread|donut|ice cream|milk ?shake|lugaw|panciteria|pansit|catering", FOOD),
    (r"jollibee|mc ?donald|\bmcdo\b|chowking|mang inasal|greenwich|\bkfc\b|starbucks|dunkin|bonchon|potato corner|goldilocks|red ribbon|shakey|minute burger|angel.?s burger", FOOD),
    (r"food|snack|chicken|wings", FOOD + SHOP + ["factory/manufacturing"]),
    (r"\b(inter|cyber|pc|i)?-?net ?caf[eé]|internet|pisonet|computer|printing|print ?shop|tarpaulin", ["printing/computer", "phones/electronics"]),
    (r"cell ?phone|\bcp (repair|shop)|gadget|electronics?\b", ["phones/electronics", "furniture/appliances", "printing/computer"]),
    (r"appliance|furniture|home ?(along|center|depot)", ["furniture/appliances", "phones/electronics", "hardware"]),
    (r"laundr|labada|laundromat", ["laundry"]),
    (r"water (refill|station)|refilling station|purified", ["water refilling"]),
    (r"\bgasul\b|solane|\blpg\b", ["LPG", "gas station"]),
    (r"gas(oline)? station|filling station", ["gas station", "LPG"]),
    (r"\bdental|dentist|orthodon", ["dental clinic"]),
    (r"optical|eye (clinic|care|center)|vision center", ["optical"]),
    (r"pharmacy|\bdrug( ?store)?s?\b(?! (test|treat|rehab|enforce))|botika|generika", ["pharmacy"]),
    (r"hospital|medical (center|clinic)|lying.?in|maternity|diagnostic|laborator|polyclinic|\bclinic\b|\bm\.?d\.?$", CARE + ["dental clinic", "optical", "pet shop/vet", "spa/massage"]),
    (r"\bvet(erinary|s)?\b|agri.?vet|animal (clinic|hospital)|pet ?(shop|care|store|supplies|supply|salon|groom)|grooming (center|salon)", ["pet shop/vet", "agri supply/feeds"]),
    (r"(barber|\bsalon\b|parlou?r|\bhair\b|\bhair(cut|dress|style)|nails?\b|\blash|brows?\b|beauty)", BEAUTY),
    (r"\bspa\b|massage|wellness", BEAUTY + ["gym"]),
    (r"\bgym\b|fitness|crossfit", ["gym", "sports court/field"]),
    (r"car ?wash|auto ?spa|auto ?salon|car salon|detailing", ["car wash", "auto/motor repair"]),
    (r"vulcani[sz]|auto ?(parts|supply|repair|works|electric)|motor ?(parts|shop|works|cycle|cycles)|motorcycle|talyer|tire|lubricants|batter(y|ies)|car (care|service|aircon)|\bmotors?\b|cars?\b", WHEELS),
    (r"driving (school|academy|institute|lessons?)", []),
    (r"day ?care|pre-?school|kinder|tutorial|learning (center|hub)|montessori|academy|school|colegio|college|university", ["private school", "tutorial/daycare", "dorm/apartment"]),
    (r"\bbank\b|bank$|metrobank|landbank|chinabank|\bbdo\b|\bbpi\b|\brcbc\b|pawnshop|lhuillier|palawan express|cebuana|lending|remittance|credit coop", ["bank/lending/pawnshop"]),
    (r"bus stop|terminal\b", []),
    (r"funeral|memorial|mortuary|eternal gardens?|columbar|cemetery|sementeryo|crematory|garden of prayer", ["funeral/memorial"]),
    (r"church|chapel|parish|iglesia|diocese|cathedral|shrine|ministr(y|ies)|gospel|baptist|kingdom hall", ["private school"]),
    (r"(veterinary|agriculture|agriculturist.?s|tourism) office|office of|(barangay|brgy\.?|municipal|city|provincial|town|session) ?(hall|agricultur\w*|health|government|engineer\w*|police|plaza)|department of|office of the|\b(deped|dilg|dswd|denr|comelec|bir|lto|lgu)\b", ["hospital", "medical clinic/lab"]),
    (r"covered court|basketball court|badminton|pickleball|sports complex", ["sports court/field"]),
    (r"hotel|resort|\binn\b|lodge|staycation|transient|airbnb|private pool|campsite|glamping|beach house|guest ?house|pension (house|inn)|agri.?tourism|apartelle|homestay|hostel", STAY + ["amusement/attraction", "bar/nightlife"]),
    (r"apartment|dorm(itory)?\b|boarding house|bed ?spac", ["dorm/apartment", "hotel/inn", "vacation rental/campsite"]),
    (r"subdivision|homes\b|residences|village phase|realty|real estate|lot for sale", ["subdivision/real estate office", "dorm/apartment"] + STAY),
    (r"hardware|construction supply|lumber|builders|paint center|tiles", ["hardware", "construction/contractor"]),
    (r"construction|contractor|aluminum|glass works|steel ?works", ["construction/contractor", "hardware", "factory/manufacturing"]),
    (r"plant nursery|garden (center|supply|supplies)|ornamental plants?|seedlings?|landscap", ["plant nursery/garden", "agri supply/feeds"]),
    (r"poultry supply|feeds\b|agri(cultural)? ?supply|farm supply", ["agri supply/feeds", "pet shop/vet"]),
    (r"tailor|patahian|dress ?maker|alteration|embroidery|sewing", ["tailoring/alterations", "clothing/shoes", "printing/computer"]),
    (r"boutique|apparel|\bukay|\brtw\b|clothing|shoes|footwear|garments?|(women.?s|ladies|leather) bags?|bags? (shop|store|ph\b)", ["clothing/shoes", "tailoring/alterations"]),
    (r"mini ?mart|convenience|7-?eleven|alfamart|grocery|supermarket|hypermarket|sari.?sari|variety store|bigasan|rice (store|dealer|retail)|meat ?shop|frozen|fruits?\b|vegetable", SHOP + ["food stall/street food"]),
    (r"courier|cargo|\blbc\b|j&t|express delivery|logistics|trucking", ["courier/cargo", "storage/warehouse"]),
]
SAYS = [(re.compile(w), set(k)) for w, k in SAYS]

# Words that settle it for one kind, whatever else the name says ("Pares Hub" is no minimart, "7/11 Pares Hub" is one).
OWN = {
    "grocery/supermarket": r"store\b|mart\b|merchandi[sz]", "sari-sari store": r"sari|variety", "convenience/minimart": r"7[-/ ]?(11|eleven)|select\b|store\b|mart\b",
    "farm/agri-tourism": r"farm(?!.*(church|school|lot for sale))", "events place": r"events? (place|venue|center|hall)|pavilion|function hall",
    "factory/manufacturing": r"\b(corp|inc|plant|industr\w*|technolog\w*|manufactur\w*|fabricat\w*)\b", "printing/computer": r"caf[eé]|cyber|gaming|\bprints?\b|\bnet",
    "salon/barber": r"derma|aesthetic|\bskin|brow", "spa/massage": r"derma|aesthetic|\bskin", "gym": r"sports|boxing|muay|martial|taekwondo|\bmma\b",
    "auto/motor repair": r"\bauto|motor ?shop", "funeral/memorial": r"st\.? peter|chapels\b", "hospital": r"hospital|medical (and|&)", "medical clinic/lab": r"medical|doctors?\b|diagnostic",
    "pet shop/vet": r"\bpets?\b|\bpaws?\b|\bdogs?\b", "car wash": r"wash|detail|(car|auto|vehicle).*spa", "pharmacy": r"\btgp\b|pharma|drug|generics",
    "bank/lending/pawnshop": r"\bloans?\b|financ|credit", "laundry": r"wash|kleen|clean", "courier/cargo": r"logistic|container|freight|express",
    "plant nursery/garden": r"\bplants?\b|\btrees?\b|halaman|hardin|nursery|seedling|graft|landscap|bonsai|orchid|cactus|succulent", "vacation rental/campsite": r"pool|\bcasa\b|\bcamp|view",
}
OWN = {k: re.compile(w) for k, w in OWN.items()}

# A word that many other places carry too ("Garden" in a resort, a restaurant, a cemetery) counts only where the map
# files the place under something near that trade, or under nothing.
WEAK = {"plant nursery/garden": {"", "gardener", "landscaping", "hardware_home_and_garden_store", "agriculture", "agricultural_service", "shopping", "farmers_market", "florist", "flowers_and_gifts_shop", "flowers_and_gifts_store"}}

# A cash machine or a car park of a hospital is no hospital.
NEVER = re.compile(r"\batm\b|\bparking( lot| area)?$")
GYM = re.compile(r"(driving|fitness|gym|boxing|swim\w*|dance|security|basketball|football|sports|taekwondo|martial arts|beauty|driver\w*) (and \w+ )?(academy|school|institute|training)")

@functools.lru_cache(None)
def says(name):
    """The kinds the name speaks for, or None when it tells no trade."""
    n = name.lower(); hit = [k for w, k in SAYS if w.search(n)]
    return set().union(*hit) if hit else None

def right(kind, name, filed="", by_name=False):
    """False when the name tells a trade and it is not this one. `filed` is the map's own category, and `by_name` says that
    only a word in the name put the place under this kind."""
    n = " ".join(name.lower().split())
    if NEVER.search(n): return False
    if kind in OWN and OWN[kind].search(n): return True
    if by_name and kind in WEAK and filed not in WEAK[kind]: return False
    if kind == "private school" and GYM.search(n): return False
    s = says(n); return s is None or kind in s

TOWN = lambda t: re.sub(r"\bcity( of)?\b", "", t.lower().replace("ñ", "n")).strip()

def elsewhere(places, k, provinces, far=8):
    """The places whose name ends in the name of another town, far from where the map puts them ("Autowise Cuenca Branch" in
    Bauan). It is another town when its centre is more than 8 km away and fewer than three other places of that town stand
    within some 3 km. Names that provinces, streets and barangays share (a saint, "Rizal", "Laurel") prove nothing and are
    left alone. k is the cosine of the latitude."""
    at = {}; cells = {}; provinces = {p.lower() for p in provinces}; cell = lambda p: (int(p[0] / .02), int(p[1] / .02))
    for p in places:
        t = TOWN(p[4]); at.setdefault(t, []).append(p); c = (t, *cell(p)); cells[c] = cells.get(c, 0) + 1
    mid = lambda v: sorted(v)[len(v) // 2]
    towns = {t: (mid([p[0] for p in v]), mid([p[1] for p in v])) for t, v in at.items() if len(v) >= 40 and len(t) > 3 and t not in provinces | SHARED and not SAINT.match(t)}
    if not towns: return set()
    tail = "|".join(sorted(map(re.escape, provinces | {"philippines", "branch", "area", "city"}), key=len, reverse=True))
    w = re.compile(r"(?<!near)(?:^|[ ,.(-]+)(" + "|".join(map(re.escape, sorted(towns, key=len, reverse=True))) + r")(?: city)?(?:[ ,.(-]+(?:" + tail + r"))*[ ).]*$"); out = set()
    for p in places:
        m = w.search(p[2].lower().replace("ñ", "n")); own = TOWN(p[4])
        # A name that also holds the town of its address (a bus line, a road) is left alone.
        if not m or m[1] != own and (not own or own in p[2].lower()): continue
        (la, lo), (y, x) = towns[m[1]], cell(p)
        beside = sum(cells.get((m[1], y + i, x + j), 0) for i in (-1, 0, 1) for j in (-1, 0, 1)) - (m[1] == own)
        if beside < 3 and math.hypot((p[0] - la) * 111, (p[1] - lo) * 111 * k) > far: out.add(p)
    return out

SAINT = re.compile(r"(san|santa|santo|sta|sto|los|las|general|gen|new|la|el)\b")
SHARED = {"laurel", "victoria", "magdalena", "dolores", "rosario", "magallanes", "mendez", "mabini", "concepcion", "pilar", "carmen", "burgos", "bonifacio", "roxas", "trinidad", "esperanza", "mina", "leon", "western visayas"}

def doubled(places, k, provinces, near=.25):
    """The second entry of a shop that the map lists twice: the same name within 250 m, town and "branch" at its end aside.
    The entry the map is surer of stays."""
    towns = {TOWN(p[4]) for p in places if len(TOWN(p[4])) > 3} | {p.lower() for p in provinces} | {"philippines", "branch", "city"}
    end = re.compile(r"[ ,.(@-]+(?:in |at )?(?:" + "|".join(map(re.escape, sorted(towns, key=len, reverse=True))) + r")(?: city)?[ ).]*$")
    def base(n):
        n = n.lower().replace("ñ", "n"); m = end.search(n)
        while m and m.start() > 3: n = n[:m.start()]; m = end.search(n)
        return re.sub(r"[^a-z0-9]", "", n)
    cell = near / 111; at = {}; out = set()
    for p in sorted(places, key=lambda p: (-p[7], p[8])):
        b = base(p[2]); y, x = int(p[0] / cell), int(p[1] * k / cell)
        if len(b) < 5: continue
        same = [q for i in (-1, 0, 1) for j in (-1, 0, 1) for q in at.get((b, y + i, x + j), ())]
        if any(math.hypot(p[0] - q[0], (p[1] - q[1]) * k) <= cell for q in same): out.add(p)
        else: at.setdefault((b, y, x), []).append(p)
    return out

def misplaced(places, k, provinces):
    """What leaves the list for every kind: shops of another town, and second entries."""
    out = elsewhere(places, k, provinces); return out | doubled([p for p in places if p not in out], k, provinces)
