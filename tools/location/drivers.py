# What drives the market around a pin: the malls, factories, public markets, ports, terminals, hospitals,
# colleges, offices of government and visitor places within 5 km that bring people and wages to an area.
# loc.py `full` adds them to the record as "drivers". Free data, no key: Overture Maps places, land use,
# town names and large roofs.
#
# Shapes drawn on the map by hand (land, large named buildings, stations, piers, beaches) are trusted.
# Place records are not always in the right spot (a "SM City Lipa" inside Batangas City), so one counts
# only when its name does not name a town that is not near, and a mall, a factory, a hospital or a
# college also needs a large roof (about 1,500 sqm or more) at the spot or a second record beside it.
# A crowded city collects so many misplaced records that there only the drawn shapes count.
import csv,math,os,re,collections,numpy as np,shapely,shapely.ops,pyarrow.dataset as ds
from concurrent.futures import ThreadPoolExecutor
from listed import listed
HERE=os.path.dirname(os.path.abspath(__file__))
REACH=5           # km around the pin
CROWD=600000      # people within 5 km: the crowded city of the rule above
ROOF=1500         # sqm: a roof this large is a store, a plant or a public building, not a house
LEAST={"mall":0,"factory":2,"port":2,"college":1,"hospital":.5}  # hectares of drawn land that count by themselves
MALL=r"\bmall\b|\bsm (city|center|centre|hypermarket|supermarket|savemore|aura|megamall|southmall|seaside|lanang)|supermall|city ?mall|robinsons (place|mall|galleria|town|super|manila|magnolia)|walter ?mart|puregold|save ?more|gaisano|\bnccc\b|\bkcc\b|ayala (mall|center)|vista mall|star ?mall|s&r (member|mem)|landers|festival mall|glorietta|greenbelt|trinoma|market! market|xentro|prince hypermart|metro (super|ayala|gaisano|retail)|hypermarket|pacific mall|lucky chinatown|venice grand|eastwood mall|shangri-?la plaza|power plant mall|d'? ?mall"
KINDS=(  # kind, place categories, words the name must hold, land-use classes
 ("mall",r"shopping_mall|department_store|supermarket|grocery_store|warehouse_club|hypermarket",MALL,r"^(retail|commercial)$"),
 ("factory",r"manufactur|industrial|factory|plant|refiner|shipyard|energy_company|power_plant",r"industrial (park|estate|compl)|econom(ic)? ?zone|ecozone|techno|manufactur|factory|refin|shipyard|ship ?build|steel|mill|power plant|power station|\bplant\b|brewer|bottler|cement|electronics|semiconductor|motors? phil",r"^(industrial|works)$"),
 ("market",r"market",r"(public|wet|town|city|municipal|night|fish|farmers'?|agora|central|new|old) market|palengke|talipapa|trading (post|center|centre)|bagsakan|\bmarket ?place\b",None),
 ("port",r"port|ferry|pier|airport|freight|transport",r"\bport (of|area)\b|ferry|passenger terminal|\bpier\b|\bwharf\b|airport|seaport|container (port|terminal)|international port",r"^(port|harbour|airport)$"),
 ("terminal",r"bus_station|transit|transport|train|station",r"(bus|grand|transport|jeepney|van|integrated|central|city) .*terminal|terminal .*(bus|grand|city)|\b(mrt|lrt|pnr)\b.*station|station.*\b(mrt|lrt|pnr)\b",None),
 ("hospital",r"^hospital$|hospital",r"hospital|medical (center|centre|city)|ospital",r"^hospital$"),
 ("college",r"college|universi",r"universi|college|polytechnic|institute of technology|state u",r"^(college|university)$"),
 ("government",r"town_hall|government|courthouse|capitol",r"(municipal|city|provincial) (hall|capitol|government)|town hall|hall of justice|capitol",None),
 ("visitors",r"tourist|attraction|beach|theme_park|water_park|amusement|landmark|national_park|resort",r"\b(beach|falls|heritage|museum|cathedral|basilica|shrine|national park|theme park|water ?park|eco-?park|volcano|viewpoint|view deck|hot spring)\b",r"^(theme_park|water_park|zoo)$"),
)
NOT=re.compile(r"\b(former|closed|sewage|waste ?water|bum|souvenir|atm|brgy|barangay|driving school|dormitor|boarding|apartment|clinic|canteen|parking|office supply|annex gate|gate \d)\b",re.I)
def simple(s):
    return re.sub(r"[^a-z]"," ",(s or "").lower().replace("ñ","n")).split()
def far_towns(near):
    # Names of towns that are not within reach. A place whose name holds one stands in the wrong town.
    near={" ".join(simple(n)) for n in near}; out=set()
    with open(os.path.join(HERE,"towns.csv"),encoding="utf-8") as f:
        for r in csv.DictReader(f):
            n=" ".join(w for w in simple(re.sub(r"\(.*\)","",r["town"])) if w not in ("city","of"))
            if len(n)>=4 and not any(n==x or n in x.split(" city") or x==n+" city" or x=="city of "+n for x in near): out.add(n)
    return out-COMMON
# Town names that are also everyday words or saints: they prove nothing about where a place stands.
COMMON={"san jose","san juan","san miguel","san isidro","san antonio","san roque","san vicente","san nicolas","san pedro","san pablo","san rafael","santa cruz","santa maria","santa rosa","santo domingo","santo nino","santo tomas","rizal","quezon","mabini","burgos","aguinaldo","roxas","magsaysay","luna","del carmen","carmen","pilar","concepcion","trinidad","libertad","victoria","victory","alegria","central","general luna","bonifacio","quirino","osmena","laurel","marcos","plaridel","jose panganiban","santiago","magallanes","legazpi","buenavista","bagong silang","malvar","lapu lapu","luzon","san fernando","mercedes","esperanza","loreto","paz","la paz","candelaria","solano","hilongos","valencia","sevilla","toledo","pasay","port area"}
DRAWN=(("terminal",r"^(bus_station|railway_station|subway_station|light_rail_station)$"),("port",r"^(ferry_terminal|airport|international_airport|regional_airport|municipal_airport|domestic_airport)$"),("visitors",r"^beach$"))
def drivers(lat,lon,table,people5=0):
    k=math.cos(math.radians(lat)); H=(REACH+.5)/111/k; flat=lambda x,y:((x-lon)*111320*k,(y-lat)*110900)
    side=lambda dx,dy:"N NE E SE S SW W NW".split()[int((math.degrees(math.atan2(dx,dy))+382.5)%360//45)]
    box={"name":ds.field("names","primary"),"class":ds.field("class")}|{x:ds.field("bbox",x) for x in ("xmin","ymin","xmax","ymax")}
    with ThreadPoolExecutor(6) as ex:
        ji=ex.submit(table,"theme=base/type=infrastructure",["names","class","geometry"],lat,lon,H)
        jg=ex.submit(table,"theme=base/type=land",["names","class","geometry"],lat,lon,H)
        jp=ex.submit(table,"theme=places/type=place",["names","basic_category","taxonomy","confidence","bbox","operating_status","sources"],lat,lon,H)
        jl=ex.submit(table,"theme=base/type=land_use",["names","subtype","class","geometry"],lat,lon,H)
        jt=ex.submit(table,"theme=divisions/type=division",["subtype","names"],lat,lon,H*1.3)
        jb=ex.submit(table,"theme=buildings/type=building",box,lat,lon,H,.0003)
        I,P,L,T,R=ji.result().to_pylist()+[r for r in jg.result().to_pylist() if r["class"]=="beach"],listed(jp.result().to_pylist()),jl.result().to_pylist(),jt.result().to_pylist(),jb.result()
    nm=lambda r:(lambda t:t if re.search("[A-Za-z0-9]",t) else "")(((r["names"] or {}).get("primary") or "").strip())
    wrong=far_towns({nm(t) for t in T if t["subtype"] in ("locality","county","borough")})
    wrong=re.compile(r"\b("+"|".join(sorted(wrong,key=len,reverse=True))+r")\b") if wrong else re.compile("(?!)")
    misplaced=lambda n:wrong.search(" ".join(simple(n)))
    # The box around a roof stands for the roof: reading every outline takes four times as long.
    X=np.stack([R[c].to_numpy() for c in ("xmin","ymin","xmax","ymax")]).astype(float); size=.7*(X[2]-X[0])*(X[3]-X[1])*111320*110900*k
    named=[(R["name"][int(i)].as_py(),R["class"][int(i)].as_py() or "",X[:,i],size[i]) for i in np.nonzero((size>=ROOF)&np.asarray(R["name"].is_valid()))[0]]
    X=X[:,size>=ROOF]; size=size[size>=ROOF]
    def roof(x,y,m=.0011):
        i=(X[0]-m<x)&(x<X[2]+m)&(X[1]-m<y)&(y<X[3]+m); return float(size[i].max()) if i.any() else 0
    found=collections.defaultdict(list); land=[]
    for u in L:
        g=shapely.from_wkb(u["geometry"]); ha=g.area*111320*110900*k/1e4
        if g.geom_type not in ("Polygon","MultiPolygon"): continue
        q=shapely.ops.nearest_points(shapely.Point(lon,lat),g)[1]; dx,dy=flat(q.x,q.y); m=math.hypot(dx,dy)
        if m>REACH*1000: continue
        if re.search(r"^(industrial|works)$",u["class"] or ""): land.append((m,ha))
        n=nm(u); c=u["class"] or ""
        if not n or NOT.search(n): continue
        for kind,_,words,cls in KINDS:
            hit=cls and re.search(cls,c)
            if kind=="mall" and hit and not re.search(words,n,re.I): continue       # a named commercial lot is not yet a mall
            if kind=="factory" and hit and (ha<LEAST["factory"] or re.search(r"\bport (of|area)\b|container|bus|transport|terminal inc|universi|kist",n,re.I)): continue
            if not hit and kind=="port" and c=="industrial" and re.search(r"\bport of\b|container port|\bseaport\b",n,re.I): hit=True
            if hit and ha>=LEAST.get(kind,0): found[kind].append({"name":n,"m":m,"side":side(dx,dy),"ha":ha,"sure":2,"at":(q.x,q.y)}); break
    for r in I:
        n=nm(r); kind=next((t for t,c in DRAWN if re.search(c,r["class"] or "")),None)
        if not n or not kind or NOT.search(n): continue
        q=shapely.ops.nearest_points(shapely.Point(lon,lat),shapely.from_wkb(r["geometry"]))[1]; dx,dy=flat(q.x,q.y); m=math.hypot(dx,dy)
        if m<=REACH*1000: found[kind].append({"name":n,"m":m,"side":side(dx,dy),"sure":2,"at":(q.x,q.y)})
    for n,c,q,a in named:
        if NOT.search(n): continue
        kind=next((t for t,_,words,_ in KINDS if t in ("mall","factory","market","terminal","hospital","college","government") and re.search(words,n,re.I)),None)
        x,y=(q[0]+q[2])/2,(q[1]+q[3])/2; dx,dy=flat(x,y); m=math.hypot(dx,dy)
        if kind=="factory" and not re.search(r"industrial|factory|manufactur|warehouse|^$",c): continue
        if kind and m<=REACH*1000: found[kind].append({"name":n,"m":m,"side":side(dx,dy),"sure":2,"at":(x,y)})
    same=collections.Counter(" ".join(simple(nm(p)))[:14] for p in P)
    for p in P if people5<=CROWD else []:
        n=nm(p); x,y=p["bbox"]["xmin"],p["bbox"]["ymin"]
        if not n or p["confidence"]<.6 or "closed" in (p["operating_status"] or "") or NOT.search(n): continue
        c=(p["basic_category"] or "")+" "+((p["taxonomy"] or {}).get("primary") or ""); dx,dy=flat(x,y); m=math.hypot(dx,dy)
        if m>REACH*1000: continue
        kind=next((t for t,cat,words,_ in KINDS if re.search(cat,c) and re.search(words,n,re.I)),None)
        if not kind or misplaced(n): continue
        a=roof(x,y)
        proof=a>=ROOF or same[" ".join(simple(n))[:14]]>1
        if kind in ("mall","factory","hospital","college") and not proof: continue
        if kind in ("factory",) and a<ROOF: continue
        found[kind].append({"name":n,"m":m,"side":side(dx,dy),"roof":a,"sure":1,"at":(x,y)})
    out=[]
    for kind,rows in found.items():
        keep=[]
        for r in sorted(rows,key=lambda r:(-r["sure"],r["m"])):
            w=set(simple(r["name"]))-{"the","of","inc","city","corp","corporation","batangas"}
            # The same place drawn twice, or the shops and offices inside one site, count once.
            if any(abs(r["m"]-o["m"])<1500 and math.hypot((r["at"][0]-o["at"][0])*111320*k,(r["at"][1]-o["at"][1])*110900)<(400 if not (w&o["w"]) else 1200) for o in keep): continue
            keep.append({**r,"w":w})
        for r in sorted(keep,key=lambda r:r["m"]): out.append({"kind":kind,"name":r["name"][:80],"km":round(r["m"]/1000,1),"side":r["side"],"at":"%d,%d"%(flat(*r["at"])[0],-flat(*r["at"])[1]),**({"ha":round(r["ha"]) if r["ha"]>=1 else round(r["ha"],1)} if r.get("ha") else {})})
    count={kd:{str(r):sum(1 for x in out if x["kind"]==kd and x["km"]<=r) for r in (1,3,5)} for kd,*_ in KINDS}
    pick=[]
    for kd,*_ in KINDS:
        rows=[x for x in out if x["kind"]==kd]
        # The nearest two of each kind, and for factories the largest site too.
        take=rows[:2]+([max(rows,key=lambda x:x.get("ha",0))] if kd=="factory" and rows else [])
        pick+=[x for i,x in enumerate(take) if x not in take[:i]]
    return {"reach_km":REACH,"places":sorted(pick,key=lambda x:x["km"])[:16],"count":count,"industrial_ha":{str(r):round(sum(ha for m,ha in land if m<=r*1000)) for r in (1,3,5)}}
if __name__=="__main__":
    import sys,json,time
    a,b,p5=float(sys.argv[1]),float(sys.argv[2]),(sys.argv+["0"])[3]; sys.argv=["x"]
    import loc; t=time.time(); r=drivers(a,b,loc.table,float(p5)); print(json.dumps(r,ensure_ascii=False,indent=0)); print(round(time.time()-t,1),"s",file=sys.stderr)
