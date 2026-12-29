# The areas a customer can choose: only spots where the automatic report comes out sure ("medium", the highest it
# gives before a person has checked it). The form's drop-downs and its map read this file, and so does the server.
#
#   python tools/location/sure.py data/location-snapshot/sure.json
#
# Beside it, country.npz: the same dots with their people and the shops of each kind around them. loc.py reads it when a
# pin has too few similar places nearby, or is a busy centre: then it is compared with the whole country.
#
# It asks the questions of quick_report.js and loc.py for every dot of 0.0025 degree (about 280 m) in the country that
# has enough on the map: 175 places within 1 km, enough similar places (near, or in the whole country), the map as full
# as theirs, and no visitor area (visitors are not counted). A figure must pass with MARGIN to spare, since
# the customer's pin can be 200 m from the middle of the dot. On 27 December 2026 the same rule without the margin gave
# the answer of the real report at all 72 test places. When a rule changes in quick_report.js or loc.py, change it here.
#
# A barangay is on the list when at least half of its people live at sure spots, or 500 of them (then only that part
# can be chosen, and its entry ends with a 1). Pharmacies are counted with the FDA's licence list (official.py), which
# does not add to how full the map is. Its name and borders are PSA's
# (PSGC), from github.com/faeldon/philippines-json-maps (MIT). Its pin starts on dry land: the report makes nothing for a
# pin in a river. About three minutes; run it with each release of the map.
#
# Two more files come out beside it, for the lighter report that every other lived-in barangay can order:
#   need.json    for each kind of business, the people who live around its shops where the map is thin (under ENOUGH
#                places within 1 km): the level three in four of them pass, and the middle one. loc.py reads it at a
#                thinly mapped pin. There the mapped shops of the region stand in its few well-mapped centres, so their
#                own figures set the bar far too high (a town centre of 4,700 people heard "too few people" for a bakery).
#   areas/       every barangay where people live, a file for each province: its name, where its pin starts (the dry
#                point nearest to its most lived-in dot), the people within 1 km of that, how many kinds of small
#                business have enough people there and how many are on the low side, and which report it gets
#                (2 full, 1 full in part of it, 0 lighter). The form's lists read them.
#   find.json    the names of all of them in one file, read when a customer starts to type a barangay or a town.
import sys,os,re,io,csv,json,math,time,zipfile,hashlib,urllib.request,collections,numpy as np
ARGS=sys.argv[1:]; sys.argv=sys.argv[:1]
import loc,rasterio,shapely,pyarrow.dataset as ds,concurrent.futures as cf
from multiprocessing import get_context
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.windows import from_bounds
from scipy.signal import fftconvolve
from access import NOT_WATER
from country import Country,TOLS
from listed import listed
from rightkind import misplaced,right
import official
BORDERS=("https://github.com/faeldon/philippines-json-maps/releases/download/v1.1.1/geojson-hires.zip","d6aedda878af0884f112d992183639df61f5e74af380cf71a589055f9437a348","PSGC 2026-3q")
LAT0,LON0,NY,NX,D=4.0,116.0,7000,4600,.0025
MARGIN=1.06; SHARE=.5; ENOUGH=175  # ENOUGH: js/location_shops.js
PART=500  # a barangay where fewer than half live at sure dots is still listed when this many people do: in part
STAY=["hotel/inn","private pool/resort","vacation rental/campsite"]  # LODGING in quick_report.js
NEED_FROM=100  # a kind gets a line in need.json when this many of its shops stand in thinly mapped places
def disc(km):
    m=int(km/111/D)+2; t=(np.arange((2*m+1)*5)-((2*m+1)*5-1)/2)/5*D*111; k=math.cos(math.radians(12.5))
    return (np.hypot(t[:,None],t[None,:]*k)<=km).reshape(2*m+1,5,2*m+1,5).mean(axis=(1,3)).astype("float32")
def ring(g,km): return np.clip(fftconvolve(g,disc(km),mode="same"),0,None).astype("float32")
def grid(la,lo): return np.histogram2d(la,lo,bins=[NY,NX],range=[[LAT0,LAT0+NY*D],[LON0,LON0+NX*D]])[0].astype("float32")

# ---- the country's borders, places and people ----
def borders():
    z=urllib.request.urlopen(BORDERS[0],timeout=300).read()
    if hashlib.sha256(z).hexdigest()!=BORDERS[1]: raise SystemExit("The file of borders is not the one this program knows")
    z=zipfile.ZipFile(io.BytesIO(z)); prov,town,B={},{},[]
    for n in z.namelist():
        f=n.split("/")[-1]
        if not f.startswith(("provdists-","municities-","bgysubmuns-")): continue
        for x in json.loads(z.read(n))["features"]:
            p=x["properties"]
            if f[0]=="p": prov[p["adm2_psgc"]]=p["adm2_en"]
            elif f[0]=="m": town[p["adm3_psgc"]]=p["adm3_en"]
            elif p.get("geo_level")=="SubMun": town[p["adm4_psgc"]]=p["adm4_en"]
            elif p.get("geo_level")=="Bgy" and x["geometry"]: B.append((p["adm2_psgc"],p["adm3_psgc"],p["adm4_psgc"],p["adm4_en"],shapely.make_valid(shapely.geometry.shape(x["geometry"]))))
    return prov,town,B
def tile(q):
    # The places of one square degree, sorted out as in loc.Area: listed, open, once each, in the right town.
    la,lo,rows,provinces=q; P,seen=[],set()
    for p in listed(rows.to_pylist()):
        n=((p["names"] or {}).get("primary") or ""); a,o=p["bbox"]["ymin"],p["bbox"]["xmin"]; t=p["taxonomy"] or {}
        key=(re.sub(r"\W","",n.lower())[:14],round(a/.003),round(o/.003))
        if p["confidence"]<.5 or "closed" in (p["operating_status"] or "") or key in seen: continue
        seen.add(key); P.append((a,o,n,p["basic_category"] or "",((p["addresses"] or [{}])[0] or {}).get("locality") or "",t.get("primary") or "","",p["confidence"],p["id"][:8]))  # the places of loc.Area
    def kind(p,b):
        c,w=loc.B[b][:2]; c=c.split(); filed=p[3] in c or p[5] in c
        return (filed or re.search(w,p[2].lower())) and right(b,p[2],p[5] or p[3],not filed)
    gone=misplaced(P,math.cos(math.radians(la+.5)),provinces); P=[p for p in P if p not in gone]; here=lambda p:la<=p[0]<la+1 and lo<=p[1]<lo+1
    # Licensed shops join the count of their kind, and the map's own that are the same shop leave it (official.py).
    O=official.merge(P,lambda b:[p for p in P if kind(p,b)],(la-.05,la+1.05,lo-.05,lo+1.05)); K=list(loc.B)
    return [(p[0],p[1],[i for i,b in enumerate(K) if kind(p,b) and id(p) not in O.get(b,((),))[0]],True) for p in P if here(p)]+[(p[0],p[1],[K.index(b)],False) for b,(_,more) in O.items() for p in more if here(p)]
def places():
    b=lambda k:ds.field("bbox",k); loc.table("theme=places/type=place",["id"],13.8,121,.0001); R=.05
    T=loc.SETS["theme=places/type=place"].to_table(columns=["id","names","basic_category","taxonomy","confidence","bbox","operating_status","addresses","sources"],filter=(b("xmin")>LON0)&(b("xmin")<LON0+NX*D)&(b("ymin")>LAT0)&(b("ymin")<LAT0+NY*D))
    x,y=(T.column("bbox").combine_chunks().field(f).to_numpy() for f in ("xmin","ymin")); provinces={r["province"] for r in loc.census() if r["province"]}
    def work():
        for la in range(4,22):
            for lo in range(116,128):
                m=(x>lo-R)&(x<lo+1+R)&(y>la-R)&(y<la+1+R)
                if m.any(): yield la,lo,T.filter(m),provinces
    with get_context("spawn").Pool(os.cpu_count()) as p: out=[r for part in p.imap(tile,work()) for r in part]
    # Where every place stands, and for each kind of business the places that are one.
    # and which of them the map itself holds: only those say how full the map is.
    return np.array([r[:2] for r in out],dtype="float64"),[np.array([i for i,r in enumerate(out) if k in r[2]],dtype="int64") for k in range(len(loc.B))],np.array([r[3] for r in out],dtype=bool)
def people(q):
    la,lo=q
    for turn in range(4):
        try:
            with rasterio.open(loc.POP) as r: a=r.read(1,window=from_bounds(lo,la,lo+1,la+1,r.transform),out_shape=(3600,3600),boundless=True,fill_value=0)
            break
        except Exception:
            if turn==3: raise
            time.sleep(2+3*turn)
    return la,lo,np.where(np.isfinite(a)&(a>0),a,0).astype("float32").reshape(400,9,400,9).sum(axis=(1,3))[::-1]

# ---- the dots every other spot of the country can be held against (country.py) ----
def table(path,A,R,X,of_kind,towns):
    # Every dot with 120 places or more within 1 km, one in 3 of those with 60, one in 20 of the rest where 1,000 people live.
    i,j=np.nonzero((A>0)&(R["p1"]>=1000)); n1=R["n1"][i,j]; w=np.where(n1>=120,1,np.where(n1>=60,3,20)); k=(i*7+j*3)%w==0; i,j,w=i[k],j[k],w[k]
    n=np.zeros((len(i),len(loc.B)),"uint16"); G=np.zeros((NY+40,NX+40),"float32"); at=(((X-(LAT0,LON0))/D).astype(int)+20).T
    for b,(name,v) in enumerate(loc.B.items()):
        y,x=at[:,of_kind[b]]; np.add.at(G,(y,x),1); q=disc(v[2]); m=len(q)//2
        n[:,b]=sum(q[r,c]*G[i+20+r-m,j+20+c-m] for r,c in np.argwhere(q>0)).round(); G[y,x]=0
    figures=lambda g,k: np.round(k(g[i,j])).astype("uint16")
    np.savez_compressed(path,release=loc.rel.split("/")[-1],lat0=LAT0,lon0=LON0,step=D,kinds=list(loc.B),row=i.astype("uint16"),col=j.astype("uint16"),w=w.astype("uint8"),town=towns[A[i,j]].astype("uint16"),
        p1=figures(R["p1"],lambda g:4000*np.log(g+1)),p5=figures(R["p5"],lambda g:4000*np.log(g+1)),n05=figures(R["n05"],lambda g:g),t3=figures(R["t3"],lambda g:g),n=n)
    return len(i)

# ---- the people a shop of each kind has around it where the map is thin (need.json) ----
def need(path,P,R,X,of_kind):
    i,j=np.clip(((X-(LAT0,LON0))/D).astype(int),0,(NY-1,NX-1)).T; thin=R["n1"][i,j]<ENOUGH; rings={1:R["p1"]}; out={}
    for k,(b,v) in enumerate(loc.B.items()):
        if v[2] not in rings: rings[v[2]]=ring(P,v[2])
        s=of_kind[k][thin[of_kind[k]]]; a=rings[v[2]][i[s],j[s]]
        if len(a)>=NEED_FROM: out[b]=[len(a),*(loc.rounded(x) for x in np.quantile(a,[.25,.5]))]
    out["sari-sari store"]=[0,loc.ONE_FOR,loc.ONE_FOR]  # as in loc.py: one for every 87 people
    with open(path,"w",encoding="utf-8") as f: json.dump({"v":1,"release":loc.rel.split("/")[-1],"made":time.strftime("%Y-%m-%d"),"thin_under":ENOUGH,"kinds":out},f,separators=(",",":"))
    return out,rings

# ---- one dot ----
def start(rings,land):
    global R,L1,L5,LAND; R=rings; L1,L5=np.log(R["p1"]+1),np.log(R["p5"]+1); LAND=Country(land)
def similar(q):
    # As loc.data: how many similar places around, how close a match, what their map holds and how many places to stay.
    i,j=q; w=round(.35/D); a,c=slice(max(0,i-w),i+w+1),slice(max(0,j-w),j+w+1); p1=R["p1"][a,c]; d1,d5=np.abs(L1[a,c]-L1[i,j]),np.abs(L5[a,c]-L5[i,j]); busy=R["n05"][i,j]; n05=R["n05"][a,c]
    y=(np.arange(a.start,a.start+p1.shape[0])[:,None]-i)*D*111; x=(np.arange(c.start,c.start+p1.shape[1])[None,:]-j)*D*111*math.cos(math.radians(LAT0+i*D))
    far=(p1>0)&(y*y+x*x>25); as_busy=far&(n05>=.5*busy-1)&(n05<=2.5*busy+60)
    for tol in TOLS:
        alike=far&(d1<math.log(tol))&(d5<math.log(tol)); m=alike&as_busy; n=int(m.sum())*4  # loc.py counts squares half as wide
        if n>=600: break
    here=float(R["t3"][i,j]); near=(n,tol,float(np.median(R["t3"][a,c][alike])) if alike.any() else 0,sum(float(np.quantile(np.round(R[s][a,c][m]),.75)) for s in STAY) if n else 0)
    if not wide(near,here,MARGIN)[1]: return near,None
    f=LAND.like(LAT0+(i+.5)*D,LON0+(j+.5)*D,R["p1"][i,j],R["p5"][i,j],busy,here)
    return near,f and (len(f["dots"])*4,f["tolerance"],f["usual"],sum(float(np.quantile(LAND.count(f["dots"],s),.75)) for s in STAY))
def many(qs): return [similar(q) for q in qs]
def wide(near,here,margin):
    # Can this spot be compared with what is near it, and can it be compared with the whole country? Close to a limit: both.
    n,tol,usual,stay=near; slack=1 if margin==1 else 1.3; centre=lambda x: x>=500 and x>=2*usual
    return n>=100/slack and not centre(here/margin),n<100*slack or centre(here*margin)
def sure(near,land,here,n1,p1,stay,margin=MARGIN):
    """What keeps a spot off the list, as words; nothing when the report would be sure."""
    lo,hi=here/margin,here*margin; s=stay*margin; out=[]
    if n1/margin<ENOUGH: out.append("thin")
    for view,far in zip((near,land),(False,True)):
        if not wide(near,here,margin)[far]: continue
        if not view: out.append("few"); continue
        n,tol,usual,stay_usual=view
        if n<100 or (far and tol>2): out.append("few")
        if usual and lo<.5*usual: out.append("cover")
        if s>=12 and (s>2*stay_usual or s>=4*p1/1000) and s>=3*p1/1000: out.append("visitors")
        if 15*min(1,lo/usual if usual else .5)+{1.25:10,1.5:8,2:5,3:2}[tol]-5<11.5: out.append("data")
    return out

# ---- the pin a barangay starts with ----
def water():
    # Rivers, ponds and the sea as areas: the report makes nothing for a pin that stands in one (access.standing).
    b=lambda k:ds.field("bbox",k); loc.table("theme=base/type=water",["id"],13.8,121,.0001)
    T=loc.SETS["theme=base/type=water"].to_table(columns=["class","geometry"],filter=(b("xmin")>LON0)&(b("xmax")<LON0+NX*D)&(b("ymin")>LAT0)&(b("ymax")<LAT0+NY*D))
    g=shapely.from_wkb(T.column("geometry").to_numpy(zero_copy_only=False)); kind=np.array([c or "" for c in T.column("class").to_pylist()])
    return shapely.STRtree(g[(shapely.get_dimensions(g)==2)&~np.isin(kind,NOT_WATER)])
FIVE=np.array([((a+.5)/5,(b+.5)/5) for a in range(5) for b in range(5)])
shown=lambda x:(round(x.y,5),round(x.x,5))
def start_at(cells,people,g,wet):
    """The dry point nearest to the middle of a barangay's people at its sure dots, 25 tries to a dot and inside the
    barangay where that can be; None when all of it is water."""
    c=np.array(cells,float); w=np.asarray(people,float)+1e-6; m=((c+.5)*w[:,None]).sum(0)/w.sum()
    q=(c[:,None]+FIVE).reshape(-1,2); q=q[np.argsort(((q-m)**2).sum(1),kind="stable")]; pt=shapely.points(LON0+q[:,1]*D,LAT0+q[:,0]*D)
    shapely.prepare(g); outside=None
    for k in range(0,len(pt),50):  # nearly always one of the nearest
        near=pt[k:k+50]; dry=np.ones(len(near),bool); dry[wet.query(near,predicate="dwithin",distance=.0002)[0]]=False; good=dry&shapely.contains(g,near)
        if good.any(): return shown(near[np.argmax(good)])
        if outside is None and dry.any(): outside=near[np.argmax(dry)]
    return outside and shown(outside)

# ---- names as people say them ----
def tidy(prov,town):
    prov=re.sub(r"\s*\(Not a Province\)","",prov); prov="Metro Manila" if prov.startswith("NCR") else re.sub(r"^City of (.+)$",r"\1 City",prov)
    if town=="City of Manila": return prov,"Manila"
    m=re.match(r"City of (.+)$",town); return prov,m[1]+" City" if m else town
def main(out):
    t=time.time(); say=lambda *a:print(*a,round(time.time()-t),"s",flush=True)
    with cf.ThreadPoolExecutor(8) as ex:
        first=ex.submit(borders); X,of_kind,mapped=places(); say(f"{mapped.sum():,} places on the map, {(~mapped).sum():,} from licence lists"); P=np.zeros((NY,NX),"float32"); S=grid(X[mapped,0],X[mapped,1])
        Q=[(la,lo) for la in range(4,22) for lo in range(116,128) if S[max(0,(la-4)*400-80):(la-3)*400+80,max(0,(lo-116)*400-80):(lo-115)*400+80].any()]
        for la,lo,a in ex.map(people,Q):
            i,j=(la-4)*400,(lo-116)*400; h,w=min(400,NY-i),min(400,NX-j)
            if h>0 and w>0: P[i:i+h,j:j+w]=a[:h,:w]
        prov,town,B=first.result()
    say(f"{P.sum():,.0f} people, {len(B):,} barangays")
    A=rasterize([(b[4],i+1) for i,b in enumerate(B)],out_shape=(NY,NX),transform=from_origin(LON0,LAT0+NY*D,D,D),dtype="int32")[::-1]
    # Each town's people are set to its census count of 2024, with the limits of loc.Area.to_census.
    codes=np.array([0]+[b[1] for b in B]); ts=np.unique(codes); ti=np.searchsorted(ts,codes)[A]; on=np.bincount(ti.ravel(),P.ravel(),len(ts)); count={int(r["code"]):int(r["people_2024"]) for r in loc.census()}
    P*=np.array([q if .4<=(q:=count.get(int(c),0)/n if n>0 else 0)<=2.5 else 1 for c,n in zip(ts,on)],"float32")[ti]
    R={"p1":ring(P,1),"p5":ring(P,5),"n1":ring(S,1),"n05":ring(S,.5),"t3":ring(S,3),**{b:ring(grid(*X[of_kind[k]].T),1) for k,b in enumerate(loc.B) if b in STAY}}
    land=os.path.join(os.path.dirname(os.path.abspath(out)),"country.npz"); say(f"{table(land,A,R,X,of_kind,np.unique(codes,return_inverse=True)[1]):,} dots to compare with, {os.path.getsize(land)/1e6:.1f} MB")
    dots=np.argwhere((R["n1"]>=ENOUGH)&(A>0)); say(f"{len(dots):,} dots to look at"); why=collections.Counter(); G=np.zeros((NY,NX),bool)
    with get_context("fork").Pool(os.cpu_count(),start,(R,land)) as p: found=[x for part in p.imap(many,[dots[k:k+200] for k in range(0,len(dots),200)]) for x in part]
    for (i,j),f in zip(dots,found):
        bad=sure(*f,*(float(R[k][i,j]) for k in ("t3","n1","p1")),sum(float(R[s][i,j]) for s in STAY)); G[i,j]=not bad; why[bad[0] if bad else "sure"]+=P[i,j]
    # The barangays. One smaller than a dot (a city block in Manila) is judged by the dot its middle stands in.
    n=len(B)+1; all_=np.bincount(A.ravel(),P.ravel(),n); ok=np.bincount(A.ravel(),(P*G).ravel(),n); of=collections.defaultdict(list)
    for i,j in np.argwhere(G): of[A[i,j]].append((int(i),int(j)))
    T=collections.defaultdict(list); used=set(); wet=water(); full={}
    for k,(p2,p3,p4,name,g) in enumerate(B,1):
        mid=g.representative_point(); at=(int((mid.y-LAT0)/D),int((mid.x-LON0)/D))
        whole=all_[k]<=0 or ok[k]>=SHARE*all_[k]
        if all_[k]>0: cells=of[k] if whole or ok[k]>=PART else []
        else: cells=[at] if G[at] else []
        if not cells: continue
        pin=start_at(cells,[P[c] for c in cells],g,wet)
        if not pin: continue
        # Manila's barangays only have numbers, so its districts stand in for the town.
        part=town.get(p4//1000*1000) if p4//1000*1000!=p3 else None; pn,tn=tidy(prov.get(p2,""),town[p3])
        runs=[]
        for i,j in sorted(cells):
            if runs and runs[-3]==i and runs[-2]+runs[-1]==j: runs[-1]+=1
            else: runs+=[i,j,1]
        T[pn,f"{tn} ({part.split(' I/')[0]})" if part else tn].append([re.sub(r"\s*\((Pob\.?|Poblacion)\)"," (Poblacion)",name),*pin,runs,*([] if whole else [1])]); used|=set(cells); full[k]=(pin,2 if whole else 1)
    order=lambda s:[int(x) if x.isdigit() else x.lower() for x in re.split(r"(\d+)",s)]
    towns=[[p,tn,sorted(T[p,tn],key=lambda b:order(b[0]))] for p,tn in sorted(T)]
    with open(out,"w",encoding="utf-8") as f: json.dump({"v":1,"release":loc.rel.split("/")[-1],"made":time.strftime("%Y-%m-%d"),"borders":BORDERS[2],"lat0":LAT0,"lon0":LON0,"step":D,"towns":towns},f,ensure_ascii=False,separators=(",",":"))
    say(f"{sum(len(x[2]) for x in towns):,} barangays ({sum(len(b)>4 for x in towns for b in x[2]):,} of them in part) in {len(towns)} towns of {len({x[0] for x in towns})} provinces; people at sure spots {sum(P[c] for c in used)/P.sum():.1%}; {os.path.getsize(out)/1e3:.0f} KB;")
    print("people at dots with enough places:",{k:f"{v/P.sum():.1%}" for k,v in why.most_common()})
    # ---- need.json and areas/: every barangay where people live ----
    here=os.path.dirname(os.path.abspath(out)); line,rings=need(os.path.join(here,"need.json"),P,R,X,of_kind); say(f"need.json: {len(line)} kinds;")
    micro=[(rings[v[2]],*line[b][1:]) for b,v in loc.B.items() if b not in loc.BIGGER and b in line]
    # The most lived-in dot of each barangay: the one of its own dots with the most people within 500 m.
    i,j=np.nonzero((A>0)&(P>0)); o=np.lexsort((-rings[.5][i,j],A[i,j])); i,j=i[o],j[o]; first=np.r_[True,A[i,j][1:]!=A[i,j][:-1]]; best={int(A[a,c]):(int(a),int(c)) for a,c in zip(i[first],j[first])}
    S=collections.defaultdict(lambda:collections.defaultdict(list)); none=0
    for k,(p2,p3,p4,name,g) in enumerate(B,1):
        if k in full: pin,mark=full[k]; c=(int((pin[0]-LAT0)/D),int((pin[1]-LON0)/D))
        else:
            mid=g.representative_point(); c=best.get(k) or (int((mid.y-LAT0)/D),int((mid.x-LON0)/D)); mark=0
            if not (0<=c[0]<NY and 0<=c[1]<NX) or R["p1"][c]<1: none+=1; continue  # nobody on the population map
            pin=start_at([c],[1],g,wet)
            if not pin: none+=1; continue
        part=town.get(p4//1000*1000) if p4//1000*1000!=p3 else None; pn,tn=tidy(prov.get(p2,""),town[p3])
        S[pn][f"{tn} ({part.split(' I/')[0]})" if part else tn].append([re.sub(r"\s*\((Pob\.?|Poblacion)\)"," (Poblacion)",name),*pin,loc.rounded(R["p1"][c]),sum(1 for g_,lo,mid in micro if g_[c]>=mid),sum(1 for g_,lo,mid in micro if lo<=g_[c]<mid),mark])
    folder=os.path.join(here,"areas"); os.makedirs(folder,exist_ok=True); slug=lambda p:re.sub(r"[^a-z0-9]+","-",p.lower()).strip("-"); index=[]
    for f in os.listdir(folder): os.remove(os.path.join(folder,f))
    for pn in sorted(S):
        rows=[[tn,sorted(S[pn][tn],key=lambda b:order(b[0]))] for tn in sorted(S[pn])]; index.append([pn,slug(pn),sum(len(r[1]) for r in rows),sum(b[6]>0 for r in rows for b in r[1])])
        with open(os.path.join(folder,slug(pn)+".json"),"w",encoding="utf-8") as f: json.dump({"v":1,"province":pn,"towns":rows},f,ensure_ascii=False,separators=(",",":"))
    with open(os.path.join(folder,"index.json"),"w",encoding="utf-8") as f: json.dump({"v":1,"release":loc.rel.split("/")[-1],"made":time.strftime("%Y-%m-%d"),"kinds":len(micro),"provinces":index},f,ensure_ascii=False,separators=(",",":"))
    # find.json: the same names in one file, so the form can find a barangay as it is typed (js/location_find.js).
    with open(os.path.join(here,"find.json"),"w",encoding="utf-8") as f: json.dump({"v":1,"provinces":[[pn,[[tn,"|".join(b[0] for b in sorted(S[pn][tn],key=lambda b:order(b[0])))] for tn in sorted(S[pn])]] for pn in sorted(S)]},f,ensure_ascii=False,separators=(",",":"))
    say(f"areas/: {sum(x[2] for x in index):,} barangays in {len(index)} provinces, {sum(x[3] for x in index):,} of them with the full report; {none:,} with nobody on the population map or no dry point;")
if __name__=="__main__": main(ARGS[0])
