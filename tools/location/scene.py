# The pictures and the traffic part of the paid Location Business Report, used by `loc.py full`:
#
#   photo    a satellite photo of the 2.4 km around the pin, put together from the clearest recent
#            passes of Copernicus Sentinel-2 (10 m to a pixel; free to use and to sell with the credit line)
#   maps     roads, water and place names around the pin as drawing paths, at three distances, plus the
#            shapes of the buildings close to it (Overture Maps, from OpenStreetMap and others, ODbL)
#   traffic  how many vehicles a day the roads beside the pin carry: a published count where that road
#            has one, else a range worked out from published counts of the same kind of road
#
# Paths are SVG path text in metres from the pin, x to the east and y to the SOUTH, so the web page and
# the PDF draw them as they are. Everything is text: no coordinate becomes a "figure" of the report.
import base64, collections, concurrent.futures as cf, csv, io, json, math, os, re, urllib.request, warnings, xml.etree.ElementTree as ET
import numpy as np, rasterio, rasterio.warp, shapely, shapely.affinity, shapely.ops
from rasterio.windows import from_bounds
HERE=os.path.dirname(os.path.abspath(__file__))
S2="https://sentinel-cogs.s3.us-west-2.amazonaws.com/"
PHOTO_HALF=1200  # metres from the pin to the edge of the photo

# ---------------------------------------------------------------- satellite photo
def _grid_square(lat,lon):
    # The Sentinel-2 tile (UTM zone, latitude band, 100 km square) that holds the pin, and the pin in metres.
    z=int((lon+180)//6)+1; e,n=[v[0] for v in rasterio.warp.transform("EPSG:4326",f"EPSG:326{z:02d}",[lon],[lat])]
    band="CDEFGHJKLMNPQRSTUVWX"[int((lat+80)//8)]; col=("ABCDEFGH","JKLMNPQR","STUVWXYZ")[(z-1)%3][int(e//1e5)-1]
    row="ABCDEFGHJKLMNPQRSTUV"[(int(n//1e5)+(5 if z%2==0 else 0))%20]
    return f"{z}/{band}/{col}{row}",e,n
def _scenes(prefix):
    with urllib.request.urlopen(f"{S2}?list-type=2&delimiter=/&prefix={prefix}",timeout=30) as r: t=ET.fromstring(r.read())
    ns="{http://s3.amazonaws.com/doc/2006-03-01/}"; return [x.findtext(ns+"Prefix") for x in t.findall(ns+"CommonPrefixes")]
def _day(scene): return next(p for p in scene.split("_") if re.fullmatch(r"\d{8}",p))
def photo(lat,lon,today,px=560,want=7,look=36):
    from PIL import Image
    tile,e,n=_grid_square(lat,lon); y,m=int(today[:4]),int(today[5:7]); months=[]
    for _ in range(9): months.append(f"sentinel-s2-l2a-cogs/{tile}/{y}/{m}/"); y,m=(y,m-1) if m>1 else (y-1,12)
    size=PHOTO_HALF*2//10
    def read(scene,name,count):
        with rasterio.open(f"/vsicurl/{S2}{scene}{name}.tif") as f:
            w=from_bounds(e-PHOTO_HALF,n-PHOTO_HALF,e+PHOTO_HALF,n+PHOTO_HALF,f.transform)
            return f.read(1,window=w,out_shape=(size,size),boundless=True,fill_value=0) if count==1 else f.read(window=w,out_shape=(3,size,size),boundless=True,fill_value=0)
    def quiet(f,*a):
        try: return f(*a)
        except Exception: return None
    with cf.ThreadPoolExecutor(8) as ex:
        scenes=sorted((s for l in ex.map(lambda p:quiet(_scenes,p),months) for s in l or []),key=_day,reverse=True)[:look]
        marks=list(ex.map(lambda s:quiet(read,s,"SCL",1),scenes))
        # 4 to 7 and 11 are plain ground and water; 2 is dark ground, such as the shade of tall buildings.
        clear=[(s,np.isin(k,(4,5,6,7,11)),np.isin(k,(2,4,5,6,7,11))) for s,k in zip(scenes,marks) if k is not None]
        best=sorted((c for c in clear if c[2].mean()>=.55),key=lambda c:-c[2].mean())[:want]
        if not best: raise ValueError("no clear satellite pass")
        shots=[(*c,t) for c,t in zip(best,ex.map(lambda c:quiet(read,c[0],"TCI",3),best))]
    shots=[x for x in shots if x[3] is not None]
    def middle(k):
        a=np.array([np.where(x[k],x[3],np.nan) for x in shots],dtype=float)
        with warnings.catch_warnings(): warnings.simplefilter("ignore"); return np.nanmedian(a,0)  # a spot no pass saw stays empty
    im=middle(1); im=np.where(np.isnan(im),middle(2),im)
    # A spot no pass saw clearly takes its darkest reading: thin cloud only ever makes ground brighter.
    low=np.array([np.where(x[3].min(0)>0,x[3].astype(float),999.) for x in shots]).min(0); im=np.where(np.isnan(im),np.where(low<999,low,0),im)
    lo,hi=np.percentile(im,1),np.percentile(im,99.3); im=(np.clip((im-lo)/max(1,hi-lo),0,1)**.8*255).astype("uint8")
    pic=Image.fromarray(im.transpose(1,2,0)).resize((px,px),Image.LANCZOS)
    for q in (78,70,60,50,40):
        b=io.BytesIO(); pic.save(b,"JPEG",quality=q,optimize=True)
        if b.tell()<=70000: break
    days=sorted(_day(x[0]) for x in shots); iso=lambda d:f"{d[:4]}-{d[4:6]}-{d[6:]}"
    return {"data":"data:image/jpeg;base64,"+base64.b64encode(b.getvalue()).decode(),"half_m":PHOTO_HALF,"from":iso(days[0]),"to":iso(days[-1]),"passes":len(days),"credit":"Contains modified Copernicus Sentinel data "+days[-1][:4]}

# ---------------------------------------------------------------- drawing paths
MAIN=("motorway","trunk","primary"); MID=("secondary","tertiary"); SMALL=("residential","unclassified","living_street","service"); SKIP=("path","footway","steps","track","pedestrian","cycleway","bridleway")
def _parts(g):
    if g.is_empty: return
    if hasattr(g,"geoms"):
        for x in g.geoms: yield from _parts(x)
    else: yield g
def _d(coords,close=False):
    p=[(round(x),round(y)) for x,y in coords]; q=[p[0]]
    for a in p[1:]:
        if a!=q[-1]: q.append(a)
    if len(q)<2: return ""
    out=f"M{q[0][0]} {q[0][1]}"
    for a,b in zip(q,q[1:]): out+=f"l{b[0]-a[0]} {b[1]-a[1]}"
    return out+("z" if close else "")
def _lines(gs,box,tol,least=0):
    if not gs: return ""
    u=shapely.union_all([g.intersection(box) for g in gs]); u=shapely.ops.linemerge(u) if u.geom_type=="MultiLineString" else u
    keep=sorted((x for x in _parts(u) if x.geom_type=="LineString" and x.length>=least),key=lambda x:-x.length)
    return "".join(_d(x.simplify(tol).coords) for x in keep)
def _areas(gs,box,tol,least):
    out=""
    for g in gs:
        for x in _parts(shapely.make_valid(g).intersection(box)):
            if x.geom_type=="Polygon" and x.area>=least:
                s=x.simplify(tol)
                if s.geom_type=="Polygon" and not s.is_empty: out+=_d(s.exterior.coords[:-1],True)+"".join(_d(r.coords[:-1],True) for r in s.interiors if shapely.Polygon(r).area>=least)
    return out
def _spread(items,gap,most):
    # the first labels win; a later one too close to them is left out
    got=[]
    for x,y,t in items:
        if all(math.hypot(x-a,(y-b)*2)>=gap for a,b,_ in got): got.append((x,y,t))
        if len(got)>=most: break
    return [{"t":t[:40],"at":f"{round(x)},{round(y)}"} for x,y,t in got]
RANK={"city":0,"town":1,"village":2,"suburb":3,"quarter":3,"neighborhood":4,"hamlet":4}
def maps(lat,lon,over):
    k=math.cos(math.radians(lat)); sx,sy=111320*k,-110900
    def flat(w): return shapely.transform(shapely.from_wkb(w),lambda c:np.column_stack([(c[:,0]-lon)*sx,(c[:,1]-lat)*sy]))
    name=lambda r:(r["names"] or {}).get("primary") or ""
    def roads(half): return [(flat(r["geometry"]),r["class"] or "",name(r)) for r in over("theme=transportation/type=segment",["class","subtype","names","geometry"],lat,lon,half/111000/k*1.02) if r["subtype"]=="road" and r["class"] not in SKIP]
    def water(half): return [(flat(r["geometry"]),r["class"] or "") for r in over("theme=base/type=water",["class","geometry"],lat,lon,half/111000/k*1.02)]
    kind=lambda r:r["class"] if r["class"] in RANK else "neighborhood" if r["subtype"] in ("neighborhood","macrohood") else ""
    def names(half): return sorted(((RANK[kind(r)],*(lambda p:(p.x,p.y))(flat(r["geometry"])),name(r)) for r in over("theme=divisions/type=division",["class","subtype","names","geometry"],lat,lon,half/111000/k) if name(r) and kind(r)))
    def draw(half,R,W,L,tol,gap,small):
        box=shapely.box(-half,-half,half,half); by=lambda c:[g for g,x,_ in R if x in c and g.intersects(box)]
        o={"half_m":half,"main":_lines(by(MAIN),box,tol),"mid":_lines(by(MID),box,tol),"small":_lines(by(SMALL),box,tol,least=60) if small else ""}
        o["water"]=_areas([g for g,_ in W if g.geom_type in("Polygon","MultiPolygon") and g.intersects(box)],box,tol,half*half/900)
        o["stream"]=_lines([g for g,c in W if g.geom_type in("LineString","MultiLineString") and (small or c=="river") and g.intersects(box)],box,tol,least=half/6)
        # A dense city holds more roads than the report can carry: the shortest go first, then the detail.
        for part,cls,cap in (("main",MAIN,20000),("mid",MID,24000),("small",SMALL,40000)):
            t=tol
            while len(o[part])>cap and t<half/40: t*=1.4; o[part]=_lines(by(cls),box,t,least=25*t)
        o["labels"]=_spread([(x,y,n) for r,x,y,n in L if abs(x)<half*.8 and abs(y)<half*.9 and math.hypot(x,y)>half*.14],gap,7)
        seen={}
        for g,c,n in R:
            if n and c in MAIN+MID and g.intersects(box):
                q=g.intersection(box); m=q.interpolate(.5,normalized=True) if q.geom_type=="LineString" else q.representative_point()
                if n not in seen or q.length>seen[n][0]: seen[n]=(q.length,m.x,m.y,MAIN.index(c) if c in MAIN else 3)
        o["roads"]=_spread([(x,y,n) for n,(l,x,y,r) in sorted(seen.items(),key=lambda v:(v[1][3],-v[1][0])) if abs(x)<half*.7 and abs(y)<half*.9 and math.hypot(x,y)>half*.12],gap*.9,4)
        return o
    NEAR,WIDE,CLOSE=1150,3300,190  # the customers' 1 km, the wider area, and the lots beside the pin
    with cf.ThreadPoolExecutor(4) as ex:
        rn,wn,ww,lb=ex.submit(roads,NEAR),ex.submit(water,NEAR),ex.submit(water,WIDE),ex.submit(names,WIDE)
        bl=ex.submit(lambda:[flat(b["geometry"]) for b in over("theme=buildings/type=building",["geometry"],lat,lon,CLOSE*1.5/111000/k)])
        rn,wn,ww,lb,bl=[f.result() for f in (rn,wn,ww,lb,bl)]
    rw=[(flat(r["geometry"]),r["class"] or "",name(r)) for r in over("theme=transportation/type=segment",["class","names","geometry"],lat,lon,WIDE/111000/k*1.02) if r["class"] in MAIN+MID]
    out={"near":draw(NEAR,rn,wn,lb,2.5,420,True),"wide":draw(WIDE,rw,ww,lb,8,1100,False)}
    box=shapely.box(-CLOSE,-CLOSE,CLOSE,CLOSE); cl=lambda c:_lines([g for g,x,_ in rn if x in c and g.intersects(box)],box,.6)
    out["close"]={"half_m":CLOSE,"roofs":_areas([g for g in bl if g.geom_type in("Polygon","MultiPolygon")],box,.5,8),"main":cl(MAIN+MID),"small":cl(SMALL+("service","unknown","")),"water":_areas([g for g,_ in wn if g.geom_type in("Polygon","MultiPolygon")],box,.6,20),"stream":_lines([g for g,_ in wn if g.geom_type in("LineString","MultiLineString")],box,.6)}
    return out

# ---------------------------------------------------------------- traffic
# Counts of four-wheel and larger vehicles over 24 hours at 65 places on national roads, 2019, two survey
# days each (traffic_counts.csv). traffic_fit.py fits the line below to them: a road carries more where
# more people live within 5 km. Left out one at a time and guessed from the others, 7 in 10 counts fell
# between half and twice the guess, so that is the range the report shows.
FIT={"a":4.773,"secondary":-.522,"people":.361,"times":2.0}
KIND={"motorway":"Expressway","trunk":"National main road","primary":"National road","secondary":"Provincial or city main road","tertiary":"Local main road","residential":"Neighbourhood street","living_street":"Neighbourhood street","unclassified":"Small road"}
# Where no count of that kind of road was published: the traffic classes used to plan Philippine
# provincial roads (low 250, medium 500, high 2,500 vehicles a day, motorcycles included).
PLAN={"secondary":(500,7500),"tertiary":(250,2500),"unclassified":(0,500),"residential":(0,500),"living_street":(0,250)}
# Roads with their own published count (all vehicles, motorcycles included).
COUNTED=((r"\bedsa\b|epifanio de los santos",407342,2023,"MMDA"),(r"commonwealth ave",407988,2023,"MMDA"),(r"^quezon ave",312486,2023,"MMDA"))
# What draws people: the map's kind of place and a name that says the same, because offices and closed
# places often carry the wrong kind. (kind, map categories, words the name must hold)
DRAWS=(("school","elementary_school|high_school|middle_school|college_university|preschool",r"school|college|universi|academy|institut|kinder|learning cent|day ?care|montessori"),("market or mall","market|shopping_mall|department_store",r"market|palengke|talipapa|\bmall|plaza|\bsm |robinsons|puregold|savemore|gaisano|ayala|greenbelt|glorietta"),("hospital","^hospital$",r"hospital|medical (center|centre|city)|ospital"),("terminal","transit|bus_station|terminal|ferry|airport|train",r"terminal|station|airport|\bport\b|pier|jetty"),("church","church|worship|mosque|cathedral",r"church|chapel|parish|cathedral|mosque|masjid|iglesia|shrine|simbahan"),("city or town hall","city_hall|town_hall|government",r"(city|municipal|town) hall|munisipyo|capitol"),("factory","^manufacturer$|industrial",r"factory|plant\b|industrial|manufactur"))
def rounded(v):
    if v<=0: return 0
    p=10**(len(str(int(v)))-2) if v>=100 else 10
    return int(round(v/p)*p)
# The counts reach places with up to this many people within 5 km. A denser city is outside them, and
# city streets are nothing like provincial roads, so there the report says that no count is published.
DENSE=600000
def road_traffic(cls,name,people5):
    if cls in ("trunk","primary"):
        for rx,n,y,by in COUNTED:
            if re.search(rx,name.lower()): return {"low":n,"mid":n,"high":n,"basis":"counted","year":y,"by":by}
        if people5>DENSE: return {"basis":"none"}
        v=math.exp(FIT["a"]+(FIT["secondary"] if cls=="primary" else 0)+FIT["people"]*math.log(max(people5,0)+1))
        return {"low":rounded(v/FIT["times"]),"mid":rounded(v),"high":rounded(v*FIT["times"]),"basis":"counts","year":2019}
    if cls in PLAN and cls in ("secondary","tertiary") and people5>DENSE/2: return {"basis":"none"}
    if cls in PLAN: return {"low":PLAN[cls][0],"high":PLAN[cls][1],"basis":"class"}
    return None
def traffic(lat,lon,over,people5,places):
    k=math.cos(math.radians(lat)); pt=shapely.Point(lon,lat); found={}
    side=lambda dx,dy:"N NE E SE S SW W NW".split()[int((math.degrees(math.atan2(dx,dy))+382.5)%360//45)]
    for r in over("theme=transportation/type=segment",["class","subclass","subtype","names","geometry"],lat,lon,.03):
        c=r["class"]
        if r["subtype"]!="road" or c not in KIND or r["subclass"] in ("link","driveway","parking_aisle","alley"): continue
        q=shapely.ops.nearest_points(pt,shapely.from_wkb(r["geometry"]))[1]; dx,dy=(q.x-lon)*111e3*k,(q.y-lat)*111e3; m=math.hypot(dx,dy); n=(r["names"] or {}).get("primary") or ""
        # A piece with no name gives way to a named piece of the same kind at most 100 m farther.
        if m<=3000 and (c not in found or m+(0 if n else 100)<found[c][0]+(0 if found[c][1] else 100)): found[c]=(m,n,side(dx,dy))
    rows=[]
    for c,(m,n,sd) in sorted(found.items(),key=lambda v:v[1][0]):
        t=road_traffic(c,n,people5)
        if t: rows.append({"name":n,"class":c,"label":KIND[c],"m":round(m),"side":sd,**t})
    # The road at the lot, then the nearest road that carries through traffic, then one busier than that.
    order=list(KIND); beside=rows[:1]; main=[x for x in rows[1:] if order.index(x["class"])<order.index(rows[0]["class"]) and order.index(x["class"])<=4]
    # One road can carry two classes (EDSA is both): it is listed once.
    pick=beside+main[:1]+[x for x in main[1:] if order.index(x["class"])<order.index(main[0]["class"]) and not (x["name"] and x["name"]==main[0]["name"])][:1]
    if pick and pick[0]["m"]<=60: pick[0]["beside"]=True
    with open(os.path.join(HERE,"traffic_counts.csv"),encoding="utf-8") as f: C=list(csv.DictReader(f))
    near=sorted((math.hypot((float(r["lat"])-lat)*111,(float(r["lon"])-lon)*111*k),r) for r in C)[:2] if C else []
    near=[{"place":r["town"]+", "+r["province"],"km":round(d),"vehicles":round((int(r["day1"])+int(r["day2"]))/2)} for d,r in sorted(near,key=lambda x:x[0])]
    draws,seen,kinds=[],set(),collections.Counter()
    for m,sd,n,cat in places:
        low=n.lower(); kind=next((t for t,rx,words in DRAWS if re.search(rx,cat) and re.search(words,low)),None)
        if kind and low not in seen and m<=1000 and not re.search(r"\b(old|former|closed)\b",low):
            seen.add(n.lower()); kinds[kind]+=1
            if kinds[kind]<=(3 if kind=="school" else 2): draws.append({"name":n[:80],"kind":kind,"m":m,"side":sd})  # the nearest few of each kind
    return {"roads":pick,"counted_near":near,"draws":draws[:8],"draws_by_kind":dict(kinds),"tested":{"counts":len(C),"in_range_pct":70}}

# ---------------------------------------------------------------- where people live
def people_grid(A,S_=.00125):  # S_: the grid square of loc.py
    # The population map within 1 km of the pin as one digit a square (0 none, 9 the fullest), rows from the north.
    c=A.n//2; h=8; a=A.pop[c-h:c+h+1,c-h:c+h+1][::-1]; top=float(a.max())
    d=np.where(a>0,np.clip(np.ceil(9*np.sqrt(a/top)),1,9),0).astype(int) if top>0 else np.zeros_like(a,int)
    return {"n":2*h+1,"cell":f"{round(S_*111320*A.k)},{round(S_*110900)}","rows":" ".join("".join(map(str,r)) for r in d)}

def scene(lat,lon,today,over,A,people5,table=None,homes=None,town=""):
    # Every part stands alone: one that cannot be read is left out and named, and the report says so.
    out={}; missing=[]; k=math.cos(math.radians(lat))
    side=lambda dx,dy:"N NE E SE S SW W NW".split()[int((math.degrees(math.atan2(dx,dy))+382.5)%360//45)]
    P=sorted((round(A.km(p)*1000),side((p[1]-lon)*k,p[0]-lat),p[2],p[3] or p[5]) for p in A.P if A.km(p)<=1 and p[7]>=(.75 if people5>DENSE else .5))  # a city centre collects places put there by mistake, so only sure ones count
    # Every place within a walk, with where it stands in metres, for the way in.
    spots=[((p[1]-lon)*111320*k,(lat-p[0])*110900,p[2],p[3] or p[5]) for p in A.P if A.km(p)<=1.2 and p[2] and p[7]>=(.75 if people5>DENSE else .5)]
    with cf.ThreadPoolExecutor(5) as ex:
        import drivers  # malls, factories, ports and the rest that bring people: drivers.py beside this file
        import access   # the nearest road, the way from the main road, who can reach the pin: access.py beside this file
        jobs={"drivers":ex.submit(drivers.drivers,lat,lon,table,people5),"photo":ex.submit(photo,lat,lon,today),"maps":ex.submit(maps,lat,lon,over),"traffic":ex.submit(traffic,lat,lon,over,people5,P),"people":ex.submit(people_grid,A),"access":ex.submit(lambda:access.access(lat,lon,over,homes,A.fine,spots,access.centre(lat,lon,over,town),people5))}
        for n,j in jobs.items():
            try: out[n]=j.result()
            except Exception as e: missing.append(n)
    if missing: out["missing"]=missing
    return out
