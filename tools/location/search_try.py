# TRIAL BRANCH ONLY. What the form's own name lookup answers for the 72 trial pins; one question a second.
import urllib.request, json, time
for i, (kind, name, lat, lon) in enumerate(json.load(open("tools/location/pins.json"))):
    t = time.time()
    try:
        r = urllib.request.Request(f"https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&addressdetails=1&lat={lat}&lon={lon}", headers={"User-Agent": "place-search-trial/1.0", "Accept": "application/json"})
        d = json.loads(urllib.request.urlopen(r, timeout=20).read()); a = d.get("address")
        print("%%" + json.dumps([i, None if not a or d.get("error") else [a.get("village") or a.get("suburb") or a.get("quarter") or a.get("neighbourhood") or a.get("hamlet") or "", a.get("city") or a.get("town") or a.get("municipality") or "", a.get("state") or a.get("province") or a.get("region") or ""]], ensure_ascii=False), flush=True)
    except Exception as e: print("%%" + json.dumps([i, "error " + str(e)[:80]]), flush=True)
    time.sleep(max(0, 1.2 - (time.time() - t)))
