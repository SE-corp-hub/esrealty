"""The places of the whole country a spot is held against when too few around it are like it
(tools/location/country.py), on a small made-up country, and the file the monthly job makes."""
import os, sys, tempfile
import numpy as np
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "tools", "location"))
from country import COUNTRY, Country

rows = []   # row, column, stands for, town, people in 1 km, people in 5 km, places in 500 m, places in 3 km, bakeries
def town(no, at, dots, p1, p5, n05, t3, bakeries, w=1):
    rows.extend((at + i // 10, at + i % 10, w, no, p1, p5, n05, t3, bakeries) for i in range(dots))
def made(kinds=("bakery", "laundry")):
    a = np.array(rows, dtype=float); u = lambda k, f=lambda v: v: np.round(f(a[:, k])).astype("uint16")
    path = os.path.join(tempfile.mkdtemp(), "country.npz"); log = lambda v: 4000 * np.log(v + 1)
    np.savez_compressed(path, release="test", lat0=4.0, lon0=116.0, step=.0025, kinds=list(kinds), row=u(0), col=u(1), w=a[:, 2].astype("uint8"), town=u(3),
                        p1=u(4, log), p5=u(5, log), n05=u(6), t3=u(7), n=np.column_stack([a[:, 8], a[:, 8] * 0]).astype("uint16"))
    return Country(path)
where = lambda at: (4 + (at + 2) * .0025, 116 + (at + 5) * .0025)

for i, at in enumerate((1000, 1200, 1400, 1500)): town(i, at, 60, 20000, 90000, 150, 900, 6)    # four busy centres, the pin in the first
for i, at in enumerate((1600, 1700, 1800)): town(10 + i, at, 100, 20000, 90000, 20, 200, 2)     # as many people, few shops
town(20, 2000, 60, 60000, 900000, 150, 900, 9)                                                  # a far bigger city
c = made(); la, lo = where(1000)
hub = c.like(la, lo, 20000, 90000, 150, 1000); quiet = c.like(la, lo, 20000, 90000, 20, 210)
rows.clear(); town(1, 1000, 60, 20000, 90000, 150, 900, 6); town(2, 1200, 60, 20000, 90000, 150, 900, 6); two = made().like(*where(3000), 20000, 90000, 150, 900)
rows.clear(); [town(i, 1000 + 200 * i, 10, 20000, 90000, 20, 200, 2, w=20) for i in range(4)]; many = made().like(*where(3000), 20000, 90000, 20, 200)
rows.clear(); [town(i, 1000 + 200 * i, 20, 34000, 90000, 20, 200, 2) for i in range(4)]; [town(i, 1000 + 200 * i + 50, 90, 52000, 90000, 20, 200, 2) for i in range(4)]; some = made().like(*where(3000), 20000, 90000, 20, 200)
real = Country(); z = np.load(COUNTRY)
checks = [
    ("a busy centre is held against centres as full as itself, not against quiet places with as many people", hub is not None and hub["centre"] and hub["usual"] == 900 and set(c.town[hub["dots"]]) == {1, 2, 3}),
    ("its own surroundings are left out: nothing within 5 km of the pin", hub is not None and 0 not in set(c.town[hub["dots"]])),
    ("a bigger city is not like it", hub is not None and 20 not in set(c.town[hub["dots"]])),
    ("a quiet spot is no centre", quiet is not None and not quiet["centre"] and set(c.town[quiet["dots"]]) >= {10, 11, 12}),
    ("the shops of a kind are read for those dots", quiet is not None and set(c.count(quiet["dots"][c.town[quiet["dots"]] >= 10], "bakery")) == {2.0} and c.count(quiet["dots"], "laundry").sum() == 0),
    ("dots of fewer than three towns are no comparison", two is None),
    ("a dot of the sample stands for as many as it says", many is not None and len(many["dots"]) == 800),
    ("a fair number of close matches is taken before many loose ones", some is not None and some["tolerance"] == 2 and len(some["dots"]) == 80),
    ("the file of the country holds every kind of business once, and all its columns are as long", len(real.kinds) == len(set(real.kinds)) == real.n.shape[1] >= 50 and all(len(z[k]) == len(real.p1) for k in ("row", "col", "w", "town", "p1", "p5", "n05", "t3", "n"))),
    ("and it covers the country: 50,000 dots or more, in 1,000 towns or more", len(real.p1) >= 50000 and len(set(real.town)) >= 1000),
]
for name, ok in checks: print(f"  [{'PASS' if ok else 'FAIL'}] {name}")
print("ALL PASS" if all(ok for _, ok in checks) else "FAILURES PRESENT")
sys.exit(0 if all(ok for _, ok in checks) else 1)
