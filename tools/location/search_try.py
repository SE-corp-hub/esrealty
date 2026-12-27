# TRIAL BRANCH ONLY. What the form's place search finds for names people would type; one question a second.
import urllib.request, urllib.parse, json, time, math
Q = [["San Jose, Antique",10.74,121.94],["San Isidro, Nueva Ecija",15.31,120.91],["San Fernando, La Union",16.615,120.317],["San Fernando, Pampanga",15.03,120.69],["Santa Maria, Bulacan",14.82,120.96],["Poblacion, Tupi",6.33,124.95],
["Barangay Tambo, Ozamiz",8.17,123.83],["Brgy. Carmen, Cagayan de Oro",8.48,124.635],["Barangay Mintal, Davao City",7.09,125.50],["Brgy San Roque, Zamboanga City",6.93,122.05],["Barangay Lahug, Cebu City",10.33,123.90],["Barangay Jaro, Iloilo City",10.72,122.56],["Brgy. Mandurriao Iloilo",10.72,122.54],
["Barangay Bagumbayan, Legazpi",13.14,123.74],["Barangay 5, Laoag",18.197,120.593],["Zone 3, Tuguegarao",17.61,121.73],["Sitio Mabuhay, Coron",12.0,120.2],["Purok 5, Tagum City",7.45,125.81],
["SM City Iloilo",10.714,122.551],["Robinsons Tacloban",11.2,125.0],["Gaisano Mall Tagum",7.447,125.806],["KCC Mall Koronadal",6.50,124.845],["Jollibee Kalibo",11.707,122.367],["Roxas City public market",11.585,122.751],["Kalibo airport",11.68,122.376],["Mati city hall",6.955,126.217],["Dipolog Boulevard",8.59,123.335],["Session Road Baguio",16.412,120.597],["Banaue Rice Terraces viewpoint",16.93,121.06],
["Pala-o, Iligan City",8.227,124.243],["Barangay Salawagan, Quezon, Bukidnon",7.75,125.1],["Barangay Tacloban",11.24,125.0],["Lamitan public market",6.65,122.13],["Bongao, Tawi-Tawi",5.03,119.77],["Barangay Poblacion, Bongao",5.03,119.77],["Rizal Street, Naga City",13.62,123.18],["Dumaguete Rizal Boulevard",9.306,123.31],["Barangay Cogon, Ormoc",11.02,124.61],["National Highway, Digos City",6.75,125.355],["Purok Maligaya, General Santos",6.11,125.17]]
def ask(q):
    r = urllib.request.Request("https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=ph&q=" + urllib.parse.quote(q), headers={"User-Agent": "place-search-trial/1.0", "Accept": "application/json"})
    return json.loads(urllib.request.urlopen(r, timeout=20).read())
for q, la, lo in Q:
    t = time.time()
    try:
        d = ask(q); km = [round(math.hypot((float(x["lat"]) - la) * 111, (float(x["lon"]) - lo) * 109), 1) for x in d]
        print("%%" + json.dumps([q, len(d), km, [x["display_name"][:70] for x in d[:2]], d[0].get("type") if d else None], ensure_ascii=False), flush=True)
    except Exception as e: print("%%" + json.dumps([q, "error", str(e)[:80]]), flush=True)
    time.sleep(max(0, 1.3 - (time.time() - t)))
