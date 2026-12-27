# How full the map is, for the whole country, as one small picture. The page reads it to tell a customer
# BEFORE they pay that a spot has too little on the map for a good report (js/location_screen.js).
#
#   python tools/location/cover.py data/location-snapshot/cover.png
#
# A dot is 0.01 degree (about 1.1 km). 0 nobody lives there (sea, forest), 1 thin, 2 fair, 3 full. The rule is the one of
# snapshot.py and of the refund check in loc.py: the shops and places within 3 km, against places of the same part of
# the country with as many people within 1 km and 5 km. Thin is under half of theirs, or under 500 people within 3 km.
# Run it with each new release of the map, about every three months. Needs the packages of requirements.txt.
import sys,os,json,math,time,numpy as np
sys.argv,ARGS=sys.argv[:1],sys.argv[1:]
import loc,rasterio,pyarrow.dataset as ds,concurrent.futures as cf
from rasterio.windows import from_bounds
from scipy.signal import fftconvolve
from scipy.spatial import cKDTree
from PIL import Image
LAT0,LON0,NY,NX,D=4.0,116.0,1750,1150,.01
def ring(g,km):
    m=int(km/111/D)+2; t=(np.arange((2*m+1)*5)-((2*m+1)*5-1)/2)/5*D*111; k=math.cos(math.radians(12.5))
    w=(np.hypot(t[:,None],t[None,:]*k)<=km).reshape(2*m+1,5,2*m+1,5).mean(axis=(1,3))
    return np.clip(fftconvolve(g,w,mode="same"),0,None)
def people(q):
    # One square degree of the population map, added up to dots of 0.01 degree.
    la,lo=q
    for turn in range(4):
        try:
            with rasterio.open(loc.POP) as r: a=r.read(1,window=from_bounds(lo,la,lo+1,la+1,r.transform),out_shape=(3600,3600),boundless=True,fill_value=0)
            break
        except Exception:
            if turn==3: raise
            time.sleep(2+3*turn)
    a=np.where(np.isfinite(a)&(a>0),a,0).astype("float64")
    return la,lo,a.reshape(100,36,100,36).sum(axis=(1,3))[::-1]
def main(out):
    b=lambda k:ds.field("bbox",k); loc.table("theme=places/type=place",["id"],13.8,121,.0001)
    T=loc.SETS["theme=places/type=place"].to_table(columns=["bbox","confidence","operating_status"],filter=(b("xmin")>LON0)&(b("xmin")<LON0+NX*D)&(b("ymin")>LAT0)&(b("ymin")<LAT0+NY*D)&(ds.field("confidence")>=.5))
    x,y=(np.asarray(T.column("bbox").combine_chunks().field(f)) for f in ("xmin","ymin")); shut=np.array(["closed" in (v or "") for v in T.column("operating_status").to_pylist()])
    S=np.zeros((NY,NX)); np.add.at(S,(((y[~shut]-LAT0)/D).astype(int).clip(0,NY-1),((x[~shut]-LON0)/D).astype(int).clip(0,NX-1)),1); print(len(x),"places",flush=True)
    P=np.zeros((NY,NX)); Q=[(la,lo) for la in range(4,22) for lo in range(116,128) if S[max(0,(la-4)*100-20):(la-3)*100+20,max(0,(lo-116)*100-20):(lo-115)*100+20].any()]
    with cf.ThreadPoolExecutor(4) as ex:
        for la,lo,a in ex.map(people,Q):
            i,j=(la-4)*100,(lo-116)*100; h,w=min(100,NY-i),min(100,NX-j)
            if h>0 and w>0: P[i:i+h,j:j+w]=a[:h,:w]
    print(f"{P.sum():,.0f} people",flush=True)
    P1,P3,P5,T3=ring(P,1),ring(P,3),ring(P,5),ring(S,3); live=P1>20; F=np.stack([np.log(P1+1),np.log(P5+1)],-1); U=np.zeros((NY,NX))
    for i in range(0,NY,50):
        for j in range(0,NX,50):
            here=live[i:i+50,j:j+50]
            if not here.any(): continue
            # Compared with the same part of the country: half a degree and as much again around it.
            a,c=slice(max(0,i-50),i+100),slice(max(0,j-50),j+100); m=live[a,c]; k=min(80,int(m.sum()))
            _,n=cKDTree(F[a,c][m]).query(F[i:i+50,j:j+50][here],k=k); U[i:i+50,j:j+50][here]=np.median(T3[a,c][m][n.reshape(-1,k)],axis=1)
    R=T3/np.maximum(U,1); L=np.where(P3<20,0,np.where((R<.5)|(P3<500),1,np.where(R<.8,2,3))).astype("uint8")
    p=Image.fromarray(L[::-1],"P"); p.putpalette([255,255,255,225,190,170,190,160,130,60,110,70]+[0]*756); p.save(out,"PNG",bits=2,optimize=True)
    json.dump({"release":loc.rel.split("/")[-1],"made":time.strftime("%Y-%m-%d"),"lat0":LAT0,"lon0":LON0,"rows":NY,"cols":NX,"step":D},open(os.path.splitext(out)[0]+".json","w"),separators=(",",":"))
    n=np.bincount(L.ravel(),minlength=4); print(f"thin {n[1]:,}, fair {n[2]:,}, full {n[3]:,} dots; people in thin places {P[L==1].sum()/P.sum():.1%}; {os.path.getsize(out)/1e3:.0f} KB")
if __name__=="__main__": main(ARGS[0])
