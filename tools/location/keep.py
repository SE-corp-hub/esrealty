# A copy of this month's places on the open map, for the whole country, kept so that in a year we can see which shops
# stayed and which went. The exams (tools/location/exams) need closings that somebody recorded; no public list of the
# Philippines has them, so we record our own, a month at a time.
#
#   python tools/location/keep.py a-folder        writes a-folder/places-<map release>.parquet and prints its rows
#
# One row a place: the map's id, the name, where it is, what kind it is, how sure the map is that it exists, whether
# the map calls it closed, and which source last told the map about it. About 1.3 million rows, some 40 MB.
#
# Run monthly by .github/workflows/location-snapshot.yml, which adds the file to the release "map-history". The map
# gives many places a new id from month to month, so an id that is gone is not a closed shop: compare by name and spot,
# over several months. The licence list of the FDA needs no copy here: the monthly job commits official.json, so the
# history of the repository holds every month of it.
import os, sys
import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq

BOX = (116.9, 4.5, 126.7, 21.2)   # the Philippines: west, south, east, north

def compact(t):
    """The columns worth keeping of the map's places, as a small table."""
    box, src = t.column("bbox").combine_chunks(), t.column("sources").combine_chunks()
    # The first source of each place (none for a place without sources).
    at = pc.if_else(pc.greater(pc.fill_null(pc.list_value_length(src), 0), 0), pc.cast(src.offsets.slice(0, len(src)), pa.int64()), pa.scalar(None, pa.int64()))
    first = lambda field: pc.take(pc.struct_field(src.values, field), at)
    mid = lambda a, b: pc.cast(pc.divide(pc.add(pc.struct_field(box, a), pc.struct_field(box, b)), 2), pa.float32())
    return pa.table({
        "id": t.column("id"),
        "name": pc.struct_field(t.column("names").combine_chunks(), "primary"),
        "lat": mid("ymin", "ymax"), "lon": mid("xmin", "xmax"),
        "kind": pc.dictionary_encode(t.column("basic_category").combine_chunks()),
        "confidence": pc.cast(t.column("confidence"), pa.float32()),
        "status": pc.dictionary_encode(t.column("operating_status").combine_chunks()),
        "source": pc.dictionary_encode(first("dataset")),
        "updated": pc.utf8_slice_codeunits(first("update_time"), 0, 10),
    })

def read():
    """This month's places of the Philippines, and the name of the map release they come from."""
    import pyarrow.dataset as ds, pyarrow.fs as fs
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
    rel = sorted(f.path for f in s3.get_file_info(fs.FileSelector("overturemaps-us-west-2/release")))[-1]
    b = lambda k: ds.field("bbox", k)
    t = ds.dataset(f"{rel}/theme=places/type=place/", filesystem=s3).to_table(
        columns=["id", "names", "basic_category", "confidence", "operating_status", "bbox", "sources"],
        filter=(b("xmin") > BOX[0]) & (b("xmax") < BOX[2]) & (b("ymin") > BOX[1]) & (b("ymax") < BOX[3]))
    return t, rel.rsplit("/", 1)[-1]

def write(t, release, folder):
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, f"places-{release}.parquet")
    pq.write_table(compact(t).replace_schema_metadata({"release": release, "source": "Overture Maps places, overturemaps.org"}), path, compression="zstd", compression_level=12)
    return path

if __name__ == "__main__":
    if len(sys.argv) != 2: raise SystemExit("python tools/location/keep.py a-folder")
    t, release = read()
    if t.num_rows < 500000: raise SystemExit(f"Only {t.num_rows} places read for {release}: the map may have moved. Nothing kept.")
    print(write(t, release, sys.argv[1]), t.num_rows, "places")
