# The open place list of the Philippines, for the exams in exam.py.
#
#   python tools/location/exams/places.py places-ph.parquet
#
# Reads the open copy of Foursquare OS Places of November 2024 (Apache 2.0, no sign-in) and keeps the rows of the
# Philippines: about 838,000 places with the day the list first saw each, and the day it was marked closed. The file
# is 10 GB, so only the parts that hold the Philippines are read (about 50 MB, a few seconds).
#
# "Marked closed" is what users of an app noted. Most closings are missed, and busy areas are watched more. So the
# exams compare one spot with another. They never give the share of shops that close.
import io, sys, time, threading, urllib.request
from concurrent.futures import ThreadPoolExecutor
import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq

URL = "https://huggingface.co/datasets/do-me/foursquare_places_100M/resolve/main/foursquare_places.parquet"
KEEP = ["fsq_place_id", "name", "latitude", "longitude", "locality", "country", "date_created", "date_refreshed", "date_closed", "fsq_category_labels"]

class Remote(io.RawIOBase):
    """A file on the web that is read a piece at a time."""
    def __init__(s, url):
        s.url, s.at = url, 0
        r = urllib.request.urlopen(urllib.request.Request(url, headers={"Range": "bytes=0-0"}), timeout=60)
        s.size = int(r.headers["Content-Range"].split("/")[1])
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.at
    def seek(s, to, whence=0):
        s.at = to if whence == 0 else s.at + to if whence == 1 else s.size + to
        return s.at
    def read(s, n=-1):
        if n < 0: n = s.size - s.at
        if n == 0: return b""
        for turn in range(4):
            try:
                piece = urllib.request.urlopen(urllib.request.Request(s.url, headers={"Range": f"bytes={s.at}-{s.at + n - 1}"}), timeout=60).read()
                break
            except Exception:
                if turn == 3: raise
                time.sleep(1 + turn)
        s.at += len(piece)
        return piece

def fetch(out, url=URL):
    meta = pq.ParquetFile(Remote(url)).metadata
    own = threading.local()
    def f():
        if not hasattr(own, "f"): own.f = pq.ParquetFile(Remote(url), metadata=meta)
        return own.f
    def count(i):
        return i, pc.sum(pc.equal(f().read_row_group(i, columns=["country"]).column("country"), "PH")).as_py() or 0
    def rows(i):
        t = f().read_row_group(i, columns=KEEP)
        return t.filter(pc.equal(t.column("country"), "PH"))
    with ThreadPoolExecutor(12) as pool: parts = [i for i, n in pool.map(count, range(meta.num_row_groups)) if n]
    with ThreadPoolExecutor(4) as pool: table = pa.concat_tables(list(pool.map(rows, parts)))
    pq.write_table(table, out)
    return table.num_rows

if __name__ == "__main__":
    if len(sys.argv) != 2: raise SystemExit("python tools/location/exams/places.py places-ph.parquet")
    print(fetch(sys.argv[1]), "places")
