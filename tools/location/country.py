# The places of the whole country a spot can be held against, for the paid Location Business Report. loc.py asks here when
# too few places around the pin are like it (the busiest spot of its area, a small island), and for a busy centre, whose
# like are the centres of other cities. The figures are in country.npz, which sure.py makes with each monthly map.
import os,math,numpy as np
COUNTRY=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","data","location-snapshot","country.npz")
TOLS=(1.25,1.5,2,3)
class Country:
    """The dots of about 280 m where people live, from country.npz (sure.py makes it with each monthly map): how many live
    within 1 and 5 km, the places on the map within 500 m and 3 km, and the shops of each kind within the distance its
    customers come from. Quiet dots are a sample: `w` says how many each stands for."""
    def __init__(s,path=COUNTRY):
        with np.load(path) as z:
            s.lat,s.lon=z["lat0"]+(z["row"]+.5)*z["step"],z["lon0"]+(z["col"]+.5)*z["step"]; s.p1,s.p5=z["p1"]/4000,z["p5"]/4000
            s.n05,s.t3=z["n05"].astype("int32"),z["t3"].astype("int32"); s.w,s.town,s.kinds,s.n=z["w"],z["town"],[str(k) for k in z["kinds"]],z["n"]
        s.full=np.log(s.t3+1)
    def like(s,lat,lon,p1,p5,busy,t3):
        """The dots like this spot, more than 5 km from it, or None when there are fewer than 25 or they are in fewer than
        3 towns. A busy centre (twice the places of spots with as many people) is held against centres as full as itself:
        their buyers come from outside too."""
        d1,d5=np.abs(s.p1-math.log(p1+1)),np.abs(s.p5-math.log(p5+1)); near=np.nonzero((d1<math.log(TOLS[-1]))&(d5<math.log(TOLS[-1])))[0]; d1,d5=d1[near],d5[near]
        far=np.hypot((s.lat[near]-lat)*111,(s.lon[near]-lon)*111*math.cos(math.radians(lat)))>5; n05=s.n05[near]
        as_busy=(n05>=.5*busy-1)&(n05<=2.5*busy+60); as_full=np.abs(s.full[near]-math.log(t3+1))<math.log(1.5); each=lambda m:np.repeat(near[m],s.w[near[m]])
        middle=lambda a:float(np.median(s.t3[a])) if a.size else 0
        for tol in TOLS:
            alike=far&(d1<math.log(tol))&(d5<math.log(tol)); a=each(alike); centre=bool(t3>=500 and t3>=2*middle(a))
            if centre: alike&=as_full; a=each(alike)
            m=each(alike&as_busy); towns=len(np.unique(s.town[m])) if m.size else 0; enough=m.size>=25 and towns>=3
            if m.size>=150 or (enough and tol>=2): break  # a fair number of close matches says more than many loose ones
        return {"dots":m,"alike":a,"tolerance":tol,"usual":middle(a),"centre":centre,"towns":towns} if enough else None
    def count(s,rows,kind): return s.n[rows,s.kinds.index(kind)].astype(float)
