# How the traffic range in the report was made, and how to check it again:
#
#   python tools/location/traffic_fit.py
#
# traffic_counts.csv holds the counts of the JICA and DPWH "Summary of Traffic Count Survey Result"
# (https://openjicareport.jica.go.jp/pdf/12341624_01.pdf): 65 places on national roads, 2019, vehicles
# with four wheels or more over 24 hours, on two survey days. Motorcycles and tricycles were not counted.
# lat and lon are the town centre, not the count station. people_5km comes from the population map.
import csv, math, os, numpy as np, rasterio
from rasterio.windows import from_bounds
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR")
POP="/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/hrsl-cogs/hrsl_general/hrsl_general-latest.vrt"
F=os.path.join(os.path.dirname(os.path.abspath(__file__)),"traffic_counts.csv")
def people(la,lo,R=5):
    k=math.cos(math.radians(la)); h=(R+.5)/111
    with rasterio.open(POP) as f:
        w=from_bounds(lo-h/k,la-h,lo+h/k,la+h,f.transform); a=f.read(1,window=w,boundless=True); t=f.window_transform(w)
    y,x=np.indices(a.shape); d=np.hypot((t.f+(y+.5)*t.e-la)*111,(t.c+(x+.5)*t.a-lo)*111*k)
    return float(np.where(a>0,a,0)[d<=R].sum())
if __name__=="__main__":
    with open(F,encoding="utf-8") as f: rows=list(csv.DictReader(f))
    for r in rows:
        if not r["people_5km"]: r["people_5km"]=round(people(float(r["lat"]),float(r["lon"]))); print("people within 5 km of",r["town"],r["people_5km"])
    with open(F,"w",encoding="utf-8",newline="") as f: w=csv.DictWriter(f,rows[0].keys()); w.writeheader(); w.writerows(rows)
    y=np.log([(int(r["day1"])+int(r["day2"]))/2 for r in rows]); X=np.column_stack([np.ones(len(y)),[r["road_class"]=="secondary" for r in rows],np.log([float(r["people_5km"])+1 for r in rows])])
    b=np.linalg.lstsq(X,y,rcond=None)[0]; e=[]
    for i in range(len(y)):  # each count guessed from the others
        k=np.arange(len(y))!=i; e.append(abs(y[i]-X[i]@np.linalg.lstsq(X[k],y[k],rcond=None)[0]))
    e=np.array(e); print("fit: a %.3f, secondary %.3f, people %.3f"%tuple(b)); print("half of the guesses are within x%.2f, 7 in 10 within x%.2f; %.0f%% fall between half and twice"%(math.exp(np.median(e)),math.exp(np.quantile(e,.7)),100*(e<=math.log(2)).mean()))
