# The roads of the whole country as small pictures, so the page can tell a customer before they pay that
# a pin has no road (js/location_report.js, step 1). No outside service is asked and no pin is sent.
#
#   python tools/location/ways.py data/location-snapshot/ways [LAT LON]    all tiles, or the one of a pin
#
# One PNG for each half degree, named by its south-west corner ("13.5_121.0.png"), with a margin of 0.01
# degree on every side. A dot is 0.0005 degree (about 55 m) and holds 0 no way, 1 a path or a dirt track,
# 2 a road for cars, 3 a main road. Expressways are left out: nobody can stop there. Run it again with each new
# release of the map, about every three months. Needs the packages of requirements.txt.
import sys,os,json,time,math,numpy as np
sys.argv,ARGS=sys.argv[:1],sys.argv[1:]
import loc,shapely,rasterio.features,pyarrow.dataset as ds,concurrent.futures as cf
from rasterio.transform import from_origin
from PIL import Image
D,STEP,EDGE=.5,.0005,.01
WAY={**dict.fromkeys(("path","footway","pedestrian","steps","cycleway","bridleway","track"),1),**dict.fromkeys(("residential","living_street","unclassified","service","unknown"),2),**dict.fromkeys(("trunk","primary","secondary","tertiary"),3)}
def rows(la,lo,size):
    b=lambda k:ds.field("bbox",k); e=EDGE+.001
    t=loc.SETS["theme=transportation/type=segment"].to_table(columns=["class","access_restrictions","road_flags","geometry"],filter=(ds.field("subtype")=="road")&(b("xmin")<lo+size+e)&(b("xmax")>lo-e)&(b("ymin")<la+size+e)&(b("ymax")>la-e))
    shut=np.array([any(a["access_type"]=="denied" and not any((a["when"] or {}).values()) and not a["between"] for a in x or []) for x in t["access_restrictions"].to_pylist()],bool)
    off=np.array([bool({"is_abandoned","is_under_construction"}&{v for f in x or [] for v in f["values"] or []}) for x in t["road_flags"].to_pylist()],bool)
    v=np.array([WAY.get(c or "unknown",0) for c in t["class"].to_pylist()]); k=(v>0)&~shut&~off
    return shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)[k]),v[k]
def tile(la,lo,G,V,out):
    n=round((D+2*EDGE)/STEP); box=shapely.box(lo-EDGE,la-EDGE,lo+D+EDGE,la+D+EDGE); i=shapely.intersects(G,box) if len(G) else []
    if not np.any(i): return None
    o=np.argsort(V[i],kind="stable")  # the bigger road is drawn last, on top
    a=rasterio.features.rasterize(zip(G[i][o],V[i][o]),(n,n),transform=from_origin(lo-EDGE,la+D+EDGE,STEP,STEP),dtype="uint8")
    p=Image.fromarray(a,"P"); p.putpalette([255,255,255,200,190,180,120,110,100,20,17,15]+[0]*756); f=os.path.join(out,f"{la:.1f}_{lo:.1f}.png"); p.save(f,"PNG",bits=2,optimize=True)
    return f"{la:.1f}_{lo:.1f}",os.path.getsize(f)
def block(q):
    la,lo,only,out=q; G,V=rows(la,lo,1)
    return [x for x in (tile(la+i*D,lo+j*D,G,V,out) for i in(0,1) for j in(0,1) if only is None or only==(la+i*D,lo+j*D)) if x] if len(G) else []
if __name__=="__main__":
    out=ARGS[0]; os.makedirs(out,exist_ok=True); loc.table("theme=transportation/type=segment",["id"],13.8,121,.0001)
    if len(ARGS)>2: la,lo=(math.floor(float(x)/D)*D for x in ARGS[1:3]); Q=[(math.floor(la),math.floor(lo),(la,lo),out)]
    else: Q=[(la,lo,None,out) for la in range(4,22) for lo in range(116,128)]
    with cf.ThreadPoolExecutor(4) as ex: got=dict(x for r in ex.map(block,Q) for x in r)
    if len(ARGS)<=2: json.dump({"release":loc.rel.split("/")[-1],"made":time.strftime("%Y-%m-%d"),"tiles":sorted(got)},open(os.path.join(out,"index.json"),"w"),separators=(",",":"))
    print(len(got),"tiles,",round(sum(got.values())/1e6,1),"MB")
