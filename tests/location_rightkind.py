"""The rules that leave out what a shop's own name says is another trade, another town or listed twice
(tools/location/rightkind.py). The names are ones the open map really had under the wrong kind."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools", "location"))
from rightkind import doubled, elsewhere, misplaced, right

by = lambda kind, name, filed="": right(kind, name, filed, True)   # only a word in the name put it under the kind
PROV = {"Batangas", "Laguna", "Iloilo", "Negros Occidental"}
at = lambda name, la, lo, town, sure=.9, id="a": (la, lo, name, "", town, "", "", sure, id)
cuenca = [at(f"Cuenca shop {i}", 13.90 + i / 1e4, 121.05, "Cuenca", id=f"c{i}") for i in range(45)]
bauan = [at(f"Bauan shop {i}", 13.79 + i / 1e4, 121.008, "Bauan", id=f"b{i}") for i in range(45)]
juan = [at(f"San Juan shop {i}", 13.82 + i / 1e4, 121.39, "San Juan", id=f"j{i}") for i in range(45)]
far = at("Autowise Cuenca Branch", 13.79, 121.008, "Bauan", id="x1")
own = at("Autowise Bauan, Batangas", 13.79, 121.008, "Bauan", id="x2")
saint = at("Bakery San Juan", 13.79, 121.008, "Bauan", id="x3")
addr = at("SM Hypermarket Cuenca", 13.79, 121.008, "Cuenca", id="x5")
near = at("Pares near Cuenca", 13.79, 121.008, "Bauan", id="x4")
towns = cuenca + bauan + juan + [far, own, saint, near, addr]
one, two = at("Julie's Bakeshop", 13.79, 121.008, "Bauan", .7, "t1"), at("Julies Bakeshop - Bauan Branch", 13.7905, 121.0085, "Bauan", .95, "t2")
away = at("Julie's Bakeshop", 13.81, 121.008, "Bauan", .9, "t3")
gone = misplaced(towns + [one, two, away], .971, PROV)
checks = [
    ("a word that many places carry does not make a plant nursery: resort, cemetery, restaurant", not by("plant nursery/garden", "Villa Garden Resort", "resort") and not by("plant nursery/garden", "Eternal Gardens Memorial Park", "park") and not by("plant nursery/garden", "Neri's Secret Garden", "filipino_restaurant")),
    ("a real plant nursery stays", right("plant nursery/garden", "Halamanan ni Dan", "nursery_and_gardening_store") and by("plant nursery/garden", "Aling Nena Garden", "agriculture") and by("plant nursery/garden", "Rae Garden and Landscaping", "arts_and_entertainment")),
    ("a computer shop filed as a cafe is no coffee shop", not right("coffee shop", "Tambayan Internet and Gaming Shop", "internet_cafe")),
    ("a driving school is no private school, a school is", not right("private school", "TeamAces Driving Academy", "driving_school") and right("private school", "St. Mary's Academy", "school")),
    ("a cash machine is no bank branch, a bank is", not right("bank/lending/pawnshop", "PNB ATM", "bank_or_credit_union") and right("bank/lending/pawnshop", "PNB Bauan Branch", "bank_or_credit_union")),
    ("a government office sells no farm supplies", not by("agri supply/feeds", "Municipal Agriculture Office", "government_office")),
    ("Occidental is not dental, Hukay is not ukay", right("car/motorcycle dealer", "Toyota Negros Occidental", "auto_dealer") and right("private pool/resort", "Beach house Brgy. Hukay", "resort")),
    ("a restaurant at a petrol station is a restaurant and no petrol station", right("eatery/restaurant", "Chowking Petron Star Tollway", "fast_food_restaurant") and not by("gas station", "Jollibee Petron Lipa", "fast_food_restaurant")),
    ("a name that tells no trade is left to the map", right("eatery/restaurant", "Umai", "restaurant") and right("hardware", "", "hardware_store") and right("salon/barber", "RM83", "beauty_salon")),
    ("a name with two trades counts for both", right("hardware", "Limars Hardware and Construction Supply", "hardware_store") and by("construction/contractor", "Limars Hardware and Construction Supply", "hardware_store")),
    ("the branch of a town far away leaves, whatever town its address says", far in gone and addr in gone),
    ("the cash machine or the car park of a hospital is no hospital", not right("hospital", "BDO Bauan Doctors General Hospital ATM", "hospital") and not right("pet shop/vet", "Servet Animal Clinic Parking", "veterinarian")),
    ("its own town, a saint's name and 'near' prove nothing", not gone & {own, saint, near}),
    ("a shop listed twice counts once, and the surer entry stays", one in gone and two not in gone),
    ("a second branch 2 km away is another shop", away not in gone),
    ("few places or none is not an error", misplaced([], 1, PROV) == set() and elsewhere([far], 1, PROV) == set() and doubled([far], 1, set()) == set()),
]
for name, ok in checks: print(f"  [{'PASS' if ok else 'FAIL'}] {name}")
print("ALL PASS" if all(ok for _, ok in checks) else "FAILURES PRESENT")
sys.exit(0 if all(ok for _, ok in checks) else 1)
