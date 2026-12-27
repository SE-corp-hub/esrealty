# How customers reach the pin: the nearest road a car can use, the way from the main road and the town
# centre, who can get there on foot and by road, who already passes, and which places nearby bring people.
# Used by scene.py for `loc.py full`. It works on the road network of the open map (Overture, from
# OpenStreetMap), not on straight lines: two places 200 m apart across a river can be 5 km apart by road.
#
# access(lat, lon, over, A, places, town) returns {"facts": …, "map": …}; `over` is loc.over.
# Everything it says is limited to what is on the map. A new or private road can be missing.
import math,re,collections,concurrent.futures as cf,numpy as np,shapely,shapely.ops
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra,connected_components
from scipy.spatial import cKDTree

# Speeds in km an hour on a normal day, stops included. They are planning figures of our own, so every
# time in the report says "about". A city centre halves them.
SPEED={"motorway":60,"trunk":40,"primary":35,"secondary":30,"tertiary":25,"unclassified":18,"residential":18,"living_street":12,"service":12,"unknown":12,"track":8}
LABEL={"trunk":"National main road","primary":"National road","secondary":"Provincial or city main road","tertiary":"Local main road","residential":"Neighbourhood street","living_street":"Neighbourhood street","unclassified":"Small road","service":"Service road","unknown":"Small road","track":"Dirt track","path":"Footpath","footway":"Footpath","pedestrian":"Walking street","steps":"Steps","cycleway":"Footpath","bridleway":"Footpath"}
MAIN=("trunk","primary","secondary"); LOCAL="tertiary"
ONFOOT=("path","footway","pedestrian","steps","cycleway","bridleway")
WALK=75      # metres a minute on foot (4.5 km an hour)
AT,SETBACK,OFF=40,120,400   # metres from the middle of the road to the pin: at the lot, set back, off the road, none
ROUGH=("unpaved","dirt","gravel")
SIDES="N NE E SE S SW W NW".split()

def _side(x,y): return SIDES[int((math.degrees(math.atan2(x,-y))+382.5)%360//45)]  # x east, y south, as on the maps
def _d(line,tol):
    # A line as an SVG path in whole metres, the same way scene.py writes them.
    p=[(round(x),round(y)) for x,y in line.simplify(tol).coords]; q=[p[0]]
    for a in p[1:]:
        if a!=q[-1]: q.append(a)
    return "" if len(q)<2 else f"M{q[0][0]} {q[0][1]}"+"".join(f"l{b[0]-a[0]} {b[1]-a[1]}" for a,b in zip(q,q[1:]))
def _paths(lines,box,tol,least=0):
    if not lines: return ""
    u=shapely.union_all([g for g in (l.intersection(box) for l in lines) if not g.is_empty])
    if u.geom_type=="MultiLineString": u=shapely.ops.linemerge(u)
    parts=[g for g in getattr(u,"geoms",[u]) if g.geom_type=="LineString" and g.length>=least]
    return "".join(_d(g,tol) for g in sorted(parts,key=lambda g:-g.length))

def _rules(r):
    # What the map says about using a road: closed, no cars, private.
    shut=nocar=private=False
    for a in r.get("access_restrictions") or []:
        w={k:v for k,v in (a.get("when") or {}).items() if v}
        if "as_private" in (w.get("recognized") or []): private=True
        elif a.get("access_type")=="denied" and not w and not a.get("between"): shut=True
        elif a.get("access_type")=="denied" and set(w)=={"mode"} and {"motor_vehicle","car"}&set(w["mode"]): nocar=True
    if private: shut=False  # closed to others, open to those let in: a gated street
    return shut,nocar,private
def _flags(r): return {v for f in r.get("road_flags") or [] for v in f.get("values") or []}

class Net:
    """The roads around the pin as a network. Lengths in metres, the pin at 0,0, x east and y south."""
    def __init__(s,rows,flat):
        s.seg=[]; s.walls=[]; ids={}; U=[];V=[];L=[];E=[];A0=[];A1=[]
        rows=[r for r in rows if r["geometry"] is not None]
        geo=flat(shapely.from_wkb([r["geometry"] for r in rows])) if rows else []
        for r,g in zip(rows,geo):
            if g.geom_type!="LineString" or g.length<=0: continue
            kind,cls=r["subtype"],r["class"] or "unknown"
            if kind=="rail":
                if not {"is_tunnel","is_bridge"}&{v for f in r.get("rail_flags") or [] for v in f.get("values") or []}: s.walls.append((g,"railway"))
                continue
            if kind!="road": continue
            F=_flags(r); shut,nocar,private=_rules(r)
            if {"is_abandoned","is_under_construction"}&F or shut or (cls not in SPEED and cls not in ONFOOT): continue
            high={"is_bridge","is_tunnel"}&F
            if cls=="motorway" and not high: s.walls.append((g,"expressway"))
            surf=((r.get("road_surface") or [{}])[0] or {}).get("value") or ""
            i=len(s.seg); s.seg.append({"g":g,"class":cls,"name":(r["names"] or {}).get("primary") or "","car":cls in SPEED and not nocar,"foot":cls!="motorway" and not (cls=="trunk" and r.get("subclass")=="link"),"private":private,"rough":surf in ROUGH or (cls=="track" and surf!="paved"),"surface":"rough" if surf in ROUGH or (cls=="track" and surf!="paved") else "paved" if surf=="paved" else "","high":bool(high),"link":r.get("subclass")=="link"})
            cut=sorted({(round(min(1,max(0,c["at"])),9),c["connector_id"]) for c in r.get("connectors") or []});
            if not cut or cut[0][0]>1e-6: cut=[(0.0,f"{i}a")]+cut
            if cut[-1][0]<1-1e-6: cut.append((1.0,f"{i}z"))
            for (a,p),(b,q) in zip(cut,cut[1:]):
                if b<=a: continue
                U.append(ids.setdefault(p,len(ids))); V.append(ids.setdefault(q,len(ids))); L.append((b-a)*g.length); E.append(i); A0.append(a); A1.append(b)
        s.u,s.v,s.len,s.of,s.a,s.b=np.array(U,int),np.array(V,int),np.array(L,float),np.array(E,int),np.array(A0,float),np.array(A1,float); s.n=len(ids)
        col=lambda k:np.array([x[k] for x in s.seg]) if s.seg else np.zeros(0,bool)
        s.car,s.foot,s.cls=col("car").astype(bool),col("foot").astype(bool),col("class")
        s.geo=np.array([x["g"] for x in s.seg],dtype=object)
        s.pos=np.zeros((s.n,2))
        for j in range(len(s.u)):
            g=s.geo[s.of[j]]
            for n,t in ((s.u[j],s.a[j]),(s.v[j],s.b[j])):
                q=g.interpolate(t,normalized=True); s.pos[n]=q.x,q.y
    def nearest(s,ok,walls,most=60):
        # The nearest road of a kind, as (metres, road number, point), that can be reached from the pin
        # without crossing a wall (a river, an expressway, a railway), and what stood in front of a nearer one.
        i=np.nonzero(ok)[0]
        if not len(i): return None,None
        P=shapely.Point(0,0); d=shapely.distance(s.geo[i],P); o=np.argsort(d,kind="stable")[:most]; first=None
        for j in o:
            q=shapely.ops.nearest_points(s.geo[i[j]],P)[0]; line=shapely.LineString([(0,0),(q.x,q.y)]); m=float(d[j])
            hit=next((w for g,w in walls if m>1 and g.intersects(line) and (g.geom_type in("LineString","MultiLineString") or g.intersection(line).length>3)),None)
            if hit is None: return (m,int(i[j]),(q.x,q.y)),first
            if first is None: first={"m":round(m),"what":hit}
        return None,first
    def split(s,road,q):
        # A new corner on a road at the point q, so that routes can start there. Returns its number.
        g=s.geo[road]; t=g.project(shapely.Point(q),normalized=True); e=np.nonzero(s.of==road)[0]
        j=next((k for k in e if s.a[k]-1e-9<=t<=s.b[k]+1e-9),e[0]); n=s.n; s.n+=1; s.pos=np.vstack([s.pos,q])
        new=[(s.u[j],n,s.a[j],t),(n,s.v[j],t,s.b[j])]; keep=np.arange(len(s.u))!=j
        s.u=np.r_[s.u[keep],[x[0] for x in new]]; s.v=np.r_[s.v[keep],[x[1] for x in new]]; s.a=np.r_[s.a[keep],[x[2] for x in new]]; s.b=np.r_[s.b[keep],[x[3] for x in new]]
        s.of=np.r_[s.of[keep],[road,road]]; s.len=np.r_[s.len[keep],[max(.01,(x[3]-x[2])*g.length) for x in new]]
        return n
    def graph(s,on,cost,without=None):
        k=on[s.of]
        if without is not None: k=k&(s.u!=without)&(s.v!=without)
        c=cost[k]; u,v=s.u[k],s.v[k]
        # Two roads between the same corners: the cheaper one counts.
        o=np.lexsort((c,np.maximum(u,v),np.minimum(u,v))); a,b=np.minimum(u,v)[o],np.maximum(u,v)[o]; first=np.r_[True,(a[1:]!=a[:-1])|(b[1:]!=b[:-1])] if len(o) else np.zeros(0,bool)
        return coo_matrix((c[o][first],(a[first],b[first])),shape=(s.n,s.n)).tocsr()
    def samples(s,on,dist,step=25):
        # Points along the roads of a kind with their distance from the start, to place homes and shops on the network.
        X=[];D=[]
        for j in np.nonzero(on[s.of])[0]:
            du,dv,l=dist[s.u[j]],dist[s.v[j]],s.len[j]
            if not (np.isfinite(du) or np.isfinite(dv)): continue
            k=max(2,int(l//step)+1); f=np.linspace(0,1,k); pts=shapely.line_interpolate_point(s.geo[s.of[j]],s.a[j]+(s.b[j]-s.a[j])*f,normalized=True)
            X.append(shapely.get_coordinates(pts)); D.append(np.minimum(du+f*l,dv+(1-f)*l))
        return (np.vstack(X),np.concatenate(D)) if X else (np.zeros((0,2)),np.zeros(0))
    def back(s,pred,start,end):
        # The corners from `end` back to `start`.
        p=[end]
        while p[-1]!=start:
            q=pred[p[-1]]
            if q<0: return None
            p.append(int(q))
        return p
    def edge(s,on,cost,a,b):
        k=np.nonzero(on[s.of]&(((s.u==a)&(s.v==b))|((s.u==b)&(s.v==a))))[0]; return int(k[np.argmin(cost[k])])
    def piece(s,j,a,b):
        lo,hi=s.a[j]+(s.b[j]-s.a[j])*a,s.a[j]+(s.b[j]-s.a[j])*b; return shapely.ops.substring(s.geo[s.of[j]],lo,hi,normalized=True)

# Places that bring people on foot: (kind, the map's kinds, words the name must hold; a map often files an
# office or a closed shop under the wrong kind, so the big ones need a name that says the same).
BRINGS=(("mall","shopping_mall|department_store",r"\bmall|plaza|\bsm |robinsons|gaisano|ayala|puregold|walter ?mart|megamall|galleria|arcade|market ?place|town ?cent|greenbelt|glorietta|landmark|citymall|nccc"),
("market","farmers_market|^market$|public_market",r"market|palengke|talipapa|merkado"),
("school","elementary_school|high_school|middle_school|preschool|^school$|place_of_learning",r"school|academy|institut|kinder|learning cent|day ?care|montessori|college"),
("college","college_university",r"college|universi|institut|polytechnic"),
("terminal","transit|bus_station|terminal|ferry|train_station",r"terminal|station|\bport\b|pier|jetty|wharf"),
("hospital","^hospital$",r"hospital|medical (center|centre|city)|ospital"),
("church","church|worship|mosque|cathedral",r"church|chapel|parish|cathedral|mosque|masjid|iglesia|shrine|simbahan|kapilya"),
("hall","city_hall|town_hall|government_office|community_cent",r"(city|municipal|town|barangay|brgy\.?) hall|munisipyo|capitol|barangay"),
("grocery","supermarket|grocery|convenience",r""),
("food","restaurant|fast_food|^cafe$|coffee_shop|bakery|eatery",r""),
("bank","^bank|credit_union|^atm|pawn|money_transfer|remittance",r"bank|\bbdo\b|\bbpi\b|rcbc|cebuana|lhuillier|palawan|western union|\batm|pawnshop|coop|union"),
("gas","gas_station|fuel",r"petron|shell|caltex|phoenix|seaoil|unioil|cleanfuel|jetti|flying ?v|\bptt\b|total|rephil|gas|fuel"),
("health","pharmacy|drug_?store|clinic|doctor",r""))
ORDER=[k for k,_,_ in BRINGS]
def kind_of(cat,name):
    low=name.lower()
    if re.search(r"\b(old|former|closed)\b",low): return None
    return next((k for k,rx,words in BRINGS if re.search(rx,cat or "") and re.search(words,low)),None)

NOT_WATER=("swimming_pool","fountain","reflecting_pool","wastewater","water_storage","basin")  # sure.py keeps its pins out of the rest
def standing(lat,lon,over):
    # What the pin stands on: water, a small island, or land where a business is limited.
    out={}; p=shapely.Point(lon,lat); k=math.cos(math.radians(lat))
    def on(theme): return [(r["subtype"] or "",r["class"] or "",(r["names"] or {}).get("primary") or "",g) for r in over("theme=base/type="+theme,["class","subtype","names","geometry"],lat,lon,.0004) for g in [shapely.from_wkb(r["geometry"])] if g.geom_type in("Polygon","MultiPolygon") and g.contains(p)]
    with cf.ThreadPoolExecutor(4) as ex: water,land,use,infra=ex.map(on,("water","land","land_use","infrastructure"))
    wet=[x for x in water if x[1] not in NOT_WATER]
    if wet: x=min(wet,key=lambda x:x[3].area); out["water"]={"kind":x[1] or x[0] or "water","name":x[2]}
    size=lambda g:max((g.bounds[2]-g.bounds[0])*111*k,(g.bounds[3]-g.bounds[1])*111)
    isle=sorted((size(x[3]),x[2]) for x in land if x[1] in("island","islet"))
    if isle and isle[0][0]<=40: out["island"]={"name":isle[0][1] or "a small island","km":round(isle[0][0],1)}
    latin=lambda n:n if re.search(r"[A-Za-z]{3}",n) else ""  # a few names on the map are in another script
    for sub,kind in (("military","military land"),("protected","protected area"),("cemetery","cemetery")):
        hit=[x for x in use if x[0]==sub or x[1]==sub]
        if hit: x=min(hit,key=lambda x:(not latin(x[2]),x[3].area)); out["inside"]={"kind":kind,"name":latin(x[2])}; break
    if "inside" not in out:
        hit=[x for x in infra if x[0]=="airport" and x[1]!="heliport"]
        if hit: out["inside"]={"kind":"airport","name":hit[0][2]}
    return out

def centre(lat,lon,over,name=""):
    # The centre of the pin's town as (metres east, metres south, name): the one with the town's own name, else the nearest.
    k=math.cos(math.radians(lat)); T=[]; plain=lambda t:re.sub(r"[^a-z]","",re.sub(r"\b(city|of|municipality)\b","",t.lower()))
    for r in over("theme=divisions/type=division",["subtype","class","names","geometry","country"],lat,lon,.25):
        n=(r["names"] or {}).get("primary") or ""
        if r["country"]=="PH" and r["subtype"]=="locality" and r["class"] in("town","city") and n:
            g=shapely.from_wkb(r["geometry"]); x,y=(g.x-lon)*111320*k,(lat-g.y)*110900; T.append((not(name and plain(n)==plain(name)),math.hypot(x,y),x,y,n))
    return min(T)[2:] if T else None

COLS=["class","subclass","subtype","names","geometry","connectors","access_restrictions","road_flags","road_surface"]
def access(lat,lon,over,homes=None,people=None,places=(),town=None,people5=0):
    """homes: [(x,y)] centres of house-size roofs within 1 km. people: (points, counts) of the population
    map around the pin. places: [(x,y,name,category)]. town: (x,y,name) of the town centre. All in metres."""
    k=math.cos(math.radians(lat)); sx,sy=111320*k,-110900
    flat=lambda g:shapely.transform(g,lambda c:np.column_stack([(c[:,0]-lon)*sx,(c[:,1]-lat)*sy]))
    H=.03; rows=over("theme=transportation/type=segment",COLS,lat,lon,H)
    wet=[(flat(shapely.from_wkb(r["geometry"])),r["class"] or "") for r in over("theme=base/type=water",["class","geometry"],lat,lon,.012)]
    walls=[(g,"the sea" if c in("ocean","sea","bay","strait") else "a lake" if c in("lake","reservoir","lagoon") else "a river" if c in("river","canal") else "water") for g,c in wet if (g.geom_type in("Polygon","MultiPolygon") and c not in("swimming_pool","fountain","reflecting_pool") and not g.contains(shapely.Point(0,0))) or (g.geom_type in("LineString","MultiLineString") and c in("river","canal"))]
    N=Net(rows,flat); facts={"level":"none"}; out={"facts":facts}
    if not len(N.seg): return out|{"map":_draw(N,wet,None,[],None,[],3300)}
    walls+=[w for w in N.walls if w[0].distance(shapely.Point(0,0))<4000]
    street=np.array([x["car"] and x["class"] not in("motorway","track") and not x["high"] and not (x["link"] and x["class"]=="trunk") for x in N.seg])
    track=N.cls=="track"; path=np.isin(N.cls,ONFOOT)&N.foot
    car,over_car=N.nearest(street,walls); trk,_=N.nearest(track&N.car,walls); foot,_=N.nearest(path,walls)
    m=car[0] if car else 9e9
    level="road" if m<=AT else "setback" if m<=SETBACK else "track" if trk and trk[0]<=AT else "path" if foot and foot[0]<=AT else "off" if m<=OFF else "none"
    facts["level"]=level
    start=trk if level=="track" else car or trk or foot
    if over_car and over_car["m"]<=OFF and (not car or over_car["m"]<m-30): facts["blocked"]=over_car
    if not N.cls[N.car&(N.cls!="track")].size: facts["no_cars"]=True
    if foot and level not in("road","setback") and foot[0]<=OFF: facts["path_m"]=round(foot[0])
    if trk and level not in("road","setback") and trk[0]<=OFF: facts["track_m"]=round(trk[0])
    if not start: return out|{"map":_draw(N,wet,None,[],None,[],3300)}
    gap,road,q=start; S=N.seg[road]
    facts["road"]={"m":round(gap),"side":_side(*q),"at":f"{round(q[0])},{round(q[1])}","name":S["name"],"class":S["class"],"label":LABEL[S["class"]],**({"surface":S["surface"]} if S["surface"] else {}),**({"private":True} if S["private"] else {})}
    pin=N.split(road,q); slow=2 if people5>600000 else 1
    speed=np.array([SPEED.get(x["class"],4)*(.6 if x["rough"] and x["class"]!="track" else 1)/slow for x in N.seg])*1000/60
    drive=N.len/speed[N.of]; wheels=N.car if S["car"] else (N.car|N.foot)
    # Where the roads near the pin do not lead to a main road inside the window, a wider one is read, once.
    time,pred=dijkstra(N.graph(wheels,drive),directed=False,indices=pin,return_predecessors=True)
    ends=lambda cls:np.unique(np.r_[N.u[np.isin(N.cls[N.of],cls)],N.v[np.isin(N.cls[N.of],cls)]]).astype(int)
    def closest(cls):
        e=ends(cls); e=e[e!=pin] if S["class"] not in cls else np.array([pin]); e=e[np.isfinite(time[e])] if len(e) else e
        return int(e[np.argmin(time[e])]) if len(e) else None
    away=math.hypot(town[0],town[1]) if town else None
    need=max(away+2500 if away and away<=12000 else 0,11000 if closest(MAIN) is None else 0)
    if need>H*111000*.95 and len(rows)<9000:
        N=Net(over("theme=transportation/type=segment",COLS,lat,lon,min(.13,need/111000/k)),flat)
        street=np.array([x["car"] and x["class"] not in("motorway","track") and not x["high"] and not (x["link"] and x["class"]=="trunk") for x in N.seg])
        again=[i for i in np.nonzero(shapely.distance(N.geo,shapely.Point(q))<.5)[0] if N.seg[i]["class"]==S["class"]]
        road=int(again[0]); S=N.seg[road]; pin=N.split(road,q)
        speed=np.array([SPEED.get(x["class"],4)*(.6 if x["rough"] and x["class"]!="track" else 1)/slow for x in N.seg])*1000/60; drive=N.len/speed[N.of]; wheels=N.car if S["car"] else (N.car|N.foot)
        time,pred=dijkstra(N.graph(wheels,drive),directed=False,indices=pin,return_predecessors=True)
    def route(end):
        # From `end` to the pin: metres, minutes, the roads in order, how much is rough or private, and the line.
        p=N.back(pred,pin,end)
        if p is None: return None
        E=[N.edge(wheels,drive,a,b) for a,b in zip(p,p[1:])]; steps=[]; rough=0; gate=0; g=[]
        for j in E:
            x=N.seg[N.of[j]]; name=x["name"] or LABEL[x["class"]]; l=float(N.len[j]); g.append(N.piece(j,0,1)); rough+=l*x["rough"]; gate+=l*x["private"]
            if steps and steps[-1]["name"]==name: steps[-1]["m"]+=l
            else: steps.append({"name":name,"named":bool(x["name"]),"label":LABEL[x["class"]],"m":l})
        whole=sum(x["m"] for x in steps); keep=[]
        for x in steps:  # a few metres of another road at a corner are not a step
            if keep and (x["m"]<max(25,.04*whole) or keep[-1]["name"]==x["name"]): keep[-1]["m"]+=x["m"]
            else: keep.append(x)
        return {"m":round(whole),"min":max(1,round(float(time[end]))),"steps":[{**{a:b for a,b in x.items() if a!="named"},"m":round(x["m"]),**({} if x["named"] else {"plain":True})} for x in keep],"rough_m":round(rough),"private_m":round(gate),"line":g}
    way=None; big=closest(MAIN); kind=MAIN
    if big is None: big=closest((LOCAL,)); kind=(LOCAL,)
    if big is not None:
        way=route(big); at=[i for i in N.of[(N.u==big)|(N.v==big)] if N.cls[i] in kind] or [road]; best=max(at,key=lambda i:(bool(N.seg[i]["name"]),-list(kind).index(N.cls[i]))); x=N.seg[best]
        facts["main"]={"name":x["name"],"label":LABEL[x["class"]],"class":x["class"],"m":0 if big==pin else way["m"],"min":0 if big==pin else way["min"],"at":f"{round(N.pos[big][0])},{round(N.pos[big][1])}","steps":[] if big==pin else way["steps"][:6]}
        for a in ("rough_m","private_m"):
            if big!=pin and way[a]>=30: facts["main"][a]=way[a]
    centre=None
    if town:
        i=np.nonzero(np.isfinite(time[:N.n]))[0]; d=np.hypot(N.pos[i,0]-town[0],N.pos[i,1]-town[1]); j=int(i[np.argmin(d)]) if len(i) else None
        if j is not None and d.min()<=700:
            centre=j; facts["town"]={"name":town[2],"m":round(float(_metres(N,wheels,drive,pred,pin,j))+float(d.min())),"min":max(1,round(float(time[j])))}
        else: facts["town"]={"name":town[2],"straight_m":round(away)}
    # A road with one way out: take the pin out of the network and see whether one side is a pocket.
    g=N.graph(wheels,drive,without=pin); _,comp=connected_components(g,directed=False); sides=[int(n) for n in np.r_[N.v[N.u==pin],N.u[N.v==pin]]]; sides=[n for n in sides if n!=pin]
    if len(sides)==2 and comp[sides[0]]!=comp[sides[1]]:
        # The piece of road that touches the pin counts too: a long road with no side street is not a dead end.
        size=[float(N.len[wheels[N.of]&(comp[N.u]==comp[n])&(N.u!=pin)&(N.v!=pin)].sum()+N.len[((N.u==pin)&(N.v==n))|((N.v==pin)&(N.u==n))].min()) for n in sides]
        if min(size)<1500: facts["dead_end"]={"behind_m":round(min(size))}
    # The roads the pin is on, joined together: a small piece with no main road means the map shows no way in.
    if big is None:
        _,whole=connected_components(N.graph(wheels,drive),directed=False); facts["cut_off"]={"km":round(float(N.len[wheels[N.of]&(whole[N.u]==whole[pin])].sum())/1000,1)}
    # On foot: every street but the expressway, every path, and the last metres to the pin.
    steps_=dijkstra(N.graph(N.foot,N.len),directed=False,indices=pin)+gap if S["foot"] else np.full(N.n,np.inf)
    X,D=N.samples(N.foot,np.where(steps_<=1700,steps_,np.inf)); tree=cKDTree(X) if len(X) else None
    def afoot(P,reach=120):
        if tree is None or not len(P): return np.full(len(P),np.inf)
        d,i=tree.query(np.asarray(P,float),distance_upper_bound=reach); r=np.full(len(P),np.inf); ok=np.isfinite(d); r[ok]=D[i[ok]]+d[ok]; return r
    if homes is not None and len(homes)>=20:
        w=afoot(homes); facts["homes"]={"walk10":int((w<=10*WALK).sum()),"walk15":int((w<=15*WALK).sum()),"km1":len(homes)}
    if people is not None:
        # Customers are the people within 1 km who can walk here along a street or a path.
        near1=np.hypot(people[0][:,0],people[0][:,1])<=1000; P,C=people[0][near1],people[1][near1]
        w=afoot(P); facts["walkers"]={**{f"min{t}":int(C[w<=t*WALK].sum()) for t in (5,10,15)},"km1":int(C.sum())}
        # Who passes: everyone within 1 km takes the quickest way to the town centre, or to the main road when
        # the centre is far; the people whose way runs over this spot are counted. The rule behind it
        # (movement follows the shortest routes) explained 47% to 74% of the walking counted in two parts of London.
        goal=centre if centre is not None and centre!=pin else big if big not in (None,pin) else None
        # In a big city people go to many places, not to one centre, so there the figure would mean nothing.
        if goal is not None and level!="path" and people5<=600000:
            t2,p2=dijkstra(N.graph(wheels,drive),directed=False,indices=goal,return_predecessors=True); i=np.nonzero(np.isfinite(t2))[0]
            if len(i):
                d,j=cKDTree(N.pos[i]).query(P,distance_upper_bound=500); ok=np.isfinite(d); load=np.zeros(N.n); np.add.at(load,i[j[ok]],C[ok])
                for n in i[np.argsort(-t2[i])]:
                    if p2[n]>=0: load[p2[n]]+=load[n]
                # The busiest way within 30 m of the pin counts: a road drawn as two one-way lines is one road to a shop.
                by=np.nonzero(wheels[N.of]&(shapely.distance(N.geo[N.of],shapely.Point(q))<=30))[0]; best=load[pin]
                for e in by:
                    a,b=N.u[e],N.v[e]; c=a if p2[a]==b else b if p2[b]==a else None
                    if c is not None and load[c]>best and N.piece(e,0,1).distance(shapely.Point(q))<=30: best=load[c]
                facts["pass"]={"people":int(best),"of":int(C.sum()),"to":"town" if goal==centre else "main"}
    near=[]; walk=afoot([(p[0],p[1]) for p in places],150); within={5:0,10:0}
    for p,w in sorted(zip(places,walk),key=lambda z:z[1]):
        if w>10*WALK: break
        within[10]+=1; within[5]+=w<=5*WALK; c=kind_of(p[3],p[2])
        if c and p[2].lower() not in {x["name"].lower() for x in near}: near.append({"name":p[2][:80],"kind":c,"m":round(float(w)),"min":max(1,math.ceil(w/WALK)),"at":f"{round(p[0])},{round(p[1])}"})
    # The strongest crowd makers first, at most two of a kind, then in the order a walker meets them.
    seen=collections.Counter(); pick=[]
    for x in sorted(near,key=lambda x:(ORDER.index(x["kind"])>=8,x["m"])):
        seen[x["kind"]]+=1
        if seen[x["kind"]]<=2 and len(pick)<10: pick.append(x)
    facts["near"]=sorted(pick,key=lambda x:x["m"]); facts["shops_walk"]={"min5":int(within[5]),"min10":int(within[10])}
    inside=[]
    for j in np.nonzero(N.foot[N.of])[0]:
        a,b,l=steps_[N.u[j]],steps_[N.v[j]],N.len[j]; r=10*WALK
        if a+l<=r or b+l<=r or (a<=r and b<=r): inside.append(N.piece(j,0,1))
        elif a<r: inside.append(N.piece(j,0,(r-a)/l))
        elif b<r: inside.append(N.piece(j,1-(r-b)/l,1))
    line=way["line"] if way and big!=pin else []
    reach=max([450]+[max(abs(c) for c in g.bounds)*1.12 for g in line]+[max(abs(float(c)) for c in x["at"].split(","))*1.12 for x in facts["near"]]+[abs(c)*1.25 for c in q])
    return out|{"map":_draw(N,wet,q if gap>8 else None,line,town,inside,min(3300,round(reach/50)*50))}
def _metres(N,on,cost,pred,start,end):
    p=N.back(pred,start,end); return sum(N.len[N.edge(on,cost,a,b)] for a,b in zip(p,p[1:]))
def _draw(N,wet,q,line,town,walk,half):
    # The access map: roads by size, the streets within ten minutes on foot, the way in from the main road, and the missing piece.
    box=shapely.box(-half,-half,half,half); tol=max(1,half/320); by=lambda cls:[x["g"] for x in N.seg if x["class"] in cls and x["g"].intersects(box)]
    o={"half_m":half,"main":_paths(by(("motorway","trunk","primary")),box,tol),"mid":_paths(by(("secondary","tertiary")),box,tol),"small":_paths(by(("residential","living_street","unclassified","service","unknown")),box,tol,half/60),"track":_paths(by(("track",)+ONFOOT),box,tol,half/40)}
    areas=[shapely.make_valid(g).intersection(box) for g,_ in wet if g.geom_type in("Polygon","MultiPolygon") and g.intersects(box)]; water=""
    for g in areas:
        for x in getattr(g,"geoms",[g]):
            if x.geom_type=="Polygon" and x.area>=half*half/900:
                e=x.simplify(tol).exterior; water+=_d(e,0)+"z" if len(e.coords)>3 else ""
    o["water"]=water; o["stream"]=_paths([g for g,_ in wet if g.geom_type in("LineString","MultiLineString") and g.intersects(box)],box,tol,half/8)
    o["way"]=_paths(line,box,tol/2) if line else ""; o["walk"]=_paths(walk,box,tol) if walk else ""
    for part,cap in (("small",36000),("walk",30000),("track",12000),("mid",20000),("main",16000)):
        t=tol
        while len(o[part])>cap and t<half/30:
            t*=1.5; g=walk if part=="walk" else by({"small":("residential","living_street","unclassified","service","unknown"),"track":("track",)+ONFOOT,"mid":("secondary","tertiary"),"main":("motorway","trunk","primary")}[part]); o[part]=_paths(g,box,t,12*t)
    if q: o["gap"]=f"{round(q[0])},{round(q[1])}"
    if town: o["town"]=f"{round(town[0])},{round(town[1])}"
    names={}
    for x in N.seg:
        if x["name"] and x["class"] in("trunk","primary","secondary","tertiary","residential","unclassified") and x["g"].intersects(box):
            g=x["g"].intersection(box); r=("trunk","primary","secondary","tertiary","unclassified","residential").index(x["class"]); c=g.interpolate(.5,normalized=True) if g.geom_type=="LineString" else g.representative_point()
            if abs(c.x)<half*.72 and abs(c.y)<half*.9 and math.hypot(c.x,c.y)>half*.15 and (x["name"] not in names or g.length>names[x["name"]][1]): names[x["name"]]=(r,g.length,c.x,c.y)
    got=[]
    for n,(r,l,x,y) in sorted(names.items(),key=lambda v:(v[1][0],-v[1][1])):
        if all(math.hypot(x-a,(y-b)*2)>=half*.42 for a,b,_ in got): got.append((x,y,n))
        if len(got)>=5: break
    o["roads"]=[{"t":t[:40],"at":f"{round(x)},{round(y)}"} for x,y,t in got]
    return o
