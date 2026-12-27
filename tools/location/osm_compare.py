# TRIAL BRANCH ONLY. How many shops OpenStreetMap has that our map lacks, at every town centre of the country.
import sys,json,re,collections,numpy as np,osmium
from scipy.spatial import cKDTree
F=sys.argv[1]; sys.argv=sys.argv[:1]
FOOD={"restaurant","cafe","fast_food","bar","pub","food_court","ice_cream"}; OTHER={"pharmacy","fuel","bank","clinic","dentist","doctors","veterinary","internet_cafe","car_wash","money_transfer","bureau_de_change","driving_school","kindergarten","marketplace"}
def kind(t):
    s,a=t.get("shop"),t.get("amenity")
    if s and s not in("no","vacant"): return s
    if a in FOOD: return "food"
    if a in OTHER: return a
    if t.get("craft"): return "craft"
    if t.get("tourism") in("hotel","guest_house","hostel","motel","resort"): return "hotel"
O=[]
class H(osmium.SimpleHandler):
    def node(s,n):
        k=kind(n.tags) if len(n.tags) else None
        if k and n.location.valid(): O.append((n.location.lat,n.location.lon,k,n.tags.get("name","")))
    def way(s,w):
        k=kind(w.tags) if len(w.tags) else None
        if k:
            try: q=w.nodes[0].location; O.append((q.lat,q.lon,k,w.tags.get("name","")))
            except Exception: pass
H().apply_file(F,locations=True); print("OSM shops",len(O),"with a name",sum(1 for o in O if o[3]),collections.Counter(o[2] for o in O).most_common(25),flush=True)
import loc,pyarrow.dataset as ds
b=lambda k:ds.field("bbox",k); loc.table("theme=places/type=place",["id"],13.8,121,.0001)
T=loc.SETS["theme=places/type=place"].to_table(columns=["bbox","names","operating_status","sources","basic_category"],filter=(b("xmin")>116)&(b("xmin")<127.5)&(b("ymin")>4)&(b("ymin")<21.5)&(ds.field("confidence")>=.5)).to_pylist()
T=[r for r in T if "closed" not in (r["operating_status"] or "")]; print("our map",len(T),collections.Counter((r["sources"] or [{}])[0].get("dataset") for r in T).most_common(8),flush=True)
C=json.load(open("tools/location/centres.json")); K=np.cos(np.radians(12.5)); xy=lambda L:np.array([(p[0]*111,p[1]*111*K) for p in L])
norm=lambda n:re.sub(r"[^a-z0-9]","",(n or "").lower())
A=[(r["bbox"]["ymin"],r["bbox"]["xmin"]) for r in T]; N=[norm((r["names"] or {}).get("primary")) for r in T]; ta,to=cKDTree(xy(A)),cKDTree(xy(O))
W=ta.query_ball_point(xy(O),.25); new=[]
for o,w in zip(O,W):
    n=norm(o[3]); new.append(not n or not any(N[i] and (n[:7]==N[i][:7] or (len(n)>5 and n in N[i]) or (len(N[i])>5 and N[i] in n)) for i in w))
R=[]
for c,w,a in zip(C,to.query_ball_point(xy([(c[4],c[5]) for c in C]),1),ta.query_ball_point(xy([(c[4],c[5]) for c in C]),1)):
    k=collections.Counter(O[i][2] for i in w if new[i]); R.append([len(a),len(w),sum(1 for i in w if new[i]),sum(1 for i in w if new[i] and O[i][3]),dict(k.most_common(4))])
print("new to us in the whole country",sum(new),"with a name",sum(1 for n,o in zip(new,O) if n and o[3]))
for i in range(0,len(R),150): print("##"+json.dumps(R[i:i+150],separators=(",",":")))
