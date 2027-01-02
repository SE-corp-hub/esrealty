# Location calculator for the paid Location Business Report (js/location_report.js) and the free
# snapshot (tools/location/snapshot.py). A copy of the tested calculator in the saved skill
# "location-business-finder", plus the `data` command, which prints the figures as one JSON record
# with the roof check and the four refund rules.
#
#   python loc.py site LAT LON [grow=1.08]     people, spending, rivals and gaps as text
#   python loc.py near LAT LON                 land cover, slope, buildings, roads, neighbours as text
#   python loc.py data LAT LON [grow=] [census=TOWN_COUNT]   the same figures as JSON, for a report
#   python loc.py full LAT LON [grow=] [census=TOWN_COUNT]   `data` plus the facts of `near`, the satellite
#                                              photo, the maps and the traffic (scene.py), as JSON
#   python loc.py types|scan|rivals|lots ...   see the skill
#
# Needs: numpy scipy rasterio shapely pyarrow (pip install -r tools/location/requirements.txt).
# Free data, no key: Overture Maps, Meta HRSL population, ESA WorldCover, elevation tiles.
import sys, re, math, os, json, time, collections, numpy as np, rasterio, rasterio.features, shapely, shapely.ops, pyarrow.dataset as ds, pyarrow.fs as fs
from rasterio.windows import from_bounds
from scipy.signal import fftconvolve
from listed import listed  # leaves out the shops Facebook has stopped listing: listed.py beside this file
from country import Country,COUNTRY,TOLS  # the similar places of the whole country: country.py
from rightkind import misplaced,right  # leaves out what the shop's own name says is another trade, another town or listed twice: rightkind.py
import official  # drugstores come from the FDA's licence list as well: official.py
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR")
POP="/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/hrsl-cogs/hrsl_general/hrsl_general-latest.vrt"
# business: (map categories, words in the name, km its customers come from, spending group, kind)
# The report is for micro businesses, 9 in 10 of all businesses in the country (DTI, 2023), and their buyers come
# on foot or by a short tricycle ride. So nothing here reaches beyond 1 km, and what a house needs every day
# reaches less: in Metro Manila three in four walks are 680 m or shorter (Tolentino and Sigua, 2022).
# kind: N neighbourhood daily need, C town-centre shop or service, D destination people travel to, H roadside (passing traffic), B sells to businesses, L needs land
B={
"sari-sari store":("","sari.?sari|variety store",.3,"groceries","N"),
"convenience/minimart":("convenience_store","7-?eleven|alfamart|uncle john|dali|o!? ?save|mini ?mart",.5,"groceries","N"),
"food stall/street food":("food_stand food_truck_stand street_vendor","street ?food|food ?(stall|cart|kiosk|stand)|fish ?ball|siomai|kwek|isaw|ihaw|turon|lechon manok|shawarma|takoyaki|siopao",.3,"eating out","N"),
"fruit/vegetable stand":("produce_store","fruit ?(stand|store|stall|dealer)|fruits|vegetable|gulay|prutas",.5,"groceries","N"),
"grocery/supermarket":("grocery_store warehouse_club_store","grocery|supermarket|savemore|puregold|hypermarket",1,"groceries","C"),
"meat/frozen/rice":("butcher_shop wholesaler produce_store","meat ?shop|frozen|bigasan|rice (store|dealer|retail)",.5,"groceries","N"),
"water refilling":("bottled_water_company","water (refill|station)|refilling station|purified (drinking )?water",.5,"groceries","N"),
"bakery":("bakery","bakery|bakeshop|panaderia|bakeshoppe",.5,"groceries","N"),
"LPG":("","lpg|gasul|solane",1,"","N"),
"laundry":("laundry_service","laundr|labada",1,"personal care","N"),
"pharmacy":("pharmacy_and_drug_store","pharmacy|botika|drugstore",1,"health","N"),
"salon/barber":("beauty_salon barber hair_salon nail_salon","salon|barber",.5,"personal care","N"),
"printing/computer":("printing_service internet_cafe it_service_and_computer_repair","printing|internet caf|pisonet|computer shop",.5,"phone+internet","N"),
"tutorial/daycare":("tutoring_service preschool day_care_preschool","tutorial|daycare|day care|learning center",1,"education","N"),
"dorm/apartment":("condominium service_apartment","dorm|bed ?space|boarding house|apartment|apartelle",1,"housing+utilities","N"),
"eatery/restaurant":("restaurant fast_food_restaurant food_truck_stand diner","eatery|carinderia|lomi|grill",.5,"eating out","C"),
"coffee shop":("coffee_shop cafe","coffee|kape",1,"eating out","C"),
"milk tea/drinks":("non_alcoholic_beverage_venue smoothie_juice_bar","milk ?tea|boba",.5,"eating out","C"),
"bar/nightlife":("bar lounge",r"resto ?bar|\bktv\b|videoke|karaoke",1,"alcohol+tobacco","C"),
"tailoring/alterations":("sewing_and_alterations","tailor|patahian|modista|dress ?maker|alteration",1,"clothing","N"),
"clothing/shoes":("clothing_store shoe_store womens_clothing_store fashion_accessories_store",r"\bukay|boutique|apparel|\brtw\b",1,"clothing","C"),
"phones/electronics":("electronics_store","cellphone|gadget",1,"phone+internet","C"),
"furniture/appliances":("furniture_store appliance_store home_goods_store","furniture|appliance",1,"durables","C"),
"hardware":("hardware_store building_supply_store home_improvement_store","hardware|construction supply",1,"house upkeep","C"),
"bank/lending/pawnshop":("bank_or_credit_union money_transfer_service installment_loans pawn_shop","pawnshop|lending|palawan|cebuana|lhuillier|remit",1,"","C"),
"courier/cargo":("b2b_transportation_and_storage_service",r"j&t|\blbc\b|flash express|ninja ?van|courier|cargo",1,"","C"),
"dental clinic":("dental_clinic","dental",1,"health","C"),
"medical clinic/lab":("primary_care_or_general_clinic outpatient_care_facility diagnostics_imaging_or_lab_service pediatric_clinic reproductive_perinatal_and_womens_care","diagnostic|medical clinic|lying.?in",1,"health","C"),
"optical":("vision_or_eye_care_clinic eyewear_store","optical|eye clinic",1,"health","C"),
"gym":("gym",r"\bgym\b|fitness",1,"recreation","C"),
"spa/massage":("wellness_service",r"\bspa\b|massage",1,"personal care","C"),
"pet shop/vet":("animal_and_pet_store veterinarian pet_groomer",r"\bvet|animal clinic|pet shop|grooming",1,"recreation","C"),
"private school":("private_school religious_school","academy|montessori",1,"education","C"),
"car/motorcycle dealer":("auto_dealer vehicle_dealer","motortrade|motorcentral",1,"transport","C"),
"gas station":("gas_station fueling_station","petron|shell|caltex|seaoil|phoenix",1,"transport","H"),
"car wash":("car_wash auto_detailing",r"car ?wash|auto ?spa",1,"transport","H"),
"auto/motor repair":("automotive_repair tire_dealer_and_repair motorcycle_repair auto_body_shop","vulcaniz|auto repair|talyer|motor ?shop",1,"transport","H"),
"auto/motor parts":("vehicle_parts_store","auto ?(parts|supply)|motor ?parts",1,"transport","H"),
"private pool/resort":("resort swimming_pool","resort|private pool",1,"hotels+resorts","D"),
"hotel/inn":("hotel inn bed_and_breakfast",r"hotel|\binn\b|pension",1,"hotels+resorts","D"),
"vacation rental/campsite":("private_lodging campground","airbnb|staycation|glamping|camp ?site",1,"hotels+resorts","D"),
"events place":("event_venue","events? (place|venue|center|hall)|pavilion|function hall",1,"recreation","D"),
"sports court/field":("sport_court sport_or_fitness_facility","covered court|badminton|pickleball|futsal",1,"recreation","D"),
"amusement/attraction":("amusement_park water_park",r"theme park|playground|kiddie|\bzoo\b",1,"recreation","D"),
"hospital":("hospital","hospital|medical center",1,"health","D"),
"funeral/memorial":("funeral_service","funeral|memorial (park|garden)",1,"","D"),
"farm/agri-tourism":("farm",r"\bfarm\b",1,"recreation","L"),
"plant nursery/garden":("nursery_and_gardening_store","garden|plant nursery",1,"","L"),
"storage/warehouse":("storage_facility warehouse","self.storage|warehouse|bodega",1,"","B"),
"agri supply/feeds":("agricultural_service","agri|feeds|poultry supply",1,"","B"),
"factory/manufacturing":("manufacturer","manufacturing|fabrication",1,"","B"),
"construction/contractor":("building_or_construction_service contractor","construction|builders|contractor",1,"","B"),
"subdivision/real estate office":("real_estate_service","realty|real estate|subdivision",1,"","B"),
}
# Kinds that are rarely a micro business (up to P3 million in assets, land not counted, and at most 9 workers), or whose
# buyers travel from far away. They are counted when a customer asks for one, but never put forward.
BIGGER={"private school","car/motorcycle dealer","gas station","private pool/resort","hotel/inn","vacation rental/campsite","events place","sports court/field","amusement/attraction","hospital","funeral/memorial","farm/agri-tourism","storage/warehouse","factory/manufacturing","construction/contractor","subdivision/real estate office"}
KIND={"N":"neighbourhood","C":"town centre","D":"destination","H":"roadside","B":"business buyers","L":"land-based","":"-"}
GEN={"schools":"elementary_school high_school middle_school college_university place_of_learning","hospitals":"hospital","government offices":"government_office","churches":"christian_place_of_worship place_of_worship","factories":"manufacturer industrial_facility_or_service","markets/malls":"farmers_market market shopping_mall department_store","banks":"bank_or_credit_union","hotels/resorts":"hotel resort","transport":"public_transit_facility_or_service"}
# PSA FIES 2023 family spending a year by region (pesos) and 2020 census people per household
REG={"PH-00":("NCR",385050,3.8),"PH-15":("CAR",247860,4.1),"PH-01":("Ilocos",232440,4.1),"PH-02":("Cagayan Valley",214000,4.1),"PH-03":("Central Luzon",298700,4.1),"PH-40":("Calabarzon",310320,4.0),"PH-41":("Mimaropa",189770,4.1),"PH-05":("Bicol",202620,4.4),"PH-06":("Western Visayas",229740,4.1),"PH-07":("Central Visayas",218030,4.1),"PH-08":("Eastern Visayas",199910,4.2),"PH-09":("Zamboanga Peninsula",200930,4.3),"PH-10":("Northern Mindanao",202580,4.2),"PH-11":("Davao",204330,3.9),"PH-12":("Soccsksargen",202340,4.1),"PH-13":("Caraga",213120,4.2),"PH-14":("BARMM",168910,5.9),"NIR":("Negros Island",203840,4.1),"":("Philippines average",258050,4.1)}
# national share of family spending by group (PSA FIES 2023)
SPEND={"groceries":.3534,"eating out":.0557,"housing+utilities":.2294,"transport":.0678,"personal care":.037,"phone+internet":.0338,"education":.033,"health":.0296,"house upkeep":.0258,"durables":.0206,"clothing":.0193,"alcohol+tobacco":.0142,"recreation":.0084,"hotels+resorts":.0009}
# Maps miss nearly all sari-sari stores. The country has about 1.3 million of them (Packworks, 2025) for 112.7 million
# people (census, 2024): one for about every 87 people.
ONE_FOR=87
# Maps miss nearly all LPG shops too. In 11 towns of Batangas the energy department listed 198 licensed retail outlets
# (31 March 2025) where the open map of December 2026 showed 4. Until that list can be read whole, the report says of
# these kinds that the map cannot count them, in every area.
MISSED={"LPG"}
S=0.00125; HALF=0.45  # a grid square is about 140 m: small enough to tell 300 m from 500 m
GROW=float(next((x[5:] for x in sys.argv if x.startswith("grow=")),1)); CENSUS=float(next((x[7:] for x in sys.argv if x.startswith("census=")),0)); sys.argv=[x for x in sys.argv if not x.startswith(("grow=","census="))]
AUTO=len(sys.argv)>1 and sys.argv[1]=="data"
FULL=len(sys.argv)>1 and sys.argv[1]=="full"  # `full` is `data` plus the facts of `near`, for the quick report
s3=fs.S3FileSystem(anonymous=True,region="us-west-2")
rel=sorted(f.path for f in s3.get_file_info(fs.FileSelector("overturemaps-us-west-2/release")))[-1]
SETS={}  # one opened dataset a theme: the first question to it reads the index of every file (20 s for buildings), later ones do not
def table(theme,cols,lat,lon,h,least=0):
    # least: only shapes at least this many degrees wide and tall (large roofs)
    # Everything that touches the window, so a long road or a lake that starts outside it is not missed.
    b=lambda k:ds.field("bbox",k); f=(b("xmin")<lon+h)&(b("xmax")>lon-h)&(b("ymin")<lat+h)&(b("ymax")>lat-h)
    if least: f=f&(b("xmax")-b("xmin")>least)&(b("ymax")-b("ymin")>least)
    if theme not in SETS: SETS[theme]=ds.dataset(f"{rel}/{theme}/",filesystem=s3)
    return SETS[theme].to_table(columns=cols,filter=f)
def over(theme,cols,lat,lon,h,least=0): return [latin(r) for r in table(theme,cols,lat,lon,h,least).to_pylist()] if "names" in cols else table(theme,cols,lat,lon,h,least).to_pylist()
def latin(r):
    # A few names on the map are in another alphabet only (Taal park is in Amharic). Then the English or Filipino name, or none.
    n=r.get("names") or {}; p=n.get("primary") or ""
    if p and not re.search("[A-Za-z0-9]",p): c=dict(n.get("common") or []); n["primary"]=c.get("en") or c.get("fil") or c.get("tl") or ""
    return r
def place(lat,lon):
    # barangay, town, province and region of a pin, the region's spending figures and the town's outline
    b=lambda k:ds.field("bbox",k); pt=shapely.Point(lon,lat); o=collections.defaultdict(list); code=""
    try:
        for r in ds.dataset(f"{rel}/theme=divisions/type=division_area/",filesystem=s3).to_table(columns=["subtype","names","region","geometry","is_land"],filter=(b("xmin")<=lon)&(b("xmax")>=lon)&(b("ymin")<=lat)&(b("ymax")>=lat)&(ds.field("country")=="PH")).to_pylist():
            g=shapely.from_wkb(r["geometry"])
            if r["is_land"] and r["subtype"]!="country" and g.contains(pt): o[r["subtype"]].append((g.area,r["names"]["primary"],g)); code=r["region"] or code
    except Exception as e: print("place lookup failed:",e)
    loc=sorted(o["locality"]); town=loc[-1] if loc and loc[-1][0]>.00012 else None; small=sorted(o["microhood"]+o["neighborhood"]+loc[:-1 if town else None])
    if not town and o["county"]:
        # Some towns have no outline on the map. Then the nearest town centre within 15 km names the place; it has no shape, so no town count.
        try:
            h=.2; T=[]
            for r in ds.dataset(f"{rel}/theme=divisions/type=division/",filesystem=s3).to_table(columns=["subtype","class","names","geometry"],filter=(b("xmin")>lon-h)&(b("xmin")<lon+h)&(b("ymin")>lat-h)&(b("ymin")<lat+h)&(ds.field("country")=="PH")).to_pylist():
                if r["subtype"]=="locality" and r["class"] in ("town","city"): g=shapely.from_wkb(r["geometry"]); T.append((math.hypot((g.y-lat)*111,(g.x-lon)*111*math.cos(math.radians(lat))),r["names"]["primary"]))
            if T and min(T)[0]<=15: town=(0,min(T)[1],None)
        except Exception as e: print("town centre lookup failed:",e)
    prov=o["county"][0][1] if o["county"] else (town[1] if town else "?")
    if o["region"] and "Negros" in o["region"][0][1]: code="NIR"
    return (small[0][1] if small else "?"),town,prov,REG.get(code,REG[""])
def townpop(g):
    with rasterio.open(POP) as r:
        w=from_bounds(*g.bounds,r.transform); a=r.read(1,window=w); t=r.window_transform(w)
    return float(np.where((a>0)&rasterio.features.geometry_mask([g],a.shape,t,invert=True),a,0).sum())
def census():
    # The 2020 and 2024 census count of every city and town (towns.csv, from the PSA's PSGC list).
    import csv
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"towns.csv"),encoding="utf-8") as f: return list(csv.DictReader(f))
def plain(n):
    n=re.sub(r"\(.*?\)","",n.lower().replace("ñ","n")); return " ".join(w for w in re.sub(r"[^a-z]"," ",n).split() if w not in ("city","of","municipality","science"))
def town_rows(name,region,rows): return [r for r in rows if plain(r["town"])==plain(name) and r["region"]==region]
class Area:
    def __init__(s,lat,lon):
        s.lat,s.lon=lat,lon; s.k=math.cos(math.radians(lat)); s.n=int(2*HALF/S)+1; s.x0,s.y0=lon-HALF-S/2,lat-HALF-S/2
        with rasterio.open(POP) as r:
            w=from_bounds(s.x0,s.y0,s.x0+s.n*S,s.y0+s.n*S,r.transform); a=r.read(1,window=w,boundless=True); t=r.window_transform(w)
        a=np.where(a>0,a,0)*GROW; s.towns={}
        if FULL or AUTO: a=s.to_census(a,t)
        if FULL:
            # The people within 3.3 km on the map's own 30 m squares, in metres from the pin: access.py asks who can reach it.
            la,lo=t.f+(np.arange(a.shape[0])+.5)*t.e,t.c+(np.arange(a.shape[1])+.5)*t.a; i,j=np.abs(la-lat)<=.03,np.abs(lo-lon)<=.03/s.k; c=a[np.ix_(i,j)]; y,x=np.nonzero(c)
            s.fine=(np.column_stack([(lo[j][x]-lon)*111320*s.k,(lat-la[i][y])*110900]),c[y,x])
        yy,xx=np.nonzero(a)
        s.pop=s.grid(t.f+(yy+.5)*t.e,t.c+(xx+.5)*t.a,a[yy,xx])
        s.P=[];seen=set()
        for p in listed(over("theme=places/type=place",["id","names","basic_category","taxonomy","confidence","bbox","operating_status","addresses","sources"],lat,lon,HALF)):
            n=((p["names"] or {}).get("primary") or ""); la,lo=p["bbox"]["ymin"],p["bbox"]["xmin"]; t=p["taxonomy"] or {}
            key=(re.sub(r"\W","",n.lower())[:14],round(la/.003),round(lo/.003))
            if p["confidence"]<.5 or "closed" in (p["operating_status"] or "") or key in seen: continue
            seen.add(key); s.P.append((la,lo,n,p["basic_category"] or "",((p["addresses"] or [{}])[0] or {}).get("locality") or "",t.get("primary") or "",(t.get("hierarchy") or [""])[0],p["confidence"],p["id"][:8]))
        gone=misplaced(s.P,s.k,{r["province"] for r in census() if r["province"]}); s.P=[p for p in s.P if p not in gone]
        s.O={}; s.O=official.merge(s.P,s.find,(s.y0,s.y0+s.n*S,s.x0,s.x0+s.n*S))  # licensed shops that join a count, and the map's own that leave it
    def to_census(s,a,t):
        # The population map is of about 2020 and is wrong by a different amount in each town. Every town
        # whose whole outline is in the window is scaled to its own 2024 census count. A town whose count is
        # less than 0.4 or more than 2.5 times the map's is left alone: the outline or the name is not the same.
        if GROW!=1: return a
        try:
            b=lambda k:ds.field("bbox",k); T=[]; rows=census(); x1,y1=s.x0+s.n*S,s.y0+s.n*S
            for r in ds.dataset(f"{rel}/theme=divisions/type=division_area/",filesystem=s3).to_table(columns=["names","region","geometry","is_land"],filter=(b("xmin")>s.x0)&(b("xmax")<x1)&(b("ymin")>s.y0)&(b("ymax")<y1)&(ds.field("country")=="PH")&(ds.field("subtype")=="locality")).to_pylist():
                g=shapely.from_wkb(r["geometry"])
                if not r["is_land"] or g.area<=.00012: continue
                m=town_rows(r["names"]["primary"],"Negros Island" if r["region"] in ("PH-06","PH-07","PH-18") and town_rows(r["names"]["primary"],"Negros Island",rows) and not town_rows(r["names"]["primary"],REG.get(r["region"],REG[""])[0],rows) else REG.get(r["region"],REG[""])[0],rows)
                if m: T.append((g,r["names"]["primary"],m))
            if not T: return a
            L=rasterio.features.rasterize([(g,i+1) for i,(g,_,_) in enumerate(T)],a.shape,transform=t,dtype="uint16"); on=np.bincount(L.ravel(),a.ravel(),len(T)+1); f=np.ones(len(T)+1,a.dtype)
            for i,(g,n,m) in enumerate(T,1):
                if on[i]<=0: continue
                q=min((int(r["people_2024"])/on[i] for r in m),key=lambda x:abs(math.log(x)))
                ok=.4<=q<=2.5; f[i]=q if ok else 1; s.towns[n]={"on_map":round(on[i]),"scale":round(q,2),"used":ok}
            return a*f[L]
        except Exception as e: print("census step failed:",e,file=sys.stderr); return a
    def grid(s,la,lo,w=None):
        return np.histogram2d(np.asarray(la),np.asarray(lo),bins=s.n,range=[[s.y0,s.y0+s.n*S],[s.x0,s.x0+s.n*S]],weights=w)[0]
    def ring(s,g,r):
        # A square on the edge of the circle counts by the part of it inside, so a circle of 300 m holds the right area.
        m=int(r/111/S/s.k)+1; q=5 if r<=1 else 1; t=(np.arange((2*m+1)*q)-((2*m+1)*q-1)/2)/q*S*111
        w=(np.hypot(t[:,None],t[None,:]*s.k)<=r).reshape(2*m+1,q,2*m+1,q).mean(axis=(1,3))
        return np.clip(fftconvolve(g,w,mode="same"),0,None)
    def km(s,p): return math.hypot((p[0]-s.lat)*111,(p[1]-s.lon)*111*s.k)
    def at(s,p): return f"{round((p[1]-s.lon)*111320*s.k)},{round((s.lat-p[0])*110900)}"  # metres east and south of the pin
    def find(s,b):
        c,w=B[b][:2]; c=set(c.split()); o=[]; gone,more=s.O.get(b,((),[]))
        for p in s.P:
            filed=p[3] in c or p[5] in c
            if id(p) not in gone and (filed or re.search(w,p[2].lower())) and right(b,p[2],p[5] or p[3],not filed): o.append(p)
        return o+more
    def every(s): return s.P+[p for _,more in s.O.values() for p in more]  # the map's places and the licensed shops
    def core(s):
        m=np.zeros((s.n,s.n),bool); e=int(.1/S); m[e:-e,e:-e]=True; return m
def site(lat,lon):
    A=Area(lat,lon); c=A.n//2; pr={r:A.ring(A.pop,r) for r in (.3,.5,1,5)}
    bgy,town,prov,(rn,FAM,HH)=place(lat,lon)
    print(f"SITE {lat},{lon}  map release {rel.split('/')[-1]}\nPLACE {bgy} | {town[1] if town else '?'} | {prov} | region {rn}: families spend P{FAM:,} a year, {HH} people per household")
    if town and town[2] is not None:
        tp=townpop(town[2]); print(f"TOWN CHECK {town[1]}: {tp:,.0f} people on this map (about 2020). If its 2024 census count differs by over 10%, run again with grow = census count / {tp:.0f}, for example grow=1.15. Used now: grow={GROW}")
    print(f"PEOPLE (about 2020 x grow {GROW})",{f"{r}km":int(v[c,c]) for r,v in pr.items()})
    print("SPENDING pesos a month by all households in reach (estimate) | 300m | 500m | 1km")
    for k,v in SPEND.items(): print(f"  {k} | "+" | ".join(f"{pr[r][c,c]/HH*FAM*v/12/1e6:.2f}M" for r in (.3,.5,1)))
    for g,cs in GEN.items():
        d=sorted((A.km(p),p[2]) for p in A.P if p[3] in cs.split()); print(f"  {g}: 1km {sum(x[0]<=1 for x in d)}, 3km {sum(x[0]<=3 for x in d)}, nearest {d[0][1]} {d[0][0]:.1f}km" if d else f"  {g}: none")
    R={}
    for q in over("theme=transportation/type=segment",["class","names","geometry"],lat,lon,.03):
        if q["class"] in("motorway","trunk","primary","secondary","tertiary"):
            g=shapely.from_wkb(q["geometry"]); xy=np.array(g.segmentize(.0002).coords)[:,:2]
            d=np.hypot((xy[:,1]-lat)*111,(xy[:,0]-lon)*111*A.k).min(); n=(q["names"] or {}).get("primary") or "unnamed"
            if d<R.get(q["class"],(9,))[0]: R[q["class"]]=(d,n)
    print("ROADS",{k:f"{v[1]} {v[0]*1000:.0f}m" for k,v in R.items()} or "no main road within 3km")
    s1,s5=pr[1][c,c],pr[5][c,c]
    for tol in (1.25,1.5,2,3):
        m=A.core()&(np.abs(np.log((pr[1]+1)/(s1+1)))<math.log(tol))&(np.abs(np.log((pr[5]+1)/(s5+1)))<math.log(tol))&(pr[1]>0)
        if m.sum()>=150: break
    print(f"PEERS {m.sum()} spots within 40km with similar population (within x{tol})"+("  LOOSE MATCH: few similar spots nearby, read the table as a rough guide" if m.sum()<150 or tol>1.5 else ""))
    T=A.ring(A.grid([p[0] for p in A.P],[p[1] for p in A.P]),3); print(f"MAP COVERAGE all places within 3km: here {T[c,c]:.0f}, usual at peers {np.median(T[m]):.0f}")
    print("business | kind | radius km | here | usual at peers | middle half of peers | peers with fewer % | household spending on its group in radius, P a month | nearest"); out=[]
    for b in B:
        f=A.find(b); r=B[b][2]; g=A.ring(A.grid([p[0] for p in f],[p[1] for p in f]),r).round()
        v=g[m]; h=g[c,c]; near=min(f,key=A.km) if f else None; q=np.quantile(v,[.25,.75]) if v.size else (0,0)
        out.append((h/(v.mean()+.5) if v.size else 9,b,KIND[B[b][4]],r,int(h),v.mean() if v.size else 0,f"{q[0]:.0f}-{q[1]:.0f}",100*(v<h).mean() if v.size else 0,f"{B[b][3]} {pr[r][c,c]/HH*FAM*SPEND[B[b][3]]/12/1e6:.2f}M" if B[b][3] else "-",f"{near[2]} {A.km(near):.1f}km" if near else "-"))
    for o in sorted(out): print(f"{o[1]} | {o[2]} | {o[3]} | {o[4]} | {o[5]:.1f} | {o[6]} | {o[7]:.0f} | {o[8]} | {o[9]}")
def types(lat,lon,least=25):
    # every business type on the map around the pin: how common it is and where it sits
    A=Area(lat,lon); c=A.n//2; p1=A.ring(A.pop,1); tot=A.pop.sum(); p3=A.ring(A.pop,3)[c,c]; G=collections.defaultdict(list)
    for p in A.P: G[(p[6] or "unlabelled",p[5] or p[3] or "unlabelled")].append(p)
    print(f"ALL BUSINESS TYPES on the map within about 45 km of {lat},{lon}: {len(A.P)} places, {tot:,.0f} people, {p3:,.0f} of them within 3 km")
    print("GROUPS:",dict(collections.Counter(p[6] or "unlabelled" for p in A.P).most_common()))
    print(f"group | type | outlets | people per outlet | within 3 km of pin | expected there by people | people within 1 km of the typical outlet   (types with {least}+ outlets)")
    for (g,t),v in sorted(G.items(),key=lambda x:(x[0][0],-len(x[1]))):
        if len(v)>=least:
            d=np.median([p1[min(A.n-1,max(0,int((p[0]-A.y0)/S))),min(A.n-1,max(0,int((p[1]-A.x0)/S)))] for p in v])
            print(f"{g} | {t} | {len(v)} | {tot/len(v):,.0f} | {sum(A.km(p)<=3 for p in v)} | {len(v)*p3/tot:.1f} | {d:,.0f}")
def scan(b,lat,lon):
    A=Area(lat,lon); f=A.find(b); r=B[b][2]
    if not f: return print(f"No '{b}' on the map here. Try another word, or check Google Maps.")
    P=A.ring(A.pop,r)+1; L=np.log(P)
    G,T=[A.ring(A.grid([p[0] for p in x],[p[1] for p in x]),r).round() for x in (f,A.P)]
    m=A.core()&(P>3000*r*r); e=np.quantile(L[m],np.linspace(0,1,21)); k=[m&(L>=u)&(L<=v) for u,v in zip(e,e[1:])]; x=[L[q].mean() for q in k]
    E,U=[np.interp(L,x,[g[q].mean() for q in k]) for g in (G,T)]
    D=np.where(m,E*np.clip(T/U,0,1)-G,-9)  # places thin on the map get a smaller expected count
    print(f"{b}: {len(f)} on the map, radius {r}km\nlat,lon | town | people | here | usual | all places here/usual | short by")
    for _ in range(12):
        i,j=np.unravel_index(D.argmax(),D.shape); la,lo=A.y0+(i+.5)*S,A.x0+(j+.5)*S
        if D[i,j]<=0: break
        t=collections.Counter(p[4] for p in A.P if math.hypot(p[0]-la,(p[1]-lo)*A.k)*111<2 and p[4]).most_common(1)
        print(f"{la:.4f},{lo:.4f} | {t[0][0] if t else '?'} | {P[i,j]:.0f} | {G[i,j]:.0f} | {E[i,j]:.1f} | {T[i,j]:.0f}/{U[i,j]:.0f} | {D[i,j]:.1f}")
        y,x_=np.mgrid[:A.n,:A.n]; D[np.hypot(y-i,(x_-j)*A.k)*S*111<2*r]=-9
COVER={10:"trees",20:"shrubs",30:"grass",40:"crops",50:"built-up",60:"bare",80:"water",90:"wetland",95:"mangrove"}
def cover(lat,lon,k):
    # ESA WorldCover 2021, 10 m satellite land cover
    u=f"/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{int(lat//3*3):02d}E{int(lon//3*3):03d}_Map.tif"
    with rasterio.open(u) as r:
        w=from_bounds(lon-.0095/k,lat-.0095,lon+.0095/k,lat+.0095,r.transform); a=r.read(1,window=w,boundless=True); t=r.window_transform(w)
    y,x=np.indices(a.shape); d=np.hypot((t.f+(y+.5)*t.e-lat)*111e3,(t.c+(x+.5)*t.a-lon)*111e3*k)
    print("LAND COVER from satellite (2021), % of ground | 100 m | 250 m | 500 m | 1000 m")
    c={R:np.bincount(a[d<=R],minlength=101) for R in (100,250,500,1000)}
    for v,n in COVER.items():
        if c[1000][v]: print(f"  {n} | "+" | ".join(f"{100*c[R][v]/max(1,c[R].sum()):.0f}" for R in c))
def terrain(lat,lon,k):
    # elevation tiles (about 30 m data): height, slope and low ground around the pin
    n=2**12*512; px=(lon+180)/360*n; py=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n; m=40075016.686/n*k
    h=int(1000/m)+2; x0,y0=int(px)-h,int(py)-h; E=np.full((2*h+1,2*h+1),np.nan)
    for tx in range(x0//512,(x0+2*h)//512+1):
        for ty in range(y0//512,(y0+2*h)//512+1):
            with rasterio.open(f"/vsicurl/https://elevation-tiles-prod.s3.amazonaws.com/geotiff/12/{tx}/{ty}.tif") as r: t=r.read(1)
            ax,ay,bx,by=max(x0,tx*512),max(y0,ty*512),min(x0+2*h+1,tx*512+512),min(y0+2*h+1,ty*512+512)
            E[ay-y0:by-y0,ax-x0:bx-x0]=t[ay-ty*512:by-ty*512,ax-tx*512:bx-tx*512]
    gy,gx=np.gradient(E,m); sl=100*np.hypot(gx,gy); y,x=np.mgrid[-h:h+1,-h:h+1]; d=np.hypot(x,y)*m; z=E[h,h]
    print(f"TERRAIN height at pin {z:.0f} m above sea level\n  radius m | average slope % | steepest % | ground steeper than 18% | lowest m | highest m")
    for R in (100,250,500,1000):
        q=d<=R; print(f"  {R} | {np.nanmean(sl[q]):.0f} | {np.nanmax(sl[q]):.0f} | {100*np.nanmean(sl[q]>18):.0f}% | {np.nanmin(E[q]):.0f} | {np.nanmax(E[q]):.0f}")
    lo=np.nanmin(E[d<=500]); sea=(E[d<=1000]<=0).mean()
    print(f"  pin is {z-lo:.0f} m above the lowest ground within 500 m"+(f"; sea or sea-level ground covers {100*sea:.0f}% of the 1 km circle" if sea>0 else "")+("; LOW SPOT, check flood maps" if z-lo<=2 else "")+("; LOW COAST, check storm surge" if z<5 and sea>0 else ""))
def near(lat,lon):
    k=math.cos(math.radians(lat)); pt=shapely.Point(lon,lat); h=.011
    def where(g):  # distance in metres and compass side of the nearest point of a shape
        q=shapely.ops.nearest_points(pt,g)[1]; dy,dx=(q.y-lat)*111e3,(q.x-lon)*111e3*k
        return math.hypot(dx,dy),"N NE E SE S SW W NW".split()[int((math.degrees(math.atan2(dx,dy))+382.5)%360//45)]
    bgy,town,prov,reg=place(lat,lon)
    print(f"NEAR {lat},{lon}  map release {rel.split('/')[-1]}\nPLACE {bgy} | {town[1] if town else '?'} | {prov} | {reg[0]}")
    for f in (cover,terrain):
        try: f(lat,lon,k)
        except Exception as e: print(f.__name__,"not available:",e)
    Bd=[(shapely.from_wkb(b["geometry"]),b["class"] or b["subtype"] or "",(b["names"] or {}).get("primary") or "") for b in over("theme=buildings/type=building",["subtype","class","names","geometry"],lat,lon,h)]
    Bd=[(*where(g.centroid),g.area*111e3*111e3*k,c,n) for g,c,n in Bd]
    print("BUILDINGS radius m | all | house-size (roof under 150 sqm) | large (over 500 sqm) | ground covered by roofs %")
    for R in (100,250,500,1000):
        m=[b for b in Bd if b[0]<=R]; print(f"  {R} | {len(m)} | {sum(b[2]<150 for b in m)} | {sum(b[2]>500 for b in m)} | {100*sum(b[2] for b in m)/(math.pi*R*R):.1f}")
    print("BY SIDE, buildings within 500 m:",dict(collections.Counter(b[1] for b in Bd if b[0]<=500).most_common()))
    big=sorted(b for b in Bd if b[2]>500 and b[0]<=1000)[:8]
    print("LARGE ROOFS:"," ; ".join(f"{b[0]:.0f}m {b[1]} {b[2]:.0f}sqm {b[4] or b[3] or 'unnamed'}" for b in big) or "none within 1 km")
    print("MAPPED LAND USE within 1 km (blank areas are simply not mapped):")
    for g,c,n in sorted(((shapely.from_wkb(l["geometry"]),l["class"],(l["names"] or {}).get("primary") or "") for l in over("theme=base/type=land_use",["class","names","geometry"],lat,lon,h)),key=lambda x:where(x[0])[0]):
        d,sd=where(g)
        if d<=1000: print(f"  {d:.0f}m {sd} | {c} | {n} | {g.area*111e3*111e3*k:.0f} sqm")
    W=[where(shapely.from_wkb(w["geometry"]))+((w["names"] or {}).get("primary") or w["class"] or "water",) for w in over("theme=base/type=water",["class","names","geometry"],lat,lon,h)]
    print("WATER within 1 km:"," ; ".join(f"{d:.0f}m {sd} {n}" for d,sd,n in sorted(W)[:5] if d<=1000) or "none mapped")
    R={}
    for q in over("theme=transportation/type=segment",["class","names","geometry","subtype"],lat,lon,h):
        if q["subtype"]=="road" and q["class"] not in ("path","footway","steps","track"):
            d,sd=where(shapely.from_wkb(q["geometry"])); n=((q["names"] or {}).get("primary") or "unnamed")+" ("+q["class"]+")"
            if d<=500 and d<R.get(n,(9e9,))[0]: R[n]=(d,sd)
    print("ROADS within 500 m:"," ; ".join(f"{v[0]:.0f}m {v[1]} {n}" for n,v in sorted(R.items(),key=lambda x:x[1])[:10]) or "none mapped")
    print("NAMED PLACES within 1 km, nearest first:")
    for p in sorted((where(shapely.Point(p["bbox"]["xmin"],p["bbox"]["ymin"]))+((p["names"] or {}).get("primary") or "",p["basic_category"] or "") for p in listed(over("theme=places/type=place",["names","basic_category","confidence","bbox","sources"],lat,lon,h)) if p["confidence"]>=.5))[:30]:
        if p[0]<=1000: print(f"  {p[0]:.0f}m {p[1]} | {p[2]} | {p[3]}")
def near_data(lat,lon):
    # The facts of `near` as one record, for the quick report. A part that cannot be read is left out.
    k=math.cos(math.radians(lat)); pt=shapely.Point(lon,lat); h=.011; out={}
    side=lambda dx,dy:"N NE E SE S SW W NW".split()[int((math.degrees(math.atan2(dx,dy))+382.5)%360//45)]
    def where(g):
        q=shapely.ops.nearest_points(pt,g)[1]; dy,dx=(q.y-lat)*111e3,(q.x-lon)*111e3*k
        return round(math.hypot(dx,dy)),side(dx,dy)
    def part(name,f):
        try: out.update(f())
        except Exception as e: out.setdefault("missing",[]).append(name)
    def cover_():
        u=f"/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{int(lat//3*3):02d}E{int(lon//3*3):03d}_Map.tif"
        with rasterio.open(u) as r:
            w=from_bounds(lon-.0095/k,lat-.0095,lon+.0095/k,lat+.0095,r.transform); a=r.read(1,window=w,boundless=True); t=r.window_transform(w)
        y,x=np.indices(a.shape); d=np.hypot((t.f+(y+.5)*t.e-lat)*111e3,(t.c+(x+.5)*t.a-lon)*111e3*k); c=np.bincount(a[d<=1000],minlength=101)
        return {"cover":{n:round(100*c[v]/max(1,c.sum())) for v,n in COVER.items() if round(100*c[v]/max(1,c.sum()))>0}}
    def terrain_():
        n=2**12*512; px=(lon+180)/360*n; py=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n; m=40075016.686/n*k
        hh=int(1000/m)+2; x0,y0=int(px)-hh,int(py)-hh; E=np.full((2*hh+1,2*hh+1),np.nan)
        for tx in range(x0//512,(x0+2*hh)//512+1):
            for ty in range(y0//512,(y0+2*hh)//512+1):
                with rasterio.open(f"/vsicurl/https://elevation-tiles-prod.s3.amazonaws.com/geotiff/12/{tx}/{ty}.tif") as r: t=r.read(1)
                ax,ay,bx,by=max(x0,tx*512),max(y0,ty*512),min(x0+2*hh+1,tx*512+512),min(y0+2*hh+1,ty*512+512)
                E[ay-y0:by-y0,ax-x0:bx-x0]=t[ay-ty*512:by-ty*512,ax-tx*512:bx-tx*512]
        gy,gx=np.gradient(E,m); sl=100*np.hypot(gx,gy); y,x=np.mgrid[-hh:hh+1,-hh:hh+1]; d=np.hypot(x,y)*m; z=float(E[hh,hh]); q=d<=1000
        lo=float(np.nanmin(E[d<=500])); sea=float((E[q]<=0).mean())
        return {"height_m":round(z),"slope_pct":round(float(np.nanmean(sl[q]))),"steep_pct":round(100*float(np.nanmean(sl[q]>18))),"above_low_m":round(z-lo),"low_spot":bool(z-lo<=2),"low_coast":bool(z<5 and sea>0)}
    def buildings_():
        Bd=[where(shapely.from_wkb(b["geometry"]).centroid) for b in over("theme=buildings/type=building",["geometry"],lat,lon,h)]
        return {"buildings_1km":sum(d<=1000 for d,_ in Bd),"by_side":dict(collections.Counter(sd for d,sd in Bd if d<=500).most_common())}
    def water_():
        # Pools and fountains are not natural water. A water body with no name is called by its kind.
        W=sorted(where(shapely.from_wkb(w["geometry"]))+((w["names"] or {}).get("primary") or (w["class"] or "water").replace("_"," "),) for w in over("theme=base/type=water",["class","names","geometry"],lat,lon,h) if (w["class"] or "") not in ("swimming_pool","fountain","reflecting_pool","wastewater","water_storage"))
        return {"water":[{"m":d,"side":sd,"name":n} for d,sd,n in W[:3] if d<=1000]}
    def roads_():
        R={}
        for q in over("theme=transportation/type=segment",["class","names","geometry","subtype"],lat,lon,h):
            if q["subtype"]=="road" and q["class"] not in ("path","footway","steps","track"):
                d,sd=where(shapely.from_wkb(q["geometry"])); n=((q["names"] or {}).get("primary") or "",q["class"] or "")
                if d<=500 and d<R.get(n,(9e9,))[0]: R[n]=(d,sd)
        return {"roads":[{"m":v[0],"side":v[1],"name":n[0],"class":n[1]} for n,v in sorted(R.items(),key=lambda x:x[1])[:8]]}
    def places_():
        P=sorted(where(shapely.Point(p["bbox"]["xmin"],p["bbox"]["ymin"]))+((p["names"] or {}).get("primary") or "",p["basic_category"] or "") for p in listed(over("theme=places/type=place",["names","basic_category","confidence","bbox","sources"],lat,lon,h)) if p["confidence"]>=.5)
        return {"places":[{"m":d,"side":sd,"name":n,"kind":c} for d,sd,n,c in P[:12] if d<=1000 and n]}
    def land_use_():
        L=sorted(where(shapely.from_wkb(l["geometry"]))+(l["class"] or "",(l["names"] or {}).get("primary") or "") for l in over("theme=base/type=land_use",["class","names","geometry"],lat,lon,h))
        return {"land_use":[{"m":d,"side":sd,"kind":c,"name":n} for d,sd,c,n in L[:8] if d<=1000]}
    for name,f in (("cover",cover_),("terrain",terrain_),("buildings",buildings_),("water",water_),("roads",roads_),("places",places_),("land_use",land_use_)): part(name,f)
    return out
def rivals(b,lat,lon):
    A=Area(lat,lon)
    for p in sorted(A.find(b),key=A.km)[:25]: print(f"{A.km(p):.1f}km | {p[2]} | {p[5] or p[3]} | {p[4]}")
def lots(G,sale=.65):
    # lot yield from the national minimum lot sizes; the layout plan and the town's own rules decide the real count
    print(f"LOT YIELD {G:,.0f} sqm gross, {sale:.0%} saleable = {G*sale:,.0f} sqm to sell; roads, parks and facilities take {G*(1-sale):,.0f} sqm\nLots are the most the area allows at the minimum size; a real layout gives fewer.\nproduct | minimum lot sqm | lots | lots per hectare | parks and playgrounds | community facilities")
    for n,a in (("BP 220 socialized row house",28),("BP 220 socialized duplex",48),("BP 220 socialized single detached",64),("BP 220 economic row house",36),("BP 220 economic duplex",54),("BP 220 economic single detached",72),("PD 957 medium cost row house",50),("PD 957 medium cost duplex",80),("PD 957 medium cost single detached",100),("PD 957 open market row house",60),("PD 957 open market duplex",96),("PD 957 open market single detached",120),("Farm lot",1000)):
        q=int(G*sale/a); d=q/(G/1e4); p=3.5 if d<=150 else 4 if d<=160 else 5 if d<=175 else 6 if d<=200 else 7 if d<=225 else 9; f=1 if d<=150 else 1.5 if d<=225 else 2
        print(f"  {n} | {a} | {q} | {d:.0f} | "+("25% of each lot buildable" if a==1000 else "not required under 1 ha" if G<1e4 else f"{p}% = {G*p/100:,.0f} sqm | {f}% = {G*f/100:,.0f} sqm" if n[0]=="B" else "30% of gross must stay open space; parks 3.5% to 9% by density"))
THIN=175  # ENOUGH in js/location_shops.js and sure.py: fewer places on the map within 1 km is a thin map
def need():
    """need.json (sure.py): for each kind, the people around its shops in thinly mapped places; nothing when the file is not there."""
    try:
        with open(os.path.join(os.path.dirname(COUNTRY),"need.json"),encoding="utf-8") as f: return json.load(f)["kinds"]
    except (OSError,ValueError,KeyError): return None
def rounded(v):  # two leading figures: 1,284 people is not known better than 1,300
    v=float(v); p=10**max(0,len(str(int(v)))-2); return int(round(v/p)*p)
def data(lat,lon):
    # The figures of `site` plus the roof count, as one record. "refund" lists the refund rules the pin fails.
    out={"calc":"loc.py data v2","lat":lat,"lon":lon,"map_release":rel.split("/")[-1],"grow":GROW}
    if not (4.2<=lat<=21.3 and 116.5<=lon<=127.2): return {**out,"refund":["The pin is outside the Philippines"]}
    # Customers are counted within 1 km or less. 5 and 10 km only say what kind of area this is (a city, a town, a visitor
    # island), to pick similar places and to choose the traffic figures. No customer and no peso is counted from them.
    A=Area(lat,lon); c=A.n//2; pr={r:A.ring(A.pop,r) for r in (.3,.5,1,5,10)}; hold={r:float(v[c,c]) for r,v in pr.items()}
    if FULL:
        away=np.hypot(A.fine[0][:,0],A.fine[0][:,1])  # the map's own 30 m squares, exact at short distances
        for r in (.3,.5,1): hold[r]=float(A.fine[1][away<=r*1000].sum())
    bgy,town,prov,(rn,FAM,HH)=place(lat,lon)
    out["place"]={"barangay":"" if bgy=="?" else bgy,"town":town[1] if town else "","province":"" if prov=="?" else prov,"region":rn}
    out["household"]={"spend_year":FAM,"people":HH}
    out["people"]={str(r):int(v) for r,v in hold.items()}
    rows=town_rows(town[1],rn,census()) if town else []; here=[r for r in rows if plain(r["province"])==plain(prov)] or rows
    row=here[0] if len(here)==1 else None; done=A.towns.get(town[1]) if town else None
    tp=done["on_map"] if done else townpop(town[2])*GROW if town and town[2] is not None else 0
    out["town_check"]={"town":town[1] if town else "","on_map":round(tp),"census":round(CENSUS) or (int(row["people_2024"]) if row else 0)}
    if done and done["used"]: out["town_check"]["scaled"]=done["scale"]; tp=0
    if row:
        # Growth a year between the counts of May 2020 and July 2024. Above 5% either way the town's border or its count changed, so it is not shown as growth.
        g=lambda p,q:round(100*((q/p)**(12/50)-1),1)
        out["town"]={"name":row["town"],"people_2020":int(row["people_2020"]),"people_2024":int(row["people_2024"]),"income_class":row["income_class"]}
        y=g(int(row["people_2020"]),int(row["people_2024"]))
        if abs(y)<=5: out["town"]["growth"]=y
        P_=[r for r in census() if r["province"]==row["province"] and r["region"]==row["region"]] if row["province"] else []
        if P_: out["town"]["province_growth"]=g(sum(int(r["people_2020"]) for r in P_),sum(int(r["people_2024"]) for r in P_))
    if town and town[2] is None: out["place"]["town_from"]="nearest town centre"
    out["spending_month"]={k:{str(r):round(hold[r]/HH*FAM*v/12) for r in (.3,.5,1)} for k,v in SPEND.items()}
    s1,s5=pr[1][c,c],pr[5][c,c]
    # Similar places have as many people within 1 km, stand in the same kind of area, and are about as busy with shops
    # within 500 m: without the last rule a corner in a town centre would look crowded next to a back street.
    # They are taken more than 5 km from the pin, so they do not share its shops, and from some 50 km around. Where too few
    # such places exist there (the busiest spot of its area, a small island), and for a busy centre, whose like are the
    # centres of other cities, they are taken from the whole country (Country). Where even those are too few, the
    # pin's own surroundings are used and the record says so: the comparison is then weak.
    every=A.grid([p[0] for p in A.P],[p[1] for p in A.P]); shops=A.ring(every,.5); busy=sum(A.km(p)<=.5 for p in A.P)
    yy,xx=np.indices((A.n,A.n)); far=np.hypot((yy-c)*S*111,(xx-c)*S*111*A.k)>5
    sim=lambda t:A.core()&(np.abs(np.log((pr[1]+1)/(s1+1)))<math.log(t))&(np.abs(np.log((pr[5]+1)/(s5+1)))<math.log(t))&(pr[1]>0)&(shops>=.5*busy-1)&(shops<=2.5*busy+60)
    for tol in TOLS:
        m=sim(tol)&far
        if m.sum()>=600: break  # squares of 140 m: 600 of them are about 12 square km
    alike=A.core()&(np.abs(np.log((pr[1]+1)/(s1+1)))<math.log(tol))&(np.abs(np.log((pr[5]+1)/(s5+1)))<math.log(tol))  # as many people, however many shops
    T=A.ring(every,3)  # how full the map is around here, measured wide so that one empty street does not decide it
    usual=float(np.median(T[alike&far])) if (alike&far).any() else 0; few=bool(m.sum()<100); wide=None
    if (few or (T[c,c]>=500 and T[c,c]>=2*usual)) and os.path.exists(COUNTRY):
        land=Country(); wide=land.like(lat,lon,s1,s5,busy,T[c,c])
    same=few and not wide
    if same: m=sim(tol)
    if wide: tol,usual=wide["tolerance"],wide["usual"]
    out["peers"]={"count":len(wide["dots"])*4 if wide else int(m.sum()),"tolerance":tol,"same_area":same,**({"country":True,"centre":wide["centre"],"towns":wide["towns"]} if wide else {})}
    out["coverage"]={"here":int(T[c,c]),"usual":round(usual,1)}
    # And right around the pin: every place on the map within 1 km. Similar places can be just as badly mapped, so
    # whether "none here" means anything is told by this count alone (js/location_shops.js, thin).
    out["coverage"]["places_1km"]=int(sum(A.km(p)<=1 for p in A.P))
    # Shops and places within 500 m, against the same count at similar places: neighbours bring people too.
    near5=land.n05[wide["alike"]] if wide else shops[alike]; q5=np.quantile(near5,[.25,.5,.75]) if near5.size else (0,0,0)
    out["neighbours"]={"here":int(busy),"usual":int(round(q5[1])),"usual_low":int(q5[0]),"usual_high":int(round(q5[2]))}
    k=A.k; h=.011; homes=[]  # house-size roofs within 1 km, in metres east and south of the pin
    for b in over("theme=buildings/type=building",["geometry"],lat,lon,h):
        g=shapely.from_wkb(b["geometry"]); q=g.centroid
        if math.hypot((q.y-lat)*111e3,(q.x-lon)*111e3*k)<=1000 and g.area*111e3*111e3*k<150: homes.append(((q.x-lon)*111320*k,(lat-q.y)*110900))
    roofs=len(homes)
    out["roof_check"]={"house_roofs_1km":roofs,"people_from_roofs":round(roofs*HH),"people_on_map_1km":int(hold[1])}
    needs=need(); thin=needs if out["coverage"]["places_1km"]<THIN else None  # not `table`: that is the reader of the map, which scene.py is handed below
    if thin: out["coverage"]["thin_rule"]=True
    B_=[]
    for b in B:
        f=A.find(b); r=B[b][2]
        v=land.count(wide["dots"],b) if wide else A.ring(A.grid([p[0] for p in f],[p[1] for p in f]),r).round()[m]; here=sum(A.km(p)<=r for p in f); nearest=min(f,key=A.km) if f else None; q=np.quantile(v,[.25,.75]) if v.size else (0,0)
        # How many people the shops of this kind in the region have within the same distance: the middle one, and the
        # level three in four of them pass. A spot with fewer people than that has too few to live on.
        at=[(int((p[0]-A.y0)/S),int((p[1]-A.x0)/S)) for p in f]; lives=[pr[r][i,j] for i,j in at if 0<=i<A.n and 0<=j<A.n]
        live=np.quantile(lives,[.25,.5]) if len(lives)>=20 else None
        # Where the map around the pin is thin, the region's mapped shops stand in its few well-mapped centres and set the
        # bar too high. There the figures come from the shops of this kind in thinly mapped places of the whole country.
        if thin and b in thin: live=thin[b][1:]
        if b=="sari-sari store": live=(ONE_FOR,ONE_FOR)
        B_.append({"name":b,"kind":KIND[B[b][4]],"size":"bigger" if b in BIGGER else "micro","radius_km":r,"here":here,**({"people_low":rounded(live[0]),"people_typical":rounded(live[1])} if live is not None else {}),
            # The same two figures from the country's thinly mapped places, whatever the map here is like: the lighter report reads these (quick_report.js).
            **({"country_low":rounded(needs[b][1]),"country_typical":rounded(needs[b][2])} if needs and b in needs and b!="sari-sari store" else {}),"usual":round(float(v.mean()),1) if v.size else 0,"usual_low":int(q[0]),"usual_high":int(q[1]),"peers_with_fewer_pct":round(100*float((v<here).mean())) if v.size else 0,"peers_with_more_pct":round(100*float((v>here).mean())) if v.size else 0,
            "spending_group":B[b][3],"spending_month":round(hold[r]/HH*FAM*SPEND[B[b][3]]/12) if B[b][3] else 0,"nearest":nearest[2] if nearest else "","nearest_km":round(A.km(nearest),2 if A.km(nearest)<1 else 1) if nearest else None,**({"nearest_at":A.at(nearest)} if FULL and nearest else {}),
            # `id` names the shop on the map from one release to the next, so a word that it closed can be kept (js/location_shops.js).
            "rivals":[{"name":p[2],"km":round(A.km(p),2 if A.km(p)<1 else 1),"id":p[8],**({"at":A.at(p)} if FULL else {})} for p in sorted(f,key=A.km)[:12] if A.km(p)<=r],
            # Of the similar places, how many in 100 have more than 0, 1, 2 ... of them: read again when closed shops are left out.
            **({"more_at":" ".join(str(round(100*float((v>k).mean()))) for k in range(min(here,60)+6))} if v.size else {}),
            # Where the others stand, for the map of competitors: the 60 nearest, as text "x,y" in metres.
            **({"likely":rounded(hold[r]/ONE_FOR)} if b=="sari-sari store" else {}),
            **({"official":official.says(b)} if official.says(b) else {}),**({"missed":True} if b in MISSED else {}),
            **({"dots":" ".join(A.at(p) for p in sorted(f,key=A.km)[:60] if A.km(p)<=r)} if FULL else {})})
    out["businesses"]=sorted(B_,key=lambda x:x["here"]/(x["usual"]+.5))
    # `refund`: no report can be made here. `light`: the shop map cannot carry a comparison of shops, so only the lighter
    # report can be made (quick_report.js); the rest of the record (way in, ground, photo) is worked out all the same.
    bad=[]; light=[]
    if out["people"]["10"]==0: bad.append("The pin is in the sea")
    if out["peers"]["count"]<100: light.append("Fewer than 25 similar places to compare with")
    if out["coverage"]["usual"] and out["coverage"]["here"]<.5*out["coverage"]["usual"]: light.append("Map coverage is under half of what similar places show")
    if CENSUS and tp and abs(tp/CENSUS-1)>.25: bad.append("The population map differs from the census count by more than 25%")
    if FULL:
        import access  # what the pin stands on and how people reach it: access.py beside this file
        try: out["standing"]=access.standing(lat,lon,over)
        except Exception as e: out["standing"]={}; print("standing step failed:",e,file=sys.stderr)
        if "water" in out["standing"]: bad.insert(0,"The pin is in the water")
    out["refund"]=bad
    if light: out["light"]=light
    if FULL and not bad:
        import scene  # the satellite photo, the maps and the traffic: scene.py beside this file
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(2) as ex:
            n=ex.submit(near_data,lat,lon); out["scene"]=scene.scene(lat,lon,time.strftime("%Y-%m-%d",time.gmtime(time.time()+8*3600)),over,A,out["people"]["5"],table,homes,out["place"]["town"]); out["near"]=n.result()
        # The way in is a figure of the report, not a picture, so it stands beside the other figures.
        way=out["scene"].pop("access",None)
        if way:
            out["access"]=way["facts"]; out["scene"].setdefault("maps",{})["access"]=way["map"]
            if way["facts"]["level"]=="none" and way["facts"].get("road",{}).get("m",9e9)>1500 and not way["facts"].get("walkers",{}).get("min15"): bad.append("No road or path is on the map within 1.5 km of the pin")
    nums=[]
    def walk(x):
        if isinstance(x,bool): return
        if isinstance(x,(int,float)): nums.append(x)
        elif isinstance(x,dict): [walk(v) for v in x.values()]
        elif isinstance(x,list): [walk(v) for v in x]
    walk({k:v for k,v in out.items() if k not in ("lat","lon","scene")}); out["numbers"]=sorted(set(nums))
    return out
a=sys.argv
if __name__!="__main__" or len(a)<2: pass
elif a[1] in ("data","full"): print(json.dumps(data(float(a[2]),float(a[3])),ensure_ascii=False))
elif a[1] in ("site","near"): {"site":site,"near":near}[a[1]](float(a[2]),float(a[3]))
elif a[1]=="types": types(float(a[2]),float(a[3]),int(a[4]) if len(a)>4 else 25)
elif a[1]=="lots": lots(float(a[2]),float(a[3]) if len(a)>3 else .65)
else:
    B.setdefault(a[2],("",a[2].lower(),3,"",""))  # any other word is searched in the names
    {"scan":scan,"rivals":rivals}[a[1]](a[2],float(a[3]),float(a[4]))
