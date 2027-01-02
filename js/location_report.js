/* Paid Location Business Report: the public pages (loaded by js/storefront.js only when one of
 * its routes opens, so every other page stays as light as before).
 *
 *   #/location-report            six screens (?step=1..6): the area and the place, its size, the
 *                                question or idea, the pin (already at the area, so it only needs a
 *                                small move), the free area numbers, review and pay; plus ?step=quote
 *   #/report/<order>.<code>      the private status page, then the report itself
 *   #/report/sample              a real sample report
 *   #/report                     orders saved on this phone, and "lost my link"
 *
 * The free snapshot is read from data/location-snapshot/batangas.json (built monthly by
 * tools/location/snapshot.py). Orders, payment and the report go through the report-order
 * function. The private link code stays behind the # so it never reaches a server log.
 *
 * Words: English in the code, Filipino in FIL below. Styles: css/location_report.css. */
(function () {
  "use strict";
  var U = window.ESREALTY_UTIL || {};
  var X = window.ESREALTY_SF_EXTRAS || null;
  var esc = U.esc || function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]; }); };
  var API = String(window.ESREALTY_API_BASE || "").replace(/\/listing-api\/api$/, "/report-order");
  var SNAPSHOT_URL = "data/location-snapshot/batangas.json", SHOPS_URL = "data/location-snapshot/shops/", AREAS_URL = "data/location-snapshot/sure.json", WIDE_URL = "data/location-snapshot/areas/", NAMES_URL = "data/location-snapshot/find.json";
  var WAYS_URL = "data/location-snapshot/ways/";
  var SAMPLE_URL = "data/location-snapshot/sample-report.json";
  var FORM_KEY = "esrealty_lr_form_v1", ORDERS_KEY = "esrealty_lr_orders_v1";
  var NOTICE_VERSION = "2026-12-31";

  var FIL = {
    // The start-up calculator (js/location_calc.js)
    "Setup and equipment": "Setup at kagamitan",
    "Building or renovation": "Pagpapatayo o renovation",
    "Building": "Pagpapatayo",
    "Renovation": "Renovation",
    "Tearing down and building": "Paggiba at pagpapatayo",
    "First stock": "Unang paninda",
    "If it is not in the cost above": "Kung wala pa sa halaga sa itaas",
    "Permits and registration": "Mga permit at rehistro",
    "DTI, barangay, mayor\u2019s permit, BIR": "DTI, barangay, mayor\u2019s permit, BIR",
    "Signs and opening day": "Karatula at araw ng pagbubukas",
    "Months of rent paid ahead": "Ilang buwang upa ang paunang bayad",
    "Deposit and advance": "Deposit at advance",
    "Months of bills kept in cash": "Ilang buwang gastos ang itatabi",
    "For the slow first months": "Para sa mga unang buwang mahina pa",
    "Rent": "Upa",
    "Workers you pay": "Mga tauhang sinusuwelduhan",
    "Pay a day for each worker": "Suweldo kada araw ng bawat tauhan",
    "13th month and benefits are added": "Idinadagdag na ang 13th month at benepisyo",
    "Electricity, water and other bills": "Kuryente, tubig at iba pang bayarin",
    "Internet and phone": "Internet at telepono",
    "Repairs and supplies": "Pagkukumpuni at mga gamit",
    "Ads and promos": "Ads at promo",
    "Loan payment": "Hulog sa utang",
    "Your own pay": "Sarili mong suweldo",
    "Your own money": "Sarili mong pera",
    "Money you will borrow": "Perang uutangin mo",
    "Type its payment under \u201cPay every month\u201d": "Ilagay ang hulog nito sa \u201cBayarin buwan-buwan\u201d",
    "Not known yet": "Hindi pa alam",
    "What is it?": "Ano ito?",
    "Amount in pesos": "Halaga sa piso",
    "Take this line off": "Alisin ang linyang ito",
    "Add your own cost": "Magdagdag ng sarili mong gastos",
    "{sum} a month": "{sum} kada buwan",
    "{price} each": "{price} bawat isa",
    "Not typed yet": "Hindi pa nailalagay",
    "Pay once, before you open": "Isang beses, bago magbukas",
    "Pay every month": "Bayarin buwan-buwan",
    "What you sell": "Ang ibinebenta mo",
    "The money you have": "Ang perang hawak mo",
    "How many {units} a month": "Ilang {units} kada buwan",
    "How many {units} a day": "Ilang {units} kada araw",
    "Price for each {unit}": "Presyo ng bawat {unit}",
    "What each {unit} costs you": "Puhunan mo sa bawat {unit}",
    "Goods, ingredients, packaging": "Paninda, sangkap, lalagyan",
    "Days open a month": "Ilang araw bukas kada buwan",
    "You need, to open": "Kailangan mo para makapagbukas",
    "Everything else": "Lahat ng iba pa",
    "The equipment is not in it yet. Ask a supplier for a price and type it in.": "Wala pa rito ang kagamitan. Magtanong ng presyo sa supplier at ilagay ito.",
    "You are {sum} short.": "Kulang ka ng {sum}.",
    "You have enough.": "Sapat ang pera mo.",
    "You have enough, with {sum} to spare.": "Sapat ang pera mo, may matitira pang {sum}.",
    "Rent deposit and advance": "Deposit at advance sa upa",
    "Bills for the first month": "Bayarin sa unang buwan",
    "Bills for the first two months": "Bayarin sa unang dalawang buwan",
    "Bills for the first three months": "Bayarin sa unang tatlong buwan",
    "Other": "Iba pa",
    "Bills for the first four months": "Bayarin sa unang apat na buwan",
    "Bills for the first five months": "Bayarin sa unang limang buwan",
    "Bills for the first six months": "Bayarin sa unang anim na buwan",
    "Bills for the first {n} months": "Bayarin sa unang {n} buwan",
    "Building work": "Pagpapagawa ng gusali",
    "To open": "Para magbukas",
    "Left a month": "Tira sa buwan",
    "Short a month": "Kulang sa buwan",
    "One month at these sales": "Isang buwan sa ganitong benta",
    "These sales pay the bills": "Bayad ang gastos sa ganitong benta",
    "These sales do not pay the bills yet": "Hindi pa bayad ang gastos sa ganitong benta",
    "The money is complete": "Kumpleto na ang pera",
    "{n}% of the money is ready": "{n}% ng pera ay handa na",
    "Next: what you pay every month": "Sunod: ang bayarin buwan-buwan",
    "Next: what you sell": "Sunod: ang ibinebenta mo",
    "Next: the money you have": "Sunod: ang perang hawak mo",
    "See the result": "Tingnan ang resulta",
    "The payment for the loan is not in it yet.": "Wala pa rito ang hulog sa utang.",
    "Slow month": "Mahinang buwan",
    "As planned": "Ayon sa plano",
    "Busy month": "Malakas na buwan",
    "Rent goes up 20%": "Tumaas ng 20% ang upa",
    "Supplies cost 10% more": "Tumaas ng 10% ang presyo ng paninda",
    "Wages go up 10%": "Tumaas ng 10% ang sahod",
    "The money you put in does not come back.": "Hindi babalik ang perang inilabas mo.",
    "Your money is back after more than 20 years.": "Mababawi mo ang pera pagkalipas ng mahigit 20 taon.",
    "Your money is back in about {n} years.": "Mababawi mo ang pera sa loob ng mga {n} taon.",
    "Your money is back in about 1 month.": "Mababawi mo ang pera sa loob ng mga 1 buwan.",
    "Your money is back in about {n} months.": "Mababawi mo ang pera sa loob ng mga {n} buwan.",
    "Drag to try more or fewer sales": "I-drag para subukan ang mas marami o mas kaunting benta",
    "Pays the bills": "Bayad na ang gastos",
    "This price does not cover what each one costs you.": "Hindi sapat ang presyong ito sa puhunan mo sa bawat isa.",
    "{units} {per} pays the bills": "{units} {per} ang bubuo sa gastos",
    "{units} {per} pay the bills": "{units} {per} ang bubuo sa gastos",
    "a day": "kada araw",
    "a month": "kada buwan",
    "If you sell": "Kung makabenta ka ng",
    "Sales in a month": "Benta sa isang buwan",
    "What the goods cost you": "Puhunan sa paninda",
    "Bills": "Mga bayarin",
    "left each month, before tax": "ang natitira kada buwan, bago ang buwis",
    "short each month": "ang kulang kada buwan",
    "In a slow month, with 3 in 10 fewer sales, {sum} is left.": "Sa mahinang buwan, kung 3 sa 10 benta ang mawala, {sum} ang matitira.",
    "In a slow month, with 3 in 10 fewer sales, you are {sum} short.": "Sa mahinang buwan, kung 3 sa 10 benta ang mawala, kulang ka ng {sum}.",
    "Worked out from the figures you see here. It is not a forecast or a promise of income. Income tax is not in it.": "Kinuwenta mula sa mga numerong nakikita mo rito. Hindi ito hula o pangako ng kita. Wala pa rito ang income tax.",
    "Start from a published example": "Magsimula sa isang nailathalang halimbawa",
    "Not in it:": "Wala rito:",
    "The published cost is for a whole new building. You have one, so type your own price for the furniture and the equipment.": "Ang nailathalang halaga ay para sa buong bagong gusali. Mayroon ka na nito, kaya ilagay ang sarili mong presyo ng gamit at kagamitan.",
    "No start-up cost is published for this business. Ask a supplier for a price and type it in.": "Walang nailathalang puhunan para sa negosyong ito. Magtanong ng presyo sa supplier at ilagay ito.",
    "The published cost already holds the building work.": "Kasama na sa nailathalang halaga ang pagpapatayo.",
    "Your own figures, kept on this device.": "Sarili mong mga numero, nakatabi sa device na ito.",
    "These are examples. Change them to yours.": "Mga halimbawa ito. Palitan ng sa iyo.",
    "Tap again to clear your figures": "Pindutin ulit para burahin ang mga numero mo",
    "Your business": "Ang negosyo mo",
    "your idea": "ideya mo",
    "Something else": "Iba pa",
    "Start-up calculator": "Calculator ng puhunan",
    "Work out your start": "Kuwentahin ang simula mo",
    "Type what you will spend and sell. The answer changes as you type.": "Ilagay ang gagastusin at ibebenta mo. Nagbabago ang sagot habang nagta-type ka.",
    "See slow and busy months": "Tingnan ang mahina at malakas na buwan",
    "Next, check the place.": "Sunod, suriin ang lugar.",
    "The location report shows who lives nearby, who sells the same, and how customers get there.": "Ipinapakita ng location report kung sino ang nakatira sa malapit, sino ang nagbebenta ng pareho, at paano makakarating ang mga customer.",
    "Check a location": "Suriin ang isang lokasyon",
    "Plan your costs first": "Kuwentahin muna ang gastos",
    "Free calculator, no order needed": "Libreng calculator, hindi kailangang umorder",
    "See all the details": "Tingnan ang lahat ng detalye",
    "Maps, people, shops nearby, roads, costs and papers": "Mga mapa, tao, kalapit na tindahan, kalsada, gastos at papeles",
    "Made from maps and public statistics. It is not an appraisal, a feasibility study or a promise of income.": "Gawa mula sa mga mapa at pampublikong estadistika. Hindi ito appraisal, feasibility study o pangako ng kita.",
    "customers": "customer",
    "customer": "customer",
    "load": "load",
    "session": "session",
    "booking": "booking",
    "event": "event",
    "unit": "unit",
    "jug": "galon",
    "jugs": "galon",
    "tanks": "tangke",
    "tank": "tangke",
    "jobs": "trabaho",
    "job": "trabaho",
    "loads": "load",
    "sessions": "session",
    "rooms": "kuwarto",
    "room": "kuwarto",
    "cups": "baso",
    "cup": "baso",
    "patients": "pasyente",
    "patient": "pasyente",
    "visits": "bisita",
    "visit": "bisita",
    "students": "estudyante",
    "student": "estudyante",
    "vehicles": "sasakyan",
    "vehicle": "sasakyan",
    "bookings": "booking",
    "room nights": "gabi ng kuwarto",
    "room night": "gabi ng kuwarto",
    "nights": "gabi",
    "night": "gabi",
    "events": "event",
    "hours": "oras",
    "hour": "oras",
    "units": "unit",
    "Your report so far": "Ang report mo sa ngayon",
    "Type your barangay or town": "I-type ang barangay o bayan mo",
    "No barangay by that name. Check the spelling, or use the lists.": "Walang barangay na ganyan ang pangalan. Tingnan ang spelling, o gamitin ang mga listahan.",
    "City or town. Choose the barangay next.": "Lungsod o bayan. Barangay ang susunod na piliin.",
    "Or pick from the lists": "O pumili sa mga listahan",
    "Elsewhere": "Ibang lugar",
    "Batangas": "Batangas",
    "Price of a report": "Presyo ng report",
    "Which report will I get?": "Aling report ang makukuha ko?",
    "Which areas are on the list?": "Aling mga lugar ang nasa listahan?",
    "Your barangay": "Ang barangay mo",
    "people within a 15 minute walk": "taong malalakad sa loob ng 15 minuto",
    "Your place takes shape here as you answer.": "Mabubuo rito ang lugar mo habang sumasagot ka.",
    "A drawing of your answers, not of your real lot.": "Guhit ito ng mga sagot mo, hindi ng tunay mong lote.",
    "Welcome back. Your answers are still here.": "Maligayang pagbabalik. Narito pa ang mga sagot mo.",
    "Continue where I stopped": "Ituloy kung saan ako huminto",
    "Start over": "Magsimula ulit",
    "This clears every answer.": "Mabubura ang lahat ng sagot.",
    "Yes, clear my answers": "Oo, burahin ang mga sagot ko",
    "Keep my answers": "Panatilihin ang mga sagot ko",
    "Saved on this device": "Naka-save sa device na ito",
    "Close": "Isara",
    "Drag to set the size": "I-drag para sa sukat",
    "Fits this size": "Kasya sa sukat na ito",
    "Fits, but tight": "Kasya pero masikip",
    "Does not fit": "Hindi kasya",
    "See which ones": "Tingnan kung alin",
    "We put the pin in the middle of {place}. Move the map a little until it sits on the exact spot.": "Inilagay namin ang pin sa gitna ng {place}. Igalaw nang kaunti ang mapa hanggang nasa mismong puwesto ito.",
    "We cover only part of {place}, and the pin starts there. Move the map a little until it sits on the exact spot. Grey is not covered yet.": "Bahagi lang ng {place} ang sakop namin, at doon nagsisimula ang pin. Igalaw nang kaunti ang mapa hanggang nasa mismong puwesto ito. Hindi pa sakop ang kulay-abo.",
    "Pin the exact spot": "I-pin ang puwesto",
    "Put the pin back": "Ibalik ang pin",
    "Size of your lot": "Laki ng lote mo",
    "Know a shop here that has closed?": "May alam ka bang tindahan dito na nagsara na?",
    "You can skip this": "Puwede mo itong laktawan",
    "Is a shop in the report closed?": "May nagsara na bang tindahan sa report?",
    "You can skip this. If you tell us, we count again free.": "Puwede mo itong laktawan. Kung sasabihin mo, bibilangin namin ulit nang libre.",
    "You can skip this. If you tell us, we check it and send a corrected report free.": "Puwede mo itong laktawan. Kung sasabihin mo, susuriin namin at ipapadala ang naitamang report nang libre.",
    "Open": "Bukas",
    "Closed": "Sarado na",
    "added by you": "idinagdag mo",
    "Remove": "Alisin",
    "Add a shop we missed": "Idagdag ang tindahang wala rito",
    "Name of the shop": "Pangalan ng tindahan",
    "What it sells": "Ano ang tinda nito",
    "Add it": "Idagdag",
    "Type the name of the shop.": "I-type ang pangalan ng tindahan.",
    "Choose what it sells.": "Piliin kung ano ang tinda nito.",
    "Show more shops": "Ipakita ang iba pa",
    "Closed, our office checked": "Sarado na, sinuri ng opisina",
    "Open, our office checked": "Bukas, sinuri ng opisina",
    "Thank you. We are counting again.": "Salamat. Binibilang namin ulit.",
    "Thank you. We check it, then send you a corrected report.": "Salamat. Susuriin namin ito, saka ipapadala ang naitamang report.",
    "Thank you. The checked report will use it.": "Salamat. Gagamitin ito sa sinuring report.",
    "We are counting again.": "Binibilang namin ulit.",
    "Fix this first": "Ayusin muna ito",
    "Read this before you pay": "Basahin muna bago magbayad",
    "Read this first": "Basahin muna ito",
    "Your answers look right": "Mukhang tama ang mga sagot mo",
    "{n} answers are fine": "{n} sagot ang ayos",
    "1 answer is fine": "1 sagot ang ayos",
    "I have read this. Make the report with these answers.": "Nabasa ko ito. Gawin ang report gamit ang mga sagot na ito.",
    "Read the notes, then tick this box.": "Basahin ang mga paalala, saka lagyan ng tsek ang kahong ito.",
    "Did you mean {email}?": "{email} ba ang ibig mong sabihin?",
    "Yes, use it": "Oo, gamitin ito",
    "No, mine is right": "Hindi, tama ang akin",
    "The mobile number looks wrong. Write it like 0917 123 4567.": "Mukhang mali ang mobile number. Isulat nang ganito: 0917 123 4567.",
    "You already paid for this report. Your link was sent when you paid.": "Nabayaran mo na ang report na ito. Ipinadala ang link noong nagbayad ka.",
    "Find my report": "Hanapin ang report ko",
    "Buy it again": "Bumili ulit",
    "Choose the area first.": "Piliin muna ang lugar.",
    "The pin is on the spot you chose.": "Nasa pinili mong lugar ang pin.",
    "No road is near this pin on the map.": "Walang daan sa mapa malapit sa pin na ito.",
    "Tell us about the place first.": "Sabihin muna sa amin ang tungkol sa puwesto.",
    "We know what kind of place it is.": "Alam namin kung anong uri ng puwesto ito.",
    "We cannot read the size. Write it like 350 or 2 hectares.": "Hindi mabasa ang sukat. Isulat nang ganito: 350 o 2 ektarya.",
    "You gave no size, so the report cannot leave out what is too big for it.": "Wala kang ibinigay na sukat, kaya hindi maaalis ng report ang mga negosyong hindi kasya.",
    "We know the size.": "Alam namin ang sukat.",
    "The rent looks too low for this size. Is it for one month?": "Mukhang napakababa ng renta para sa sukat na ito. Para ba sa isang buwan ito?",
    "The rent looks too high for this size. Is it for one month?": "Mukhang napakataas ng renta para sa sukat na ito. Para ba sa isang buwan ito?",
    "The asking price looks too low for this size. Is a zero missing?": "Mukhang napakababa ng presyo para sa sukat na ito. May kulang bang zero?",
    "The asking price looks too high for this size. Check the zeros.": "Mukhang napakataas ng presyo para sa sukat na ito. Tingnan ang mga zero.",
    "The road front is too long for this lot size. Check both.": "Masyadong mahaba ang harap sa kalsada para sa sukat ng lote. Tingnan ang dalawa.",
    "\u201c{idea}\u201d is not a business we can test.": "Hindi negosyong masusuri namin ang \u201c{idea}\u201d.",
    "We have no figures for \u201c{idea}\u201d yet. A person will look at it, and the report still ranks other businesses.": "Wala pa kaming datos para sa \u201c{idea}\u201d. Titingnan ito ng tao, at ira-ranggo pa rin ng report ang ibang negosyo.",
    "\u201c{idea}\u201d does not fit this place. The report will say so and rank the ones that fit.": "Hindi kasya rito ang \u201c{idea}\u201d. Sasabihin ito ng report at ira-ranggo ang mga kasya.",
    "We can test \u201c{idea}\u201d.": "Masusuri namin ang \u201c{idea}\u201d.",
    "Your budget is below the lowest published cost for \u201c{idea}\u201d, about \u20b1{low}.": "Mas mababa ang budget mo sa pinakamababang nailathalang gastos para sa \u201c{idea}\u201d, mga \u20b1{low}.",
    "Your budget can open a small one.": "Kaya ng budget mo ang magbukas ng maliit.",
    "You told us about {n} of the shops nearby.": "May sinabi ka tungkol sa {n} tindahan sa malapit.",
    "You already ordered this report for this spot. See \u201cOrders on this phone\u201d first.": "Nag-order ka na ng report na ito para sa lugar na ito. Tingnan muna ang \u201cMga order sa phone na ito\u201d.",
    "A real spot in Bauan town, Batangas": "Totoong lugar sa bayan ng Bauan, Batangas",
    "a few parked cars": "ilang nakaparadang kotse",
    "a small house lot": "maliit na lote ng bahay",
    "a basketball court": "isang basketball court",
    "two basketball courts": "dalawang basketball court",
    "part of a football field": "bahagi ng football field",
    "a football field": "isang football field",
    "up to seven football fields": "hanggang pitong football field",
    "a big farm": "malaking sakahan",
    "that is fine too": "ayos lang din",
    "More about the lot": "Dagdag tungkol sa lote",
    "Tap to add": "Pindutin para magdagdag",
    "Electricity, water and internet": "Kuryente, tubig at internet",
    "What stands beside it": "Ano ang katabi nito",
    "Tell us more about it": "Dagdag tungkol dito",
    "What you will sell, your experience, a second idea": "Ang ibebenta mo, karanasan mo, pangalawang ideya",
    "What happens next": "Ano ang susunod",
    "Review and see your result": "Suriin at tingnan ang resulta mo",
    "See my free result": "Tingnan ang libre kong resulta",
    "Nothing to pay now.": "Walang babayaran ngayon.",
    "Or pay {price} now": "O magbayad ng {price} ngayon",
    "Free first result": "Libreng unang resulta",
    "in about 5 minutes, nothing to pay": "sa loob ng mga 5 minuto, walang babayaran",
    "You pay only if you want the full report": "Magbabayad ka lang kung gusto mo ang buong report",
    "Asking for your free result…": "Hinihiling ang libre mong resulta…",
    "The free first result is not offered right now. You can still order the report": "Hindi inaalok ngayon ang libreng unang resulta. Puwede ka pa ring mag-order ng report",
    "Too many free first results asked for. You can still order the report, or try again tomorrow": "Masyadong maraming libreng unang resulta ang hiniling. Puwede ka pa ring mag-order ng report, o subukan ulit bukas",
    "The free first results for today are all taken. You can still order the report, or try again tomorrow": "Ubos na ang mga libreng unang resulta ngayong araw. Puwede ka pa ring mag-order ng report, o subukan ulit bukas",
    "Your free first result": "Ang libre mong unang resulta",
    "We are counting your spot.": "Binibilang namin ang lugar mo.",
    "The count is taking longer than usual. This page shows it when it is ready.": "Mas matagal kaysa karaniwan ang pagbilang. Ipapakita ito ng page na ito kapag handa na.",
    "The computer could not count this spot by itself. If you order, a person prepares your report.": "Hindi mabilang ng computer ang lugar na ito nang mag-isa. Kapag nag-order ka, tao ang maghahanda ng report mo.",
    "A first count by computer from the map. A person has not checked it yet.": "Unang bilang ng computer mula sa mapa. Hindi pa ito nasusuri ng tao.",
    "out of 100": "sa 100",
    "people within 1 km": "taong nasa loob ng 1 km",
    "Your idea: {idea}": "Ang ideya mo: {idea}",
    "Answered for the business the figures back most at this spot.": "Sinagot para sa negosyong pinakasuportado ng mga numero sa lugar na ito.",
    "Locked": "Naka-lock",
    "{n} more answers open with the full report.": "{n} pang sagot ang bubukas sa buong report.",
    "{n} kinds of business were compared for this spot. Their names are in the full report.": "{n} uri ng negosyo ang pinaghambing para sa lugar na ito. Nasa buong report ang mga pangalan.",
    "Enough people for {a} kinds of business, on the low side for {b}, too few for {c}.": "Sapat ang tao para sa {a} uri ng negosyo, medyo kulang para sa {b}, kulang na kulang para sa {c}.",
    "In the full report": "Sa buong report",
    "All eleven answers, each with its proof": "Lahat ng labing-isang sagot, may patunay ang bawat isa",
    "Competitors counted and shown on a map": "Mga kakumpitensya, binilang at ipinakita sa mapa",
    "A count sheet to check the shops on foot": "Count sheet para bilangin ang mga tindahan nang lakad",
    "The kinds of business that fit this spot, compared": "Mga uri ng negosyong bagay sa lugar na ito, pinaghambing",
    "Start-up calculator with your own figures": "Calculator ng puhunan gamit ang sarili mong mga numero",
    "PDF and spreadsheet to keep": "PDF at spreadsheet na maitatabi mo",
    "A person checks it before it is final": "Sinusuri ng tao bago maging pinal",
    "Open the full report, {price}": "Buksan ang buong report, {price}",
    "You pay": "Magbabayad ka",
    "shops and places within 1 km": "tindahan at lugar sa loob ng 1 km",
    "people within 500 m": "tao sa loob ng 500 m",
    "No road at this pin. See what to do.": "Walang daan sa pin na ito. Tingnan ang gagawin.",
    "A road is near the pin.": "May daan malapit sa pin.",
    "Only a path or a dirt track is near this pin. Cars cannot reach it.": "Daanan ng tao o lupang daan lang ang malapit sa pin. Hindi ito maaabot ng kotse.",
    "No road is near this pin. The nearest is about {m} m away.": "Walang daan malapit sa pin na ito. Ang pinakamalapit ay mga {m} m ang layo.",
    "No road is within 1 km of this pin. Check that it sits on your lot.": "Walang daan sa loob ng 1 km ng pin na ito. Tiyakin na nasa lote mo ang pin.",
    "Move the pin to the road": "Ilipat ang pin sa daan",
    "If the lot really has no road, keep the pin. The report will show how to get a way in.": "Kung wala talagang daan ang lote, huwag galawin ang pin. Ipapakita ng report kung paano magkaroon ng daan.",
    "No road reaches this pin, so customers cannot get there yet. The report will say so and show how to get a way in.": "Walang daan papunta sa pin na ito, kaya hindi pa makakarating ang mga customer. Sasabihin ito ng report at ipapakita kung paano magkaroon ng daan.",
    "How customers get there, on a map": "Paano makakarating ang customer, sa mapa",
    "houses within 1 km": "bahay sa loob ng 1 km",
    "Fewer than usual for this many people.": "Mas kaunti kaysa karaniwan para sa ganito karaming tao.",
    "More than usual for this many people.": "Mas marami kaysa karaniwan para sa ganito karaming tao.",
    "About usual for this many people.": "Halos karaniwan para sa ganito karaming tao.",
    "We know this area fairly well": "Medyo kilala namin ang lugar na ito",
    "What covers the land nearby": "Ano ang nasa lupa sa paligid",
    "Goal": "Layunin",
    "Lot": "Lote",
    "Edit": "Baguhin",
    "Change": "Palitan",
    "Map of the spot": "Mapa ng lugar",
    "{size} at your pin, drawn to scale. The shape is a guess.": "{size} sa pin mo, tama ang sukat. Hula lang ang hugis.",
    "You can skip these. {n} of {all} added.": "Puwedeng laktawan. {n} sa {all} ang nailagay.",
    "A look inside": "Silip sa loob",
    "The answer first": "Sagot muna",
    "Customers near you": "Mga customer sa malapit",
    "Money in and out": "Pasok at labas ng pera",
    "PDF to keep": "PDF na iyo na",
    "Not paid yet": "Hindi pa bayad",
    "Your business idea": "Ang ideya mong negosyo",
    "Common ideas": "Mga karaniwang ideya",
    "Business idea": "Ideya ng negosyo",
    "What will you sell or offer? (optional)": "Ano ang ibebenta o iaalok mo? (opsyonal)",
    "Have you run this kind of business before?": "Nakapagpatakbo ka na ba ng ganitong negosyo?",
    "Yes": "Oo",
    "No, this is my first": "Hindi, una ko ito",
    "How much can you put in?": "Magkano ang mailalagay mo?",
    "Under \u20b1100,000": "Wala pang \u20b1100,000",
    "\u20b1100,000 to \u20b1300,000": "\u20b1100,000 hanggang \u20b1300,000",
    "\u20b1300,000 to \u20b11 million": "\u20b1300,000 hanggang \u20b11 milyon",
    "Over \u20b11 million": "Higit \u20b11 milyon",
    "Not sure yet": "Hindi pa sigurado",
    "Sari-sari store or mini grocery": "Sari-sari store o mini grocery",
    "Water refilling station": "Water refilling station",
    "Pharmacy": "Botika",
    "Laundry shop": "Laundry shop",
    "Eatery or carinderia": "Kainan o karinderya",
    "Milk tea or coffee shop": "Milk tea o coffee shop",
    "Hardware": "Hardware",
    "Apartment or boarding house": "Apartment o boarding house",
    "How big is the land?": "Gaano kalaki ang lupa?",
    "The size decides which businesses fit.": "Ang sukat ang nagsasabi kung anong negosyo ang kasya.",
    "Exact size (optional)": "Eksaktong sukat (opsyonal)",
    "for example 350 sqm, or 2 hectares": "halimbawa 350 sqm, o 2 ektarya",
    "Write it in sqm or hectares, for example 350 or 2 hectares.": "Isulat sa sqm o ektarya, halimbawa 350 o 2 ektarya.",
    "The dark box is a basketball court.": "Basketball court ang maitim na kahon.",
    "The dark box is a parked car.": "Nakaparadang kotse ang maitim na kahon.",
    "{n} of {all}": "{n} sa {all}",
    "kinds of business fit this size": "uri ng negosyo ang kasya rito",
    "Your lot:": "Ang lote mo:",
    "{n} of {all} kinds of business fit it.": "Kasya rito ang {n} sa {all} uri ng negosyo.",
    "We rank the ones that fit your place and this spot.": "Ira-ranggo namin ang mga kasya sa puwesto mo at bagay sa lugar.",
    "{name} needs at least {n}, more than your lot has.": "Kailangan ng {name} ng hindi bababa sa {n}, mas malaki sa lote mo.",
    "{name} needs about {n} m of road front, more than your lot has.": "Kailangan ng {name} ng mga {n} m na harap sa kalsada, mas mahaba sa lote mo.",
    "The report will say so and rank the ones that fit.": "Sasabihin ito ng report at ira-ranggo ang mga kasya.",
    "Under 50 sqm": "Wala pang 50 sqm",
    "50 to 200 sqm": "50 hanggang 200 sqm",
    "5,000 sqm to 1 hectare": "5,000 sqm hanggang 1 ektarya",
    "1 to 5 hectares": "1 hanggang 5 ektarya",
    "Over 5 hectares": "Higit 5 ektarya",
    "Food stall or food cart": "Food stall o food cart",
    "Car wash": "Car wash",
    "Sports court": "Sports court",
    "Private pool or resort": "Private pool o resort",
    "Events place": "Events place",
    "Farm that takes visitors": "Farm na may bisita",
    "Plant nursery": "Plant nursery",
    "Storage or warehouse": "Storage o bodega",
    "Gas station": "Gas station",
    "Frontage in metres (optional)": "Harapan sa metro (opsyonal)",
    "Where the lot sits": "Puwesto ng lote",
    "Corner lot": "Kanto",
    "Middle of the block": "Gitna ng bloke",
    "Behind other lots": "Nasa likod ng ibang lote",
    "Empty": "Bakante",
    "House": "Bahay",
    "Shop or building": "Tindahan o gusali",
    "Farm or trees": "Sakahan o mga puno",
    "The ground": "Ang lupa",
    "Flat": "Patag",
    "Sloping": "Pahilig",
    "Low, floods at times": "Mababa, binabaha minsan",
    "Already at the lot": "Mayroon na sa lote",
    "Electricity": "Kuryente",
    "Water line": "Linya ng tubig",
    "Internet": "Internet",
    "Monthly rent": "Buwanang upa",
    "Land class on the tax declaration": "Uri ng lupa sa tax declaration",
    "Residential": "Residensyal",
    "Commercial": "Komersyal",
    "Farm land": "Lupang sakahan",
    "Choose the road in front. \u201cI don\u2019t know\u201d is fine.": "Piliin ang kalsada sa harap. Ayos lang ang \u201cHindi ko alam\u201d.",
    "Continue": "Magpatuloy",
    "Area": "Paligid",
    "Pay": "Bayad",
    "Result": "Resulta",
    "Here": "Dito",
    "Usual": "Karaniwan",
    "Trees": "Mga puno",
    "Crops": "Pananim",
    "Buildings": "Mga gusali",
    "Grass": "Damuhan",
    "About {p1} people live within 1 km, a walk of about 15 minutes.": "Mga {p1} tao ang nakatira sa loob ng 1 km, mga 15 minutong lakad.",
    "Some shops may be missing. A person checks the report.": "Maaaring may kulang na tindahan. Tao ang sumusuri ng report.",
    "Open map data, {release}. Population from about 2020.": "Bukas na datos ng mapa, {release}. Populasyon mula bandang 2020.",
    "Best businesses, ranked": "Pinakabagay na negosyo, nakaranggo",
    "Spending within reach": "Gastos ng mga bahay na abot",
    "Your own idea, checked": "Sinuri ang sarili mong ideya",
    "Site-visit checklist": "Checklist sa pagbisita",
    "PDF and spreadsheet": "PDF at spreadsheet",
    "Ready by {time}": "Handa bago mag-{time}",
    "In the full report": "Sa buong report",
    "In the lighter report": "Sa mas magaan na report",
    "Full report": "Buong report",
    "Lighter report": "Mas magaan na report",
    "The new spot has another price. Choose a spot in the same province as the first one.": "Iba ang presyo sa bagong lugar. Pumili ng lugar sa parehong probinsya ng una.",
    "Full report, {price}": "Buong report, {price}", "Lighter report, {price}": "Mas magaan na report, {price}",
    "Location Business Report, lighter": "Location Business Report, mas magaan",
    "Grey: lighter report": "Abo: mas magaan na report",
    "Every barangay where people live is on the list. Where our map knows the shops well you get the full report, elsewhere the lighter one.": "Nasa listahan ang bawat barangay na may nakatira. Kung saan kilala ng mapa namin ang mga tindahan, buong report ang makukuha mo; sa iba, ang mas magaan.",
    "The full report covers only part of {place}, and the pin starts there. Move the map a little until it sits on the exact spot. In the grey you get the lighter report.": "Bahagi lang ng {place} ang sakop ng buong report, at doon nagsisimula ang pin. Igalaw nang kaunti ang mapa hanggang nasa eksaktong lugar. Sa abo, ang mas magaan na report ang makukuha mo.",
    "We put the pin where most people of {place} live. Move the map until it sits on the exact spot.": "Inilagay namin ang pin kung saan nakatira ang karamihan sa {place}. Igalaw ang mapa hanggang nasa eksaktong lugar.",
    "This spot is too far from the barangay you chose. Choose its own barangay from the list.": "Masyadong malayo ang lugar na ito sa barangay na pinili mo. Piliin sa listahan ang sarili nitong barangay.",
    "That spot is far from the barangay you chose. Choose its own barangay from the list first.": "Malayo ang lugar na iyon sa barangay na pinili mo. Piliin muna sa listahan ang sarili nitong barangay.",
    "Choose the barangay from the list first.": "Piliin muna ang barangay sa listahan.",
    "This spot gets the lighter report, and your order is for the full one. Move the pin out of the grey.": "Mas magaan na report ang para sa lugar na ito, at buong report ang order mo. Ilabas ang pin sa abo.",
    "This spot gets the full report, and your order is for the lighter one. Move the pin into the grey, nearer the first spot.": "Buong report ang para sa lugar na ito, at ang mas magaan ang order mo. Ilipat ang pin sa abo, mas malapit sa unang lugar.",
    "This spot gets the lighter report, at {price}. Press Pay to go on.": "Mas magaan na report ang para sa lugar na ito, {price}. Pindutin ang Magbayad para magpatuloy.",
    "This spot gets the full report, at {price}. Press Pay to go on.": "Buong report ang para sa lugar na ito, {price}. Pindutin ang Magbayad para magpatuloy.",
    "people within 1 km of where most of {place} lives": "tao sa loob ng 1 km mula sa tinitirhan ng karamihan sa {place}",
    "kind of small business with enough people there": "uri ng maliit na negosyo na may sapat na tao roon",
    "kinds of small business with enough people there": "uri ng maliit na negosyo na may sapat na tao roon",
    "One more is on the low side.": "Isa pa ang medyo kulang sa tao.",
    "{n} more are on the low side.": "{n} pa ang medyo kulang sa tao.",
    "Our map of shops is thin here": "Kaunti ang tindahan sa mapa namin dito",
    "So this spot gets the lighter report. It sorts businesses by the people who live within a walk, and it does not compare the shops nearby.": "Kaya mas magaan na report ang para sa lugar na ito. Inaayos nito ang mga negosyo ayon sa mga taong nakatira sa malalakad na layo, at hindi nito ikinukumpara ang mga tindahan sa paligid.",
    "Counted where most of the barangay lives. Your report counts from your pin.": "Binilang kung saan nakatira ang karamihan sa barangay. Ang report mo ay magbibilang mula sa pin mo.",
    "Businesses sorted by the people nearby": "Mga negosyong inayos ayon sa mga tao sa paligid",
    "A count sheet for the shops, to fill in on foot": "Talaan ng bilang ng mga tindahan, pupunan habang naglalakad",
    "Your own idea, held against the people nearby": "Ang sarili mong ideya, itinapat sa mga tao sa paligid",
    "Left out: a score, a best business, and a comparison of the shops nearby. Our map of shops is too thin here for those.": "Hindi kasama: iskor, pinakamagandang negosyo, at paghahambing ng mga tindahan sa paligid. Kulang ang mga tindahan sa mapa namin dito para sa mga iyon.",
    "This spot gets the lighter report. It sorts businesses by the people nearby and does not compare the shops.": "Mas magaan na report ang para sa lugar na ito. Inaayos nito ang mga negosyo ayon sa mga tao sa paligid at hindi nito ikinukumpara ang mga tindahan.",
    "We rank the best ones for this spot.": "Iraranggo namin ang pinakabagay sa lugar na ito.",
    "We test up to two ideas.": "Susuriin namin ang hanggang dalawang ideya.",
    "Full refund if the data is too thin or the report is late.": "Buong refund kung kulang ang datos o nahuli ang report.",
    "Full refund if no report can be made for this spot or the report is late.": "Buong refund kung walang report na magagawa para sa puwestong ito o nahuli ang report.",
    "A wrong detail is corrected free.": "Libreng itatama ang maling detalye.",
    "No refund once a good report is delivered.": "Walang refund kapag naihatid na ang maayos na report.",
    "Secure payment on PayMongo": "Ligtas na bayad sa PayMongo",
    "Card": "Card",
    "A broker can walk the lot with you and check the papers.": "Masasamahan ka ng broker sa lote at masusuri ang mga papeles.",
    "Step {n} of 6": "Hakbang {n} ng 6",
    "Search": "Hanapin",
    "Use my location": "Lokasyon ko",
    "Province": "Probinsiya",
    "Only areas our map knows well enough are on the list. It is renewed every month.": "Mga lugar lang na sapat ang alam ng mapa namin ang nasa listahan. Buwan-buwan itong inaayos.",
    "The list of areas did not load. Check your signal.": "Hindi nag-load ang listahan ng mga lugar. Tingnan ang signal mo.",
    "I have a link": "May link ako",
    "Paste the Google Maps link": "I-paste ang link ng Google Maps",
    "Find it": "Hanapin",
    "Grey: not covered yet": "Abo: hindi pa sakop",
    "Choose the province first.": "Piliin muna ang probinsiya.",
    "Now choose the city or town.": "Piliin naman ang lungsod o bayan.",
    "Now choose the barangay.": "Piliin naman ang barangay.",
    "We do not cover this spot yet. Move the pin out of the grey.": "Hindi pa namin sakop ang lugar na ito. Ilabas ang pin sa abong bahagi.",
    "We do not cover that spot yet. Choose an area from the list.": "Hindi pa namin sakop ang lugar na iyon. Pumili ng lugar sa listahan.",
    "We do not cover that spot yet. The pin stays where it was.": "Hindi pa namin sakop ang lugar na iyon. Nasa dati pa rin ang pin.",
    "We do not cover this spot yet. Choose another area.": "Hindi pa namin sakop ang lugar na ito. Pumili ng ibang lugar.",
    "We do not cover this spot yet. Choose another area": "Hindi pa namin sakop ang lugar na ito. Pumili ng ibang lugar",
    "Move the map until the pin sits on your lot.": "Igalaw ang mapa hanggang nasa lote mo ang pin.",
    "No spot can be read from that link. Open it, then copy the address from the top of the browser.": "Walang mabasang lugar sa link. Buksan ito, saka kopyahin ang address sa itaas ng browser.",
    "Your phone did not share its location. Move the map instead.": "Hindi ibinahagi ng phone ang lokasyon. Igalaw na lang ang mapa.",
    "The pin is only in the middle of the barangay. Move it to your exact lot.": "Nasa gitna lang ng barangay ang pin. Ilipat ito sa mismong lote mo.",
    "Our map knows this area well enough.": "Sapat ang alam ng mapa namin sa lugar na ito.",
    "The free preview covers Batangas for now. The full report covers this spot.": "Batangas pa lang ang may libreng silip. Sakop ng buong report ang lugar na ito.",
    "Choose the business": "Piliin ang negosyo",
    "Choose the business.": "Piliin ang negosyo.",
    "Choose the business from the list.": "Piliin ang negosyo sa listahan.",
    "Fits your place": "Kasya sa lugar mo",
    "Does not fit your place": "Hindi kasya sa lugar mo",
    "City or town": "Lungsod o bayan",
    "Barangay": "Barangay",
    "Choose": "Pumili",
    "Yes, this is the spot": "Oo, ito ang puwesto",
    "Near {place}": "Malapit sa {place}",
    "The area around this spot": "Ang paligid ng lugar na ito",
    "people within 1 km": "tao sa loob ng 1 km",
    "trees": "puno", "crops": "taniman", "built-up land": "may gusali", "grass": "damuhan",
    "Rivals by name and distance": "Mga kakumpitensya, may pangalan at layo",
    "See a sample report": "Tingnan ang sample na report",
    "Get the report, {price}": "Kunin ang report, {price}",
    "We cannot reach the order desk. Check your signal.": "Hindi maabot ang order desk. Tingnan ang signal mo.",
    "Try again": "Subukan muli",
    "The area numbers did not load. Check your signal.": "Hindi nag-load ang mga numero ng lugar. Tingnan ang signal mo.",
    "Something went wrong. Please try again": "May nangyaring mali. Subukan muli.",
    "Orders are paused today. Please come back tomorrow.": "Naka-pause ang mga order ngayon. Bumalik bukas.",
    "Orders open soon. You can still talk to a broker about this lot.": "Malapit nang magbukas ang mga order. Maaari ka pa ring makipag-usap sa broker tungkol sa loteng ito.",
    "Talk to a broker": "Makipag-usap sa broker",
    "Preview for staff: the page is not open to the public yet. Your order is a test.": "Preview para sa staff: hindi pa bukas sa publiko. Test ang order mo.",
    "Need advice on the land itself? Ask for a Reviewed Land Use Study quote.": "Kailangan ng payo sa mismong lupa? Humingi ng quote para sa Reviewed Land Use Study.",
    "Change the pin": "Palitan ang pin",
    "What do you want to know?": "Ano ang gusto mong malaman?",
    "What business fits here?": "Anong negosyo ang bagay dito?",
    "Is my business idea good here?": "Maganda ba rito ang ideya kong negosyo?",
    "Your idea": "Ang ideya mo",
    "A second idea (optional)": "Pangalawang ideya (opsyonal)",
    "Lot size": "Laki ng lote",
    "Under 200 sqm": "Wala pang 200 sqm", "200 to 500 sqm": "200 hanggang 500 sqm", "500 to 1,000 sqm": "500 hanggang 1,000 sqm", "1,000 to 5,000 sqm": "1,000 hanggang 5,000 sqm", "Over 5,000 sqm": "Higit 5,000 sqm",
    "I don't know": "Hindi ko alam",
    "Road in front": "Kalsada sa harap",
    "Main road": "Pangunahing kalsada", "Barangay road": "Kalsada ng barangay", "Narrow street or alley": "Makitid na kalye o eskinita", "No road yet": "Wala pang kalsada",
    "The lot is": "Ang lote ay",
    "Mine": "Akin", "Rented": "Inuupahan", "One I plan to buy": "Balak kong bilhin", "One I plan to rent": "Balak kong upahan",
    "Budget to start": "Puhunan", "Monthly rent, if rented": "Buwanang upa, kung inuupahan", "Frontage in metres": "Lapad ng harapan, sa metro",
    "for example 300,000": "halimbawa 300,000", "for example 15,000": "halimbawa 15,000", "for example 12": "halimbawa 12",
    "and": "at",
    "A house to live in is not a business, so we cannot test it. We can rank the best businesses for the spot instead.": "Hindi negosyo ang bahay na titirhan, kaya hindi namin ito masusuri. Maaari naming i-ranggo ang pinakamagandang negosyo para sa lugar.",
    "Selling the lot is a price question, not a business. Our Value Guide estimates the price. Here we can rank the best businesses for the spot.": "Tanong sa presyo ang pagbebenta ng lote, hindi negosyo. Tinatantiya ng aming Value Guide ang presyo. Dito, maaari naming i-ranggo ang pinakamagandang negosyo para sa lugar.",
    "Renting out the land is not something this report can test. We can rank the best businesses for the spot instead.": "Hindi masusuri ng report na ito ang pagpapaupa ng lupa. Maaari naming i-ranggo ang pinakamagandang negosyo para sa lugar.",
    "Dividing or developing land needs a licensed planner, so this report does not cover it. We can rank the best businesses for the spot instead.": "Kailangan ng lisensyadong planner ang paghahati o pag-develop ng lupa, kaya hindi ito sakop ng report. Maaari naming i-ranggo ang pinakamagandang negosyo para sa lugar.",
    "Farming depends on soil, water and zoning, which this report does not test. We can rank the best businesses for the spot instead.": "Nakasalalay ang pagsasaka sa lupa, tubig at zoning, na hindi sinusuri ng report na ito. Maaari naming i-ranggo ang pinakamagandang negosyo para sa lugar.",
    "This needs a special government licence, so we do not check it. We can rank the best businesses for the spot instead.": "Kailangan nito ng espesyal na lisensya ng gobyerno, kaya hindi namin ito sinusuri. Maaari naming i-ranggo ang pinakamagandang negosyo para sa lugar.",
    "Not sure yet? We can rank the best businesses for the spot instead.": "Hindi pa sigurado? Maaari naming i-ranggo ang pinakamagandang negosyo para sa lugar.",
    "We have no figures for this business yet. A person will look at it for the checked report, and the report still ranks the best businesses.": "Wala pa kaming datos para sa negosyong ito. Titingnan ito ng tao para sa sinuring report, at ira-ranggo pa rin ng report ang pinakamagandang negosyo.",
    "Review and pay": "Suriin at magbayad",
    "Your order": "Ang order mo",
    "Location Business Report": "Location Business Report",
    "Pin": "Pin", "Question": "Tanong", "Ready": "Handa", "Price": "Presyo",
    "by {time}": "bago mag-{time}",
    "Where do we send the link?": "Saan namin ipapadala ang link?",
    "Email": "Email", "Mobile number": "Numero ng mobile", "Your name (optional)": "Pangalan mo (opsyonal)",
    "Give an email or a mobile number. One is enough.": "Magbigay ng email o numero ng mobile. Sapat na ang isa.",
    "How do we reach you?": "Paano ka namin maaabot?",
    "After you pay, your link shows on the screen. Keep it.": "Pagkabayad mo, lalabas ang link mo sa screen. Itabi ito.",
    "We send it by email.": "Ipapadala namin sa email.",
    "We send it by text.": "Ipapadala namin sa text.",
    "Mobile number (optional)": "Numero ng mobile (opsyonal)",
    "Give your email, so we can send the link.": "Ibigay ang email mo para maipadala namin ang link.",
    "Give your mobile number, so we can send the link.": "Ibigay ang numero ng mobile mo para maipadala namin ang link.",
    "Add your email too. We cannot send a text to a number outside the Philippines.": "Ilagay din ang email mo. Hindi kami makapag-text sa numerong nasa labas ng Pilipinas.",
    "The price is now {price}. Press Pay to go on.": "Ang presyo ngayon ay {price}. Pindutin ang Magbayad para magpatuloy.",
    "I agree that SEA ESTATES uses these details to prepare and send my report, as the privacy notice says.": "Pumapayag akong gamitin ng SEA ESTATES ang mga detalyeng ito para ihanda at ipadala ang report ko, ayon sa privacy notice.",
    "Privacy notice": "Privacy notice",
    "A SEA ESTATES broker may contact me about this lot.": "Maaari akong tawagan ng broker ng SEA ESTATES tungkol sa loteng ito.",
    "This is a data report. It is not an appraisal, a feasibility study or legal advice, and it does not promise income.": "Ito ay report ng datos. Hindi ito appraisal, feasibility study o payong legal, at hindi ito nangangako ng kita.",
    "Sold by": "Ibinebenta ng",
    "Pay {price}": "Magbayad ng {price}",
    "Opening the payment page…": "Binubuksan ang pahina ng bayad…",
    "Please agree to the privacy notice to continue.": "Pumayag muna sa privacy notice para makapagpatuloy.",
    "The email address looks wrong.": "Mukhang mali ang email.",
    "The mobile number looks wrong.": "Mukhang mali ang numero ng mobile.",
    "No signal. Your answers are saved on this phone. Try again when you are back online.": "Walang signal. Naka-save sa phone na ito ang mga sagot mo. Subukan muli kapag online ka na.",
    "Back": "Bumalik",
    "Your order {no}": "Ang order mo {no}",
    "Keep this page's link. It is the only key to your report.": "Itabi ang link ng pahinang ito. Ito lang ang susi sa report mo.",
    "Copy the link": "Kopyahin ang link", "Copied": "Nakopya",
    "Waiting for your payment": "Hinihintay ang bayad mo",
    "Your order is saved for one hour. Pay now to start the report.": "Naka-save ang order mo nang isang oras. Magbayad na para masimulan ang report.",
    "Pay now": "Magbayad na",
    "Change my answers": "Palitan ang mga sagot ko",
    "Checking your payment": "Tinitingnan ang bayad mo",
    "This takes a few seconds. The page goes on by itself.": "Ilang segundo lang ito. Kusang tutuloy ang pahina.",
    "Your payment did not reach us": "Hindi dumating sa amin ang bayad mo",
    "If your money was taken, do not pay again. This page checks every minute.": "Kung nabawas na ang pera mo, huwag nang magbayad ulit. Tinitingnan ito ng pahina bawat minuto.",
    "We reach you at {contact}. Wrong?": "Maaabot ka namin sa {contact}. Mali ba?",
    "Use this instead": "Ito ang gamitin",
    "Saved. We sent your link there.": "Na-save. Ipinadala namin doon ang link mo.",
    "Your report is late. We are sorry.": "Huli na ang report mo. Paumanhin.",
    "You can wait for it, or get all your money back.": "Maaari kang maghintay, o kunin ang buong bayad mo.",
    "Ask for my money back": "Ibalik ang bayad ko",
    "We got your request. The office sends your money back.": "Natanggap namin ang hiling mo. Ibabalik ng opisina ang bayad mo.",
    "Collect your refund": "Kunin ang refund mo",
    "Choose the bank or e-wallet that gets your money. The link works for 3 days.": "Piliin ang bangko o e-wallet na tatanggap ng pera mo. Gumagana ang link nang 3 araw.",
    "Choose where it goes": "Piliin kung saan ipapadala",
    "The money did not arrive. The office sends it again.": "Hindi dumating ang pera. Ipapadala itong muli ng opisina.",
    "The money was sent to you.": "Naipadala na sa iyo ang pera.",
    "No signal. Your order is safe. This page tries again by itself.": "Walang signal. Ligtas ang order mo. Kusang susubok muli ang pahinang ito.",
    "Inside Facebook or Messenger a file may not save. Open this page in Chrome or Safari.": "Sa loob ng Facebook o Messenger, maaaring hindi ma-save ang file. Buksan ang pahinang ito sa Chrome o Safari.",
    "If you already paid, this page updates by itself within a minute.": "Kung nakabayad ka na, kusang mag-a-update ang pahinang ito sa loob ng isang minuto.",
    "This order was not paid in time": "Hindi nabayaran sa oras ang order na ito",
    "Nothing was charged. You can still pay now and we start the report.": "Walang siningil. Maaari ka pa ring magbayad ngayon at sisimulan namin ang report.",
    "Paid": "Bayad na", "Data gathered": "Nakalap ang datos", "Checked by a person": "Sinuri ng tao", "Ready ": "Handa na",
    "Your report will be ready by {time}.": "Handa ang report mo bago mag-{time}.",
    "We are preparing your report": "Inihahanda namin ang report mo",
    "Quick report": "Mabilis na report",
    "Final report": "Huling report",
    "Checked report": "Sinuring report",
    "about 5 minutes after you pay": "mga 5 minuto matapos kang magbayad",
    "The quick report is automatic. The report checked by a person is the final one, and it may change the answer.": "Awtomatiko ang mabilis na report. Ang report na sinuri ng tao ang huling report, at maaari nitong baguhin ang sagot.",
    "Your quick report is being made.": "Ginagawa na ang mabilis mong report.",
    "It usually takes about 5 minutes. This page shows it by itself.": "Karaniwang mga 5 minuto ito. Kusa itong lalabas sa pahinang ito.",
    "The report checked by a person will be ready by {time}.": "Ang report na sinuri ng tao ay handa bago mag-{time}.",
    "Made automatically from the map a few minutes after you paid. A person has not checked it yet.": "Awtomatikong ginawa mula sa mapa ilang minuto matapos kang magbayad. Hindi pa ito nasusuri ng tao.",
    "The checked one replaces this by {time}.": "Papalitan ito ng nasuri na bago mag-{time}.",
    "The checked one replaces this.": "Papalitan ito ng nasuri na.",
    "Quick report, not yet checked by a person.": "Mabilis na report, hindi pa nasusuri ng tao.",
    "The checked report is the final one, and it may change the answer.": "Iyon ang huling report, at maaari nitong baguhin ang sagot.",
    "What the quick report left out": "Ang hindi isinama ng mabilis na report",
    "While you wait": "Habang naghihintay",
    "These answers sharpen the result. Skip any you do not know.": "Pinatatalas ng mga sagot na ito ang resulta. Laktawan ang hindi mo alam.",
    "Your expected monthly costs": "Inaasahan mong buwanang gastos",
    "Anything else we should know": "Iba pang dapat naming malaman",
    "Save answers": "I-save ang mga sagot", "Saved": "Na-save",
    "Wrong pin? You can change it once before work starts.": "Mali ang pin? Maaari itong palitan nang isang beses bago magsimula ang trabaho.",
    "Use this spot for my order": "Gamitin ang lugar na ito sa order ko",
    "This order was refunded": "Na-refund ang order na ito",
    "The payment goes back the way you paid. It can take a few days to arrive.": "Babalik ang bayad sa paraang ginamit mo. Maaaring abutin ng ilang araw.",
    "We could not find this order. Check the link, or ask for it again below.": "Hindi namin makita ang order na ito. Tingnan ang link, o hingin itong muli sa ibaba.",
    "Lost your link?": "Nawala ang link mo?",
    "Order number, if you have it": "Numero ng order, kung mayroon ka", "The email or mobile number you used": "Ang email o numero ng mobile na ginamit mo",
    "Send my link again": "Ipadala muli ang link ko",
    "If we find an order for this contact, the link is on its way.": "Kung may makita kaming order para sa contact na ito, papunta na ang link.",
    "Orders on this phone": "Mga order sa phone na ito",
    "Spreadsheet": "Spreadsheet",
    "Real map, made-up lot": "Totoong mapa, gawa-gawang lote",
    "Get one for your lot.": "Kumuha para sa lote mo.",
    "On Google Maps now": "Nasa Google Maps ngayon",
    "Look on Google Maps too": "Tingnan din sa Google Maps",
    "A second look at the same streets, live from Google Maps. It is not counted in this report. Google can list closed shops too.": "Pangalawang tingin sa parehong mga kalye, live mula sa Google Maps. Hindi ito binibilang sa report na ito. May nakalista rin minsan sa Google na sarado na.",
    "Google Maps may show shops that our map does not have yet. They are not counted in this report.": "Maaaring may mga tindahan sa Google Maps na wala pa sa mapa namin. Hindi sila binibilang sa report na ito.",
    "Our map misses shops here, so check this list before you count on ours. It is not counted in this report. Google can list closed shops too.": "May mga tindahan dito na wala sa mapa namin, kaya tingnan muna ang listahang ito bago umasa sa bilang namin. Hindi ito binibilang sa report na ito. May nakalista rin minsan sa Google na sarado na.",
    "Our map misses shops here, so check Google Maps before you count on ours. Its shops are not counted in this report.": "May mga tindahan dito na wala sa mapa namin, kaya tingnan muna ang Google Maps bago umasa sa bilang namin. Hindi binibilang sa report na ito ang mga tindahan nito.",
    "A second look at the same streets, live from Google Maps. It is not part of the score. Google can list closed shops too.": "Pangalawang tingin sa parehong mga kalye, live mula sa Google Maps. Hindi ito kasama sa score. May nakalista rin minsan sa Google na sarado na.",
    "Google Maps may show shops that our map does not have yet. They are not part of the score.": "Maaaring may mga tindahan sa Google Maps na wala pa sa mapa namin. Hindi sila kasama sa score.",
    "Our map misses shops here, so check this list before you count on ours. It is not part of the score. Google can list closed shops too.": "May mga tindahan dito na wala sa mapa namin, kaya tingnan muna ang listahang ito bago umasa sa bilang namin. Hindi ito kasama sa score. May nakalista rin minsan sa Google na sarado na.",
    "Our map misses shops here, so check Google Maps before you count on ours. Its shops are not part of the score.": "May mga tindahan dito na wala sa mapa namin, kaya tingnan muna ang Google Maps bago umasa sa bilang namin. Hindi kasama sa score ang mga tindahan nito.",
    "Open Google Maps": "Buksan ang Google Maps",
    "Shops on Google Maps": "Mga tindahan sa Google Maps",
    "Asking Google Maps\u2026": "Tinitingnan sa Google Maps\u2026",
    "Google Maps lists none within about {far}.": "Walang nakalista sa Google Maps sa loob ng mga {far}.",
    "The Google list did not open. The button below still works.": "Hindi nabuksan ang listahan ng Google. Gumagana pa rin ang button sa ibaba.",
    "Order a report": "Mag-order ng report",
    "Open every section": "Buksan ang lahat ng bahagi",
    "Close every section": "Isara ang lahat ng bahagi",
    "Download PDF": "I-download ang PDF", "Download spreadsheet": "I-download ang spreadsheet",
    "Making the PDF…": "Ginagawa ang PDF…",
    "Was this report useful?": "Nakatulong ba ang report na ito?",
    "Thank you.": "Salamat.",
    "Report a wrong detail": "Mag-ulat ng maling detalye",
    "Ask one follow-up question": "Magtanong ng isang follow-up",
    "Send": "Ipadala",
    "Talk to a SEA ESTATES broker": "Makipag-usap sa broker ng SEA ESTATES",
    "Question": "Tanong",
    "The report itself is in English.": "Nasa Ingles ang mismong report.",
    "Data gathered": "Nakalap na ang datos",
    "Checked by a person": "Sinuri ng tao",
    "Ready ": "Handa na",
    "Ready": "Handa",
    "Mobile number": "Numero ng cellphone",
    "Your name (optional)": "Pangalan mo (hindi kailangan)",
    "Email (optional)": "Email (hindi kailangan)",
    "What do you plan for the land?": "Ano ang balak mo sa lupa?",
    "The email or mobile number you used": "Ang email o numero ng cellphone na ginamit mo",
    "Download spreadsheet": "I-download ang spreadsheet",
    "Saved": "Na-save na",
    "Copied": "Nakopya na",
    "A broker will contact you. Reference {ref}.": "Tatawagan ka ng broker. Reference {ref}.",
    "Sent. We will correct the report if the detail is wrong.": "Naipadala. Itatama namin ang report kung mali ang detalye.",
    "Sent. We answer by the contact you gave.": "Naipadala. Sasagot kami sa contact na ibinigay mo.",
    "Sample report": "Sample na report",
    "Ask for a Reviewed Land Use Study quote": "Humingi ng quote para sa Reviewed Land Use Study",
    "A recommendation on the best use of the land is prepared and signed by a licensed professional. Tell us about the lot and the office will call you with a quote.": "Ang rekomendasyon sa pinakamainam na gamit ng lupa ay inihahanda at pinipirmahan ng lisensyadong propesyonal. Ikuwento ang lote at tatawagan ka ng opisina para sa quote.",
    "Your name": "Pangalan mo", "Email (optional)": "Email (opsyonal)", "What do you plan for the land?": "Ano ang balak mo sa lupa?",
    "Ask for a quote": "Humingi ng quote",
    "Request saved. The office will call you. Reference {ref}.": "Na-save ang request. Tatawagan ka ng opisina. Reference {ref}.",
    "Loading…": "Naglo-load…",
    "Place": "Puwesto",
    "Size": "Laki",
    "Tell us about the place": "Ikuwento ang puwesto",
    "Is it yours?": "Sa iyo ba ito?",
    "I own it": "Akin ito",
    "or my family does": "o sa pamilya ko",
    "I rent it now": "Inuupahan ko na",
    "I pay rent": "nagbabayad ako ng upa",
    "I plan to rent it": "Balak kong upahan",
    "no lease signed yet": "wala pang kontrata",
    "I plan to buy it": "Balak kong bilhin",
    "not paid yet": "hindi pa bayad",
    "Just looking": "Tumitingin lang",
    "I am still choosing a place": "namimili pa ako ng puwesto",
    "What is there now?": "Ano ang nandoon ngayon?",
    "Empty land": "Bakanteng lupa",
    "nothing is built on it": "walang nakatayo",
    "A house": "Bahay",
    "with or without a yard": "may bakuran o wala",
    "A whole building": "Buong gusali",
    "a shop, office or warehouse": "tindahan, opisina o bodega",
    "A unit or stall": "Unit o stall",
    "in a building, mall or market": "sa gusali, mall o palengke",
    "A farm": "Sakahan",
    "crops, trees or animals": "pananim, puno o hayop",
    "Do you need to build?": "Kailangan mo bang magpatayo?",
    "Build new": "Magtatayo", "Keep it open": "Bukas lang", "Use it as it is": "Gagamitin na", "Fit it out": "Aayusin ang loob", "Ready as it is": "Handa na",
    "Not sure yet if you build": "Hindi pa sigurado kung magtatayo",
    "Yes, build new": "Oo, magtatayo",
    "a shop or a building": "tindahan o gusali",
    "No, keep it open": "Hindi, bukas lang",
    "a stall, cart, container or yard": "stall, cart, container o bakuran",
    "No, use it as it is": "Hindi, gagamitin na",
    "only a sign and equipment": "karatula at gamit lang",
    "Renovate it": "Ipaaayos",
    "change the inside, keep the walls": "babaguhin ang loob, mananatili ang dingding",
    "Tear down, build new": "Gigibain, magtatayo ng bago",
    "clear the lot and start again": "lilinisin ang lote at magsisimula ulit",
    "Yes, fit it out": "Oo, aayusin ang loob",
    "walls, floor, lights or water": "dingding, sahig, ilaw o tubig",
    "No, it is ready": "Hindi, handa na",
    "the report compares the costs": "ikukumpara ng report ang gastos",
    "Years of the lease": "Ilang taon ang kontrata",
    "for example 3": "halimbawa 3",
    "Asking price": "Presyong hinihingi",
    "for example 2.5 million": "halimbawa 2.5 million",
    "Whose place it is comes first.": "Unahin kung kanino ang puwesto.",
    "How big is the unit?": "Gaano kalaki ang unit?",
    "How big is the space inside?": "Gaano kalaki ang loob?",
    "Floor space you can use": "Sahig na magagamit mo",
    "Exact floor size (optional)": "Eksaktong laki ng sahig (opsyonal)",
    "for example 40 sqm, or 5 x 8 m": "halimbawa 40 sqm, o 5 x 8 m",
    "Width of the front in metres (optional)": "Lapad ng harap sa metro (opsyonal)",
    "Size of the lot (optional)": "Laki ng lote (opsyonal)",
    "Under 15 sqm": "Wala pang 15 sqm",
    "15 to 30 sqm": "15 hanggang 30 sqm",
    "30 to 60 sqm": "30 hanggang 60 sqm",
    "60 to 120 sqm": "60 hanggang 120 sqm",
    "120 to 300 sqm": "120 hanggang 300 sqm",
    "Over 300 sqm": "Higit 300 sqm",
    "one parked car": "isang nakaparadang kotse",
    "two parked cars": "dalawang nakaparadang kotse",
    "four parked cars": "apat na nakaparadang kotse",
    "one or two classrooms": "isa o dalawang silid-aralan",
    "half a basketball court": "kalahating basketball court",
    "a basketball court or more": "isang basketball court o higit pa",
    "Which floor": "Anong palapag",
    "Ground floor, facing the street": "Unang palapag, harap ng kalsada",
    "Ground floor, inside": "Unang palapag, nasa loob",
    "Upper floor": "Itaas na palapag",
    "More about the unit": "Dagdag tungkol sa unit",
    "More about the place": "Dagdag tungkol sa puwesto",
    "What you will build": "Ang ipatatayo mo",
    "Floor area you will build (optional)": "Laki ng ipatatayo (opsyonal)",
    "Floor area to tear down (optional)": "Laki ng gigibain (opsyonal)",
    "for example 80 sqm": "halimbawa 80 sqm",
    "The lot around it": "Ang lote sa paligid",
    "Where it sits": "Kung saan nakapuwesto",
    "Already in the place": "Mayroon na sa puwesto",
    "Papers": "Mga papeles",
    "What stands beside it? (optional)": "Ano ang katabi? (opsyonal)",
    "Your space:": "Ang espasyo mo:",
    "Count the building work in it.": "Isama ang gastos sa pagpapatayo o pagpapaayos.",
    "Leave out the price of the property.": "Huwag isama ang presyo ng property.",
    "{name} needs open ground, and yours is a space inside a building.": "Kailangan ng {name} ang bukas na lupa, at nasa loob ng gusali ang sa iyo.",
    "{name} needs a building, and you chose to keep the land open.": "Kailangan ng {name} ang gusali, at pinili mong walang ipatayo.",
    "{name} needs at least {n}, more than your space has.": "Kailangan ng {name} ng kahit {n}, higit sa espasyo mo.",
    "Choose one. \u201cJust looking\u201d is fine.": "Pumili ng isa. Ayos lang ang “Tumitingin lang”.",
    "Choose what is there now.": "Piliin kung ano ang nandoon ngayon.",
    "Choose one. \u201cNot sure yet\u201d is fine.": "Pumili ng isa. Ayos lang ang “Hindi pa sigurado”.",
    "Choose the size. \u201cI don\u2019t know\u201d is fine.": "Piliin ang laki. Ayos lang ang “Hindi ko alam”.",
    "What your place has room for": "Ano ang kasya sa puwesto mo",
    "Cost to build, renovate or rent": "Gastos sa pagtayo, pag-ayos o upa",
    "Part of this page did not load": "May bahagi ng page na hindi nag-load",
    "Check your connection, then open the page again. Your answers are kept.": "Tingnan ang koneksyon, saka buksan ulit ang page. Naka-save ang mga sagot mo.",
    // What the order server answers when something is not right (handler.ts and logic.ts of report-order).
    "Location reports are not open for orders yet": "Hindi pa bukas ang order ng location report",
    "Too many orders from this connection. Please try again in an hour": "Sobrang daming order mula sa koneksyong ito. Subukan muli pagkalipas ng isang oras",
    "Orders are paused for now. Please try again tomorrow": "Pansamantalang nakahinto ang mga order. Subukan muli bukas",
    "Online payment is not set up yet": "Hindi pa handa ang online na bayad",
    "The price has changed. Look at the new price, then press Pay again": "Nagbago ang presyo. Tingnan ang bagong presyo, saka pindutin muli ang Magbayad",
    "Please press Pay again": "Pindutin muli ang Magbayad",
    "You already paid for this report. Your link was sent when you paid": "Bayad mo na ang report na ito. Ipinadala ang link mo noong nagbayad ka",
    "This order is already paid": "Bayad na ang order na ito",
    "PayMongo does not answer right now. Please try again in a minute": "Hindi sumasagot ang PayMongo ngayon. Subukan muli pagkalipas ng isang minuto",
    "The payment page could not be opened. Please try again in a minute": "Hindi mabuksan ang pahina ng bayad. Subukan muli pagkalipas ng isang minuto",
    "Too many tries. Please try again in an hour": "Sobrang daming subok. Subukan muli pagkalipas ng isang oras",
    "Work on this report has started, so it can no longer be changed here": "Sinimulan na ang report na ito, kaya hindi na ito mababago rito",
    "The pin must be on land in the Philippines": "Dapat nasa lupa sa Pilipinas ang pin",
    "The pin was already changed once": "Nabago na ang pin nang isang beses",
    "Nothing to save": "Walang ise-save",
    "This order can no longer be changed": "Hindi na mababago ang order na ito",
    "Tap a shop or add one first": "Pumili o magdagdag muna ng tindahan",
    "Too many messages. Please try again in an hour": "Sobrang daming mensahe. Subukan muli pagkalipas ng isang oras",
    "A refund can be asked for here when the report is late": "Maaaring humingi ng refund dito kapag huli na ang report",
    "The report is not ready yet": "Hindi pa handa ang report",
    "Rating must be 1 to 5": "Dapat 1 hanggang 5 ang marka",
    "Tell us which detail is wrong": "Sabihin kung aling detalye ang mali",
    "Type your question": "I-type ang tanong mo",
    "One follow-up question is included, and it was already asked": "Isang tanong lang ang kasama, at naitanong na ito",
    "No contact details are saved on this order": "Walang naka-save na contact sa order na ito",
    "Your name is required": "Kailangan ang pangalan mo",
    "The email address looks wrong": "Mukhang mali ang email",
    "A mobile number is required so the office can call you": "Kailangan ang numero ng mobile para matawagan ka ng opisina",
    "Please agree to the privacy notice to continue": "Sumang-ayon sa privacy notice para magpatuloy",
    "Too many requests. Please try again later": "Sobrang daming hiling. Subukan muli mamaya",
    "Tell us the business idea to check": "Sabihin ang ideya ng negosyo na titingnan",
    "The mobile number looks wrong. Write it like 0917 123 4567": "Mukhang mali ang numero ng mobile. Isulat nang ganito: 0917 123 4567",
    "Give an email or a mobile number so we can send the report link": "Magbigay ng email o numero ng mobile para maipadala namin ang link ng report",
    "Add your email too. We cannot send a text to a number outside the Philippines": "Ilagay din ang email mo. Hindi kami makapag-text sa numerong nasa labas ng Pilipinas",
    // The names of the businesses (NOUN in js/location_idea.js), without an article. A name that Filipinos use in English stays.
    "if you pay before {hour}": "kung magbabayad ka bago mag-{hour}",
    "The quick report could not be made by itself for this spot. A person prepares your report.": "Hindi nagawa nang awtomatiko ang mabilis na report para sa puwestong ito. Tao ang gagawa ng report mo.",
    "a food stall": "food stall",
    "a fruit and vegetable stand": "tindahan ng prutas at gulay",
    "a tailoring shop": "patahian",
    "a convenience store or minimart": "convenience store o minimart",
    "a meat, frozen goods or rice store": "tindahan ng karne, frozen goods o bigas",
    "a bakery": "panaderya",
    "a pharmacy": "botika",
    "a salon or barber shop": "salon o barber shop",
    "a printing or computer shop": "printing o computer shop",
    "a tutorial or daycare centre": "tutorial o daycare center",
    "an apartment or boarding house": "apartment o boarding house",
    "an eatery": "kainan o karinderya",
    "a milk tea or drinks shop": "tindahan ng milk tea o inumin",
    "a clothing or shoe store": "tindahan ng damit o sapatos",
    "a phone and gadget store": "tindahan ng cellphone at gadget",
    "a furniture or appliance store": "tindahan ng muwebles o appliance",
    "a pawnshop or lending office": "sanglaan o pautangan",
    "a courier or cargo branch": "sangay ng courier o cargo",
    "a medical clinic or laboratory": "klinika o laboratoryo",
    "a spa or massage shop": "spa o masahe",
    "a pet shop or vet clinic": "pet shop o vet clinic",
    "a private school": "pribadong paaralan",
    "a car or motorcycle dealer": "bilihan ng kotse o motor",
    "a car or motorcycle repair shop": "talyer ng kotse o motor",
    "a car or motorcycle parts store": "tindahan ng piyesa ng kotse o motor",
    "a private pool or resort": "private pool o resort",
    "a hotel or inn": "hotel o inn",
    "a vacation rental or campsite": "paupahang bakasyunan o campsite",
    "an amusement place": "pasyalan o libangan",
    "a hospital": "ospital",
    "a funeral home or memorial park": "punerarya o memorial park",
    "a farm that takes visitors": "farm na may bisita",
    "a storage space or warehouse": "storage o bodega",
    "an agri supply or feeds store": "tindahan ng agri supply o feeds",
    "a small factory": "maliit na pagawaan",
    "a construction or contractor office": "opisina ng kontratista",
    "a real estate office": "opisina ng real estate",
  };
  function lang() { return X && X.lang() === "fil" ? "fil" : "en"; }
  function T(text, vars) {
    var s = lang() === "fil" && Object.prototype.hasOwnProperty.call(FIL, text) ? FIL[text] : text;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split("{" + k + "}").join(String(vars[k])); });
    return s;
  }
  function E(text, vars) { return esc(T(text, vars)); }
  /* A business inside a sentence. Filipino uses the English names, without "a" in front. */
  function noun(key) { var t = (IDEA && IDEA.NOUN[key]) || key; return lang() === "fil" ? T(t).replace(/^an? /, "") : t; }

  /* ---------------- small helpers ---------------- */
  function num(n) { return new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0)); }
  function near(n) { n = Number(n) || 0; return n >= 10000 ? num(Math.round(n / 1000) * 1000) : n >= 1000 ? num(Math.round(n / 100) * 100) : num(n); }
  function peso(centavos) { return "\u20b1" + num((Number(centavos) || 0) / 100); }
  function pesos(n) { n = Number(n) || 0; return "\u20b1" + (n >= 1e6 ? (Math.round(n / 1e5) / 10) + "M" : num(n)); }
  function inPH(lat, lon) { return isFinite(lat) && isFinite(lon) && lat >= 4.2 && lat <= 21.3 && lon >= 116.5 && lon <= 127.2; }
  function manilaTime(iso) {
    var ms = Date.parse(iso); if (!isFinite(ms)) return "";
    var t = new Date(ms + 8 * 3600000), now = new Date(Date.now() + 8 * 3600000);
    var h = t.getUTCHours(), hour = h === 12 ? "12 noon" : h === 0 ? "12 midnight" : h < 12 ? h + " AM" : (h - 12) + " PM";
    var sameDay = t.getUTCFullYear() === now.getUTCFullYear() && t.getUTCMonth() === now.getUTCMonth() && t.getUTCDate() === now.getUTCDate();
    var tomorrow = new Date(now.getTime() + 86400000);
    var isTomorrow = t.getUTCMonth() === tomorrow.getUTCMonth() && t.getUTCDate() === tomorrow.getUTCDate();
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var fil = lang() === "fil";
    return hour + (sameDay ? (fil ? " ngayong araw" : " today") : isTomorrow ? (fil ? " bukas" : " tomorrow") : ", " + months[t.getUTCMonth()] + " " + t.getUTCDate()) +
      (new Date(ms).getTimezoneOffset() === -480 ? "" : fil ? " (oras sa Pilipinas)" : " (Philippine time)");
  }
  /* Near the cut-off the promised time holds only for who pays before it: the payment page stays open for an hour. */
  function payBefore() {
    var ends = Date.parse((config && config.pay_by) || "") || 0, left = ends - Date.now(); if (!(left > 0 && left < 2 * 3600000)) return "";
    var h = new Date(ends + 8 * 3600000).getUTCHours();
    return ", " + E("if you pay before {hour}", { hour: h === 0 ? "12 midnight" : h === 12 ? "12 noon" : h < 12 ? h + " AM" : (h - 12) + " PM" });
  }
  function store(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage is optional */ } }
  function read(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key) || "null"); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function uid() { try { return crypto.randomUUID(); } catch (e) { return "k" + Date.now() + Math.random().toString(16).slice(2); } }

  function call(method, path, body, headers) {
    var h = Object.assign({ Accept: "application/json" }, headers || {});
    if (body !== undefined) h["Content-Type"] = "application/json";
    return fetch(API + path, { method: method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (payload) {
        if (!res.ok) { var err = new Error(T(payload.error || "Something went wrong. Please try again")); err.status = res.status; err.payload = payload; throw err; }
        return payload;
      });
    }, function () { var err = new Error(T("No signal. Your answers are saved on this phone. Try again when you are back online.")); err.offline = true; throw err; });
  }
  function staffToken() {
    var client = window.ESREALTY_SUPABASE;
    if (!client) return Promise.resolve("");
    return client.auth.getSession().then(function (r) { return r.data && r.data.session ? r.data.session.access_token : ""; }, function () { return ""; });
  }

  /* ---------------- state ---------------- */
  // Made new each time: a shared one would carry the answers of one order into the next.
  function blank() { return { lat: null, lon: null, place: {}, pinOk: false, light: false, pinBy: "", pinSaid: false, shops: [], noted: "", again: false, mode: "best", ideas: ["", ""], about: "", experience: "", lot: {}, contact: {}, consent: false, broker: false, listing_id: "", agent_slug: "", key: "" }; }
  var form = Object.assign(blank(), read(FORM_KEY, {}));
  if (!form.key) form.key = uid();
  var cameBack = form.lat != null && !!form.lot.tenure; // answers from an earlier visit: offered once, on the first step
  var config = null, configState = "idle", preview = false;
  var snap = null, snapIndex = null, snapState = "idle";
  // The areas a customer can choose (js/location_sure.js), and a pin that came before they were loaded.
  var FIND = window.ESREALTY_LR_FIND || null; // a barangay by its name, typed
  var SURE = window.ESREALTY_LR_SURE || null, areas = null, areasState = "idle", areasAt = 0, waiting = null;
  // The lists of every barangay where people live, read only while the lighter report is sold ("The lighter report" below).
  var wide = { index: null, state: "idle", at: 0, files: {} };
  var root = null, routeNow = null, map = null, pollTimer = null;
  var order = null, orderState = "idle", orderKey = "", sample = null;
  var flash = {};
  // While the pin of a paid order is being moved, the answers of the next order wait here untouched.
  var swap = null;
  function saveForm() { if (!swap) store(FORM_KEY, form); }

  /* The order desk and the area numbers. Without a signal the page says so and asks again by itself: a customer
   * must not be left with a grey button, or be told that orders are closed when they are not. */
  var configAt = 0, snapAt = 0, retryTimer = null;
  function loadConfig(now) {
    if (configState === "loading" || configState === "ready" || (configState === "error" && !now && Date.now() - configAt < 9000)) return;
    var was = configState; configAt = Date.now(); configState = "loading";
    call("GET", "/config").then(function (c) { config = c; return c.enabled ? "" : staffToken(); })
      .then(function (token) { preview = !!token; configState = "ready"; }, function () { configState = "error"; retryLater(); })
      .then(function () { if (configState === "ready") { loadWide(); if (areas && form.light) settle(); } if (configState !== was) redraw(); });
  }
  /* A page can stay open for hours. The promised time moves on at the cut-off (`pay_by`), and a price or the switch may
   * change, so the desk is asked again when that moment has passed or its answer is ten minutes old. What somebody
   * typed stays (redraw), and without an answer the page stays as it is. */
  var freshTimer = null;
  function freshConfig() {
    if (configState !== "ready" || !config || !root || !root.isConnected || !routeNow || routeNow.path !== "location-report") return;
    var ends = Date.parse(config.pay_by || "") || 0, now = Date.now(), old = now - configAt;
    clearTimeout(freshTimer); if (ends > now) freshTimer = setTimeout(freshConfig, Math.min(ends - now + 2000, 3600000));
    if (old < 600000 && !(ends && ends < now && configAt < ends)) return;
    configAt = now; var was = JSON.stringify(config);
    call("GET", "/config").then(function (c) {
      if (JSON.stringify(c) === was) return;
      return (c.enabled ? Promise.resolve("") : staffToken()).then(function (token) { config = c; preview = !!token; loadWide(); if (areas && form.light) settle(); redraw(); });
    }).catch(function () {});
  }
  function loadSnapshot(now) {
    if (snapState === "loading" || snapState === "ready" || (snapState === "error" && !now && Date.now() - snapAt < 9000)) return;
    var was = snapState; snapAt = Date.now(); snapState = "loading";
    fetch(SNAPSHOT_URL).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (d) {
      snap = d; snapIndex = {};
      d.cells.forEach(function (c) { snapIndex[c[0] + "," + c[1]] = c; });
      snapState = "ready";
    }, function () { snapState = "error"; retryLater(); }).then(function () { if (snapState !== was) redraw(); });
  }
  function loadAreas(now) {
    if (!SURE || areasState === "loading" || areasState === "ready" || (areasState === "error" && !now && Date.now() - areasAt < 9000)) return;
    var was = areasState; areasAt = Date.now(); areasState = "loading";
    fetch(AREAS_URL).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (d) {
      areas = SURE.open(d); areasState = "ready"; settle();
      if (waiting) { var w = waiting; waiting = null; if (!setPin(w[0], w[1], false, "link")) flash.pin = NOT_HERE; }
    }).catch(function () { areas = null; areasState = "error"; retryLater(); }).then(function () { if (areasState !== was) redraw(); });
  }
  /* The answers kept on this phone may name a spot that we do not cover, or no longer. The pin then goes back to the
   * chosen barangay; if that is off the list too, the area is asked again. */
  function settle() {
    if (form.lat == null || !areas) return;
    // A kept spot of the lighter report waits until we know that it is still sold, and have the list of its province.
    if (form.light) {
      if (configState !== "ready") return;
      if (wideOn()) loadList(form.place.province);
      if (lighterOn() && !(wideOn() && /^(ready|none)$/.test(listState(form.place.province)))) return;
    }
    var p = placeAt(form.lat, form.lon), b = p ? null : home(); form.pinOk = !!(p || b);
    if (p) form.place = p; else { form.lat = b ? b[1] : null; form.lon = b ? b[2] : null; form.pinBy = b ? "list" : ""; form.pinSaid = false; form.way = null; if (!b) form.place = {}; }
    form.light = lightAt(form.lat, form.lon);
    saveForm();
  }
  /* The chosen barangay on the list: its name and the spot its pin starts from. */
  function home() { var p = form.place; return areas && p.barangay ? barangaysOf(p.province, p.town).filter(function (b) { return b[0] === p.barangay; })[0] : null; }

  /* ---------------- the lighter report ---------------- */
  /* Outside the sure areas the office can sell a lighter report (README, "The lighter report"). While it does, the
   * lists hold every barangay where people live (data/location-snapshot/areas/, made by tools/location/sure.py: one
   * small file a province), each marked with the report it gets, and the pin may stand anywhere near the chosen
   * barangay: on a sure dot it is the full report, anywhere else the lighter one, at its own price. With the switch
   * off none of this is read and the form is as it was. A paid lighter order keeps its right to one pin change. */
  var REACH = 5000; // metres a pin may stand from the spot its barangay starts at
  function lighterOn() { return !!(config && config.lighter) || (!!swap && !!order && (order.place || {}).report === "lighter"); }
  function wideOn() { return lighterOn() && wide.state === "ready"; }
  function loadWide(now) {
    if (!lighterOn() || wide.state === "loading" || wide.state === "ready" || (wide.state === "error" && !now && Date.now() - wide.at < 9000)) return;
    wide.at = Date.now(); wide.state = "loading";
    fetch(WIDE_URL + "index.json").then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (d) { wide.index = d; wide.state = "ready"; if (form.place.province) loadList(form.place.province); }, function () { wide.state = "error"; retryLater(); })
      .then(function () { settle(); redraw(); });
  }
  function typingName() { var f = document.activeElement; return !!f && !!root && root.contains(f) && f.matches("[data-lr-findin]"); }
  function slugOf(province) { var x = wide.index ? wide.index.provinces.filter(function (p) { return p[0] === province; })[0] : null; return x ? x[1] : ""; }
  function listState(province) { var f = wide.files[slugOf(province)]; return f ? f.state : slugOf(province) ? "idle" : "none"; }
  function loadList(province, now) {
    var slug = slugOf(province), f = slug && (wide.files[slug] || (wide.files[slug] = { state: "idle", d: null, at: 0 }));
    if (!f || f.state === "loading" || f.state === "ready" || (f.state === "error" && !now && Date.now() - f.at < 9000)) return;
    f.at = Date.now(); f.state = "loading";
    fetch(WIDE_URL + slug + ".json").then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (d) { f.d = d; f.state = "ready"; }, function () { f.state = "error"; retryLater(); })
      .then(function () {
        settle();
        // A list with one entry answers itself, also when it arrives after the choice.
        if (f.d && root && root.isConnected && form.place.province === province && (!form.place.barangay || form.lat == null) && root.querySelector("[data-lr-area]")) chooseArea({ province: province, town: form.place.town, barangay: form.place.barangay });
        else { paintArea(); paintPlace(); }
      });
  }
  /* A row as the sure list has it (name, where the pin starts, nothing, covered in part), then the people within
   * 1 km of that spot, the kinds of business with enough people and on the low side there, and the report:
   * 2 full, 1 full in a part of the barangay, 0 lighter. */
  function wideRow(b) { return [b[0], b[1], b[2], null, b[6] === 1 ? 1 : 0, b[3], b[4], b[5], b[6]]; }
  function provincesOf() { return wideOn() ? wide.index.provinces.map(function (x) { return x[0]; }) : areas ? areas.provinces : []; }
  function townsOf(province) {
    if (!wideOn()) return areas ? SURE.towns(areas, province) : [];
    var f = wide.files[slugOf(province)]; if (!f || !f.d) { loadList(province); return []; }
    return f.d.towns.map(function (t) { return t[0]; });
  }
  function barangaysOf(province, town) {
    if (!wideOn()) return areas ? SURE.barangays(areas, province, town) : [];
    var f = wide.files[slugOf(province)], t = f && f.d ? f.d.towns.filter(function (x) { return x[0] === town; })[0] : null;
    return t ? t[1].map(wideRow) : [];
  }
  /* The place a pin stands in, or null where no report is sold: a sure dot first, then, for the lighter report, the
   * chosen barangay while the pin is within reach of it. */
  function placeAt(lat, lon) {
    var p = SURE.at(areas, lat, lon, form.place); if (p || !lighterOn()) return p;
    var b = home(); if (b && Math.hypot((lat - b[1]) * 111000, (lon - b[2]) * 108000) <= REACH) return { barangay: b[0], town: form.place.town, province: form.place.province };
    // The spot a paid lighter order stands on is known from the order itself: its pin change starts there, before any list has arrived.
    var o = swap && order && Math.hypot(lat - order.lat, lon - order.lon) < 1e-5 ? order.place || {} : {};
    return o.report === "lighter" && o.barangay ? { barangay: o.barangay, town: o.town, province: o.province } : null;
  }
  function lightAt(lat, lon) { return lat != null && !!areas && lighterOn() && !SURE.at(areas, lat, lon); }
  function lightNow() { return !!form.light && form.lat != null && lighterOn(); }
  /* Batangas has its own two prices. A server from before that does not send them. */
  function isHome(place) { return !!place && place.province === "Batangas"; }
  function priceKey() { var k = (lightNow() ? "light_" : "") + "price_centavos"; return isHome(form.place) && config["home_" + k] ? "home_" + k : k; }
  function priceNow() { return !config ? null : config[priceKey()]; }
  /* Said before an area is chosen, when Batangas pays less than the rest. */
  function twoPrices() {
    if (!canOrder() || !config.home_price_centavos) return "";
    var row = function (name, a, b) { return '<tr><th scope="row">' + E(name) + '</th><td>' + peso(a) + '</td><td>' + peso(b) + '</td></tr>'; }, both = lighterOn() && config.home_light_price_centavos;
    if (!both && config.home_price_centavos === config.price_centavos) return "";
    return '<table class="lr-prices"><caption>' + E("Price of a report") + '</caption><thead><tr><td></td><th scope="col">' + E("Batangas") + '</th><th scope="col">' + E("Elsewhere") + '</th></tr></thead><tbody>' + row("Full report", config.home_price_centavos, config.price_centavos) + (both ? row("Lighter report", config.home_light_price_centavos, config.light_price_centavos) : "") + '</tbody></table>';
  }
  /* The other report than the one a paid order is for: its pin cannot move there, since the two have two prices. */
  function otherReport() { return !!swap && !!order && form.lat != null && form.pinOk && ((order.place || {}).report === "lighter") !== !!form.light; }
  /* Nor between Batangas and the rest of the country, while those have two prices. */
  function otherPrice() { return !!swap && !!order && !!config && form.lat != null && form.pinOk && isHome(order.place) !== isHome(form.place) && (function (k) { return !!config["home_" + k] && config["home_" + k] !== config[k]; })((form.light ? "light_" : "") + "price_centavos"); }
  function retryLater() { clearTimeout(retryTimer); retryTimer = setTimeout(retryNow, 10000); }
  function retryNow() {
    clearTimeout(retryTimer);
    if (!root || !root.isConnected || !routeNow) return;
    if (routeNow.path === "location-report") { if (configState === "error") loadConfig(true); if (snapState === "error") loadSnapshot(true); if (areasState === "error") loadAreas(true); if (wide.state === "error") loadWide(true); if (wideOn() && form.place.province && listState(form.place.province) === "error") loadList(form.place.province, true); }
    else if (orderState === "error" && /^report\//.test(routeNow.path)) { var k = parseKey(routeNow.path); if (k) loadOrder(k, true); }
  }
  if (window.addEventListener) {
    window.addEventListener("online", retryNow);
    // Back from the payment page the browser may show this page as it was left, with a grey button that says "Opening".
    window.addEventListener("pageshow", function (ev) { if (ev.persisted) redraw(); });
    document.addEventListener("visibilitychange", function () { if (!document.hidden) freshConfig(); });
  }
  function retryButton() { return '<button type="button" class="lr-btn lr-btn-primary" data-lr-retry>' + E("Try again") + '</button>'; }
  /* Why nothing can be ordered right now, in one line. */
  function deskSays() { return configState === "error" ? "We cannot reach the order desk. Check your signal." : config && config.paused ? "Orders are paused today. Please come back tomorrow." : "Orders open soon. You can still talk to a broker about this lot."; }
  function cellAt(lat, lon) {
    if (!snap || lat == null) return null;
    var c = snapIndex[Math.round((lat - snap.lat0) / snap.step) + "," + Math.round((lon - snap.lon0) / snap.step)];
    if (!c) return null;
    var o = {}; snap.cols.forEach(function (k, i) { o[k] = c[i]; });
    return o;
  }
  // "Cebu City" and "Makati" stand as their own province on the map: named once.
  function placeLabel(p) { return [p.barangay, p.town, p.province].filter(function (x, i, all) { return x && all.indexOf(x) === i; }).join(", "); }

  /* ---------------- shared pieces ---------------- */
  /* Small line icons, drawn here so nothing extra is fetched. */
  var ICONS = {
    shop: '<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.6 1 1.4 1 2.5h6c0-1.1.3-1.9 1-2.5A6 6 0 0 0 12 3z"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    leaf: '<path d="M4 20c1-9 6-15 16-16-1 10-7 15-16 16z"/><path d="M4 20l8-8"/>',
    signal: '<path d="M5 20v-4M10 20v-8M15 20V8M20 20V4"/>',
    rank: '<path d="M9 20V8h6v12"/><path d="M3 20v-7h6"/><path d="M15 16h6v4"/><path d="M2 20h20"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
    wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M15 15h3"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    cross: '<path d="M6 6l12 12M18 6L6 18"/>',
    clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8.5 13l2.5 2.5 4.5-5"/>',
    doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 13h6M9 17h6"/>',
    road: '<path d="M8 3L5 21M16 3l3 18M12 4v3M12 10.5v3M12 17v3"/>',
    slope: '<path d="M3 20l7-12 4 6 2-3 5 9z"/>',
    building: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/>',
    height: '<path d="M12 20V5M7 10l5-5 5 5M4 20h16"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    target: '<circle cx="12" cy="12" r="6.500"/><circle cx="12" cy="12" r="1.500"/><path d="M12 2v3.500M12 18.500V22M2 12h3.500M18.500 12H22"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    pin: '<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    star: '<path d="M12 3.5L14.6 8.8 20.5 9.7 16.3 13.8 17.3 19.6 12 16.9 6.7 19.6 7.7 13.8 3.5 9.7 9.4 8.8z"/>',
    flag: '<path d="M6 21V4"/><path d="M6 4h11l-2 4 2 4H6"/>',
    car: '<path d="M4 16v-4l2-5h12l2 5v4z"/><path d="M4 12h16"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>',
    bike: '<circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="M5.5 16.5L9 10h6l3.5 6.5M9 10l3 6.5h3M15 10l-1-3h3"/>',
    walk: '<circle cx="13" cy="4.5" r="2"/><path d="M9 21l3-7-2.5-2.5L11 7.5l3 2 3 .5M12 14l3 3 1 4M7 12l1.5-3.5L11 7.5"/>',
    school: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V17c3.5 2.6 8.5 2.6 12 0v-5.5"/><path d="M22 9v6"/>',
    plus: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    drop: '<path d="M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3z"/><path d="M9 14.500a3 3 0 0 0 3 3"/>',
    cart: '<path d="M4 8.500h16L18.500 4h-13z"/><path d="M6 8.500V17h12V8.500M6 12.500h12"/><circle cx="9" cy="19" r="1.700"/><circle cx="15" cy="19" r="1.700"/>',
    bowl: '<path d="M3 11.500h18a9 9 0 0 1-6 8.500H9a9 9 0 0 1-6-8.500z"/><path d="M9.500 8c-1-1.500 1-2.500 0-4M14.500 8c-1-1.500 1-2.500 0-4"/>',
    pill: '<rect x="2.500" y="8" width="19" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="M9.200 9.200l5.600 5.600"/>',
    washer: '<rect x="4.500" y="3" width="15" height="18" rx="2"/><circle cx="12" cy="13.500" r="4.500"/><path d="M7.500 6h2M8 14c1.300-1 2.700 1 4 0s2.700-1 4 0"/>',
    cup: '<path d="M6.500 9h11l-1.300 12H7.800z"/><path d="M5 9h14M7.500 9V6.500h9V9M13 6.500l1-4h2.500"/>',
    hammer: '<path d="M12.500 8.500L3.500 17.500l3 3 9-9"/><path d="M10 6l3.500-3.500h3L21 7v3l-3.500 3.500z"/>',
    brush: '<path d="M4 4h13v6H4z"/><path d="M17 7h3v5.500h-9V15"/><path d="M9.500 15h3v6h-3z"/>',
    key: '<circle cx="8" cy="15.500" r="4.500"/><path d="M11.300 12.200L20 3.500M16 7.500l3 3M13.500 10l2 2"/>',
    calendar: '<rect x="3.500" y="5" width="17" height="15.500" rx="2"/><path d="M3.500 10h17M8 3v4M16 3v4M8 14h3M13.500 14h2.500"/>',
    land: '<path d="M2.500 16.500L9 9.500h12.500L15 16.500z"/><path d="M6 6.500V12.800M6 6.500l4.500 1.500L6 9.500"/>',
    bed: '<path d="M3 19V6M3 15.500h18V19M21 15.500V13a3 3 0 0 0-3-3h-7v5.500"/><circle cx="7" cy="11.500" r="2"/>',
    ball: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.600 5.600c3.500 3.500 3.500 9.300 0 12.800M18.400 5.600c-3.500 3.500-3.500 9.300 0 12.800"/>',
    pool: '<path d="M8 15V5.500a2 2 0 0 1 4 0M15 15V5.500a2 2 0 0 1 4 0M8 8.500h7M8 12h7"/><path d="M2 18.500c1.700 0 1.700 1.500 3.300 1.500S7 18.500 8.700 18.500s1.700 1.500 3.300 1.500 1.700-1.500 3.300-1.500 1.700 1.500 3.400 1.500 1.600-1.500 3.300-1.500"/>',
    tent: '<path d="M3 20.500L12 5l9 15.500z"/><path d="M12 5V2.500M8.500 20.500L12 13l3.500 7.500"/>',
    sprout: '<path d="M12 21v-9M6 21h12"/><path d="M12 13c0-4-3-6-7.500-6 0 4 3 6 7.500 6z"/><path d="M12 10.500C12 7 14.500 5 19.500 5c0 4-3 6-7.500 5.500z"/>',
    box: '<path d="M3 8l9-5 9 5v8.500l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8.500"/>',
    fuel: '<path d="M5 21V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v16M3.500 21h12M5 10h9"/><path d="M14 13h1a1.500 1.500 0 0 1 1.500 1.500V17a1.750 1.750 0 0 0 3.500 0V9l-3-3"/>',
    bolt: '<path d="M13 2.500L4.500 13.500H11l-1 8 8.500-11H12z"/>',
    chair: '<path d="M6 12V6a2.500 2.500 0 0 1 2.500-2.500h7A2.500 2.500 0 0 1 18 6v6"/><path d="M4 11.500a2 2 0 0 1 2 2V15h12v-1.500a2 2 0 1 1 3.500 1.300V18.500h-19V14.800A2 2 0 0 1 4 11.500zM5 18.500V21M19 18.500V21"/>',
    phone: '<rect x="7" y="2.500" width="10" height="19" rx="2"/><path d="M11 18.500h2"/>'
  };
  function ico(name) { return '<svg class="lr-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICONS[name] || "") + '</svg>'; }
  /* The picture of a business, by its name in the calculator. The shop front stands for the rest. */
  var BIZ_ICON = [[/water refill/, "drop"], [/food stall|fruit/, "cart"], [/eatery|restaurant|cater|meat|bakery|bar\//, "bowl"], [/pharm|clinic|dental|hospital/, "pill"], [/laundry/, "washer"], [/coffee|milk tea/, "cup"], [/hardware|construction|repair/, "hammer"], [/dorm|hotel|rental|spa/, "bed"],
    [/car wash|car\/|auto\/motor parts/, "car"], [/sport|gym/, "ball"], [/pool|resort/, "pool"], [/events/, "tent"], [/farm|agri supply/, "leaf"], [/plant/, "sprout"], [/storage|courier|factory/, "box"], [/gas station|LPG/, "fuel"], [/school|tutorial/, "school"], [/furniture/, "chair"], [/phones/, "phone"], [/subdivision/, "home"]];
  function bizIcon(key) { var hit = BIZ_ICON.filter(function (x) { return x[0].test(String(key || "")); })[0]; return hit ? hit[1] : "shop"; }
  /* One thin bar. `pct` is its length; the fill grows from the left when the bar is first seen. */
  function bar(pct, quiet) { return '<span class="lr-bar' + (quiet ? " lr-bar-quiet" : "") + '"><i style="width:' + Math.max(0, Math.min(100, Math.round(pct))) + '%"></i></span>'; }
  function dots(n) { return '<span class="lr-dots" aria-hidden="true">' + [1, 2, 3].map(function (i) { return '<i' + (i <= n ? ' class="on"' : "") + '></i>'; }).join("") + '</span>'; }
  /* The order: the form first (the area from the lists, whose the place is, what stands there and whether anything must
   * be built; its size, with only the questions that fit those answers; what the customer wants to know). Then the pin:
   * the form has already moved it to the barangay, so it only needs a small move to the lot. Then the free look at the
   * area, and payment for the result. */
  var STEPS = ["Place", "Size", "Goal", "Pin", "Area", "Pay"];
  /* The steps behind the customer can be tapped to go back to them. */
  function progress(n) {
    return '<ol class="lr-steps" data-lr-in aria-label="' + E("Step {n} of 6", { n: n }) + '">' + STEPS.map(function (s, i) {
      // With the free first result on, nothing is paid at the last step, so it is not called "Pay".
      var name = '<i></i><span>' + (i === 5 && seeFirst() ? E("Result") : E(s)) + '</span>';
      return '<li class="' + (i + 1 < n ? "done" : i + 1 === n ? "now" : "") + '"' + (i + 1 === n ? ' aria-current="step"' : "") + '>' + (i + 1 < n ? '<a href="#/location-report?step=' + (i + 1) + '">' + name + '</a>' : name) + '</li>';
    }).join("") + '</ol>';
  }
  function backLink(step) { return '<a class="lr-btn lr-btn-quiet lr-back" href="#/location-report?step=' + step + '">' + E("Back") + '</a>'; }
  /* The bar with the way back, the main button and one line that says what counts now. On a phone it
   * stays in thumb reach; while a text box is being typed in it lets go, so it never covers the box. */
  function dock(back, action, sum, sheet) {
    var open = sheet ? '<button type="button" class="lr-sheetbtn" data-lr-sheetopen aria-haspopup="dialog" aria-label="' + E("Your report so far") + '">' + ico("doc") + '</button>' : "";
    return '<div class="lr-dock">' + (sum || open ? '<div class="lr-dock-sum">' + (sum || "") + open + '</div>' : "") + '<div class="lr-dock-row">' + (back ? backLink(back) : "") + action + '</div></div>';
  }
  /* A step, with what the report knows so far beside it when the screen is wide enough; on a phone the button in the
   * bar opens the same as a sheet. The first three steps, the form itself, carry the paper model of the place. */
  function stepPage(n, cls, main) {
    var m = n < 5 ? model() : null;
    return '<div class="lr-cols"><section class="lr-step ' + cls + '">' + progress(n) + (n < 4 ? main.replace("</h1>", "</h1>" + stage(m)) : main) + '</section><aside class="lr-side" aria-label="' + E("Your report so far") + '"><div data-lr-side>' + stage(m) + '<div class="lr-sofar" data-lr-sofar>' + sideBody(n) + '</div></div></aside></div>' +
      '<dialog class="lr-sheet" data-lr-sheet aria-label="' + E("Your report so far") + '"></dialog>';
  }
  /* The model of the place (js/location_draw.js). Drawn once for every place it stands in, and drawn again only when
   * something on it changed: only the new part moves. */
  var drawn = [], modelKey = "", modelSvg = "";
  function model() {
    if (!DRAW) return null;
    var idea = form.mode === "idea" && ideaKind(form.ideas[0]);
    var m = DRAW.scene(form.lot, { placed: form.lat != null, was: drawn, idea: idea && idea.type === "business" ? bizIcon(idea.key) : "", icon: function (name) { return ICONS[name] || ""; } }), key = m.parts.join("|");
    // Shown again, on the next step for one, it stands still.
    if (key !== modelKey) { modelKey = key; modelSvg = m.svg; drawn = m.parts; } else modelSvg = modelSvg.replace(/ lr-dw-new/g, "");
    return { svg: modelSvg, key: modelKey };
  }
  function stage(m) { return m ? '<figure class="lr-stage" data-lr-stage>' + m.svg + '<figcaption data-lr-stagecap>' + stageCap() + '</figcaption></figure>' : ""; }
  function stageCap() {
    var size = LAND && LAND.roomText(form.lot);
    return form.lat == null ? '<span>' + E("Your place takes shape here as you answer.") + '</span>' : '<b>' + ico("pin") + esc(form.place.barangay || "") + '</b>' + (size ? '<b>' + esc(T(size)) + '</b>' : "");
  }
  function paintStage() {
    var hosts = root ? root.querySelectorAll("[data-lr-stage]") : []; if (!hosts.length) return;
    var was = modelKey, m = model();
    hosts.forEach(function (h) { if (m.key !== was) h.querySelector("svg").outerHTML = m.svg; var c = h.querySelector("[data-lr-stagecap]"), t = stageCap(); if (c.innerHTML !== t) c.innerHTML = t; });
  }
  function sideBody(n) {
    if (form.lat == null) return '<h2>' + E("In the full report") + '</h2>' + addsList() + sampleCard();
    var size = LAND && LAND.roomOf(form.lot), yours = PLACE ? PLACE.labels(form.lot) : [];
    var row = function (icon, text, small, step) { return text ? '<li>' + ico(icon) + '<span>' + text + (small ? '<small>' + small + '</small>' : "") + '</span>' + (step !== n ? '<a href="#/location-report?step=' + step + '">' + E("Edit") + '</a>' : "") + '</li>' : ""; };
    var k = size && LAND.kinds(form.lot), idea = form.mode === "idea" && form.ideas.filter(Boolean).join(", ");
    return (n < 5 ? '<p class="lr-fine lr-drawnote">' + E("A drawing of your answers, not of your real lot.") + '</p>' : spotMap(form.lat, form.lon, { h: 230, z: form.pinSaid ? 16 : 15, sqm: size && form.pinSaid ? size.sqm : 0 })) + '<h2>' + E("Your report so far") + '</h2>' + '<ul class="lr-known">' +
      row("pin", esc(placeLabel(form.place) || form.place.label || ""), "", 1) +
      row("key", yours.length ? esc(T(yours[0])) : "", esc(yours.slice(1).map(function (x) { return T(x); }).join(". ")), 1) +
      row("home", n < 2 ? "" : size ? esc(T(LAND.roomText(form.lot))) : esc(T(form.lot.area || form.lot.floor_area || "")), k ? E("{n} of {all} kinds of business fit it.", { n: k.fit.length + k.tight.length, all: k.all }) : "", 2) +
      row("road", n < 2 ? "" : esc(T(form.lot.road || "")), "", 2) +
      (n > 2 ? row(idea ? "bulb" : "shop", E(idea ? "Is my business idea good here?" : "What business fits here?"), idea ? esc(idea) : "", 3) : "") + '</ul>' +
      (canOrder() ? '<p class="lr-side-price"><b>' + esc(priceText()) + '</b>' + (config.ready_by ? '<span>' + E("Ready by {time}", { time: manilaTime(config.ready_by) }) + '</span>' : "") + '</p>' : "") + savedNote();
  }
  /* The answers are kept on the device as they are given. Starting over asks once more. */
  function savedNote(ask) {
    return '<div class="lr-saved" data-lr-saved>' + (ask ? '<p>' + E("This clears every answer.") + '</p><button type="button" class="lr-btn lr-btn-quiet" data-lr-restart="yes">' + E("Yes, clear my answers") + '</button><button type="button" class="lr-link" data-lr-restart="no">' + E("Keep my answers") + '</button>' :
      '<span>' + ico("check") + E("Saved on this device") + '</span><button type="button" class="lr-link" data-lr-restart="ask">' + E("Start over") + '</button>') + '</div>';
  }
  function paintSide(n) { var el = root && root.querySelector("[data-lr-sofar]"); if (el) el.innerHTML = sideBody(n); paintStage(); }
  function openSheet() {
    var s = root.querySelector("[data-lr-sheet]"); if (!s || !s.showModal) return;
    s.innerHTML = '<div class="lr-sheet-in"><button type="button" class="lr-sheet-x" data-lr-sheetclose aria-label="' + E("Close") + '">' + ico("cross") + '</button><div class="lr-sofar">' + sideBody(stepNow()) + '</div></div>'; s.showModal();
  }
  /* Where the customer stopped the last time: the first step whose answer is missing. */
  function nextStep() { return form.lat == null || !placeDone() ? 1 : !((form.lot.area || form.lot.floor_area) && form.lot.road) ? 2 : form.pinOk && form.pinSaid ? 5 : 3; }
  function welcome(ask) {
    if (ask) return '<div class="lr-welcome" data-lr-welcome><p>' + E("This clears every answer.") + '</p><button type="button" class="lr-btn lr-btn-quiet" data-lr-restart="yes">' + E("Yes, clear my answers") + '</button><button type="button" class="lr-link" data-lr-restart="no">' + E("Keep my answers") + '</button></div>';
    return cameBack && nextStep() > 1 ? '<div class="lr-welcome" data-lr-welcome><p>' + E("Welcome back. Your answers are still here.") + '</p><a class="lr-btn lr-btn-primary" href="#/location-report?step=' + nextStep() + '">' + E("Continue where I stopped") + '</a><button type="button" class="lr-link" data-lr-restart="ask">' + E("Start over") + '</button></div>' : "";
  }
  /* What the customer pays for, and a drawn look at it that opens the sample. */
  var ADDS = [["rank", "Best businesses, ranked"], ["road", "How customers get there, on a map"], ["pin", "Rivals by name and distance"], ["home", "What your place has room for"], ["hammer", "Cost to build, renovate or rent"], ["wallet", "Spending within reach"], ["bulb", "Your own idea, checked"], ["doc", "PDF and spreadsheet"]];
  // The lighter report: what it holds, and in one line what it leaves out.
  var LIGHT_ADDS = [["people", "Businesses sorted by the people nearby"], ["clipboard", "A count sheet for the shops, to fill in on foot"], ["road", "How customers get there, on a map"], ["home", "What your place has room for"], ["hammer", "Cost to build, renovate or rent"], ["wallet", "Spending within reach"], ["bulb", "Your own idea, held against the people nearby"], ["doc", "PDF and spreadsheet"]];
  function lightAdds() { return '<ul class="lr-addlist">' + LIGHT_ADDS.map(function (a) { return '<li>' + ico(a[0]) + '<span>' + E(a[1]) + '</span></li>'; }).join("") + '</ul><p class="lr-fine">' + E("Left out: a score, a best business, and a comparison of the shops nearby. Our map of shops is too thin here for those.") + '</p>'; }
  function addsList() { return '<ul class="lr-addlist">' + ADDS.map(function (a) { return '<li>' + ico(a[0]) + '<span>' + E(a[1]) + '</span></li>'; }).join("") + '</ul>'; }
  function sampleCard() {
    return '<a class="lr-sample" href="#/report/sample"><svg viewBox="0 0 88 104" aria-hidden="true"><rect class="lr-sample-page" x="1" y="1" width="86" height="102" rx="8"/><path class="lr-sample-track" d="M31 44a18 18 0 1 1 26 0"/><path class="lr-sample-fill" d="M31 44a18 18 0 0 1 24-26.500"/>' +
      [58, 72, 86].map(function (y, i) { return '<path class="lr-sample-tick" d="M12 ' + y + 'l3 3 5-6"/><path class="lr-sample-line" d="M27 ' + y + 'h' + [48, 38, 44][i] + '"/>'; }).join("") + '</svg>' +
      '<span><b>' + E("See a sample report") + '</b><small>' + E("A real spot in Bauan town, Batangas") + '</small></span></a>';
  }
  /* Small pictures of the real sample report. Made again when the report's look changes (README, "Pictures of the sample"). */
  var LOOKS = [["answer", "The answer first"], ["people", "Customers near you"], ["money", "Money in and out"], ["pdf", "PDF to keep"]];
  function lookInside() {
    return '<h2>' + E("A look inside") + '</h2><a class="lr-peek" href="#/report/sample" aria-label="' + E("See a sample report") + '">' + LOOKS.map(function (x) { return '<span><i style="background-image:url(assets/report-look/' + x[0] + '.webp?v=1)"></i>' + E(x[1]) + '</span>'; }).join("") + '</a>' +
      '<p class="lr-peeklink"><a href="#/report/sample">' + E("See a sample report") + '</a><small>' + E("A real spot in Bauan town, Batangas") + '</small></p>';
  }
  function previewNote() { return preview && config && !config.enabled ? '<p class="lr-note lr-note-staff">' + E("Preview for staff: the page is not open to the public yet. Your order is a test.") + '</p>' : ""; }
  function canOrder() { return !!config && (config.enabled || preview); }
  function priceText() { return peso(config ? priceNow() : 99900); }

  /* A still map of a spot, made of the same pictures of the open map as the big one. `o`: w and h in dots, z the
   * zoom, and `sqm` to draw a lot of that size on it, to scale (then the zoom follows the size). */
  function tilesOf(lat, lon, z, w, h) {
    var n = 256 * Math.pow(2, z), sin = Math.sin(lat * Math.PI / 180), x = (lon + 180) / 360 * n - w / 2, y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * n - h / 2, out = "";
    for (var i = Math.floor(x / 256); i * 256 < x + w; i++) for (var j = Math.floor(y / 256); j * 256 < y + h; j++) out += '<image href="https://tile.openstreetmap.org/' + z + '/' + i + '/' + j + '.png" x="' + (i * 256 - x).toFixed(1) + '" y="' + (j * 256 - y).toFixed(1) + '" width="256.5" height="256.5"/>';
    return out;
  }
  function metresPerDot(lat, z) { return 156543.034 * Math.cos(lat * Math.PI / 180) / Math.pow(2, z); }
  function spotMap(lat, lon, o) {
    if (lat == null || !inPH(lat, lon)) return "";
    o = o || {}; var w = o.w || 512, h = o.h || 160, side = o.sqm ? Math.sqrt(o.sqm) : 0, z = o.z || 16;
    if (side) for (z = 19; z > 12 && side / metresPerDot(lat, z) > h * 0.5;) z--;
    var px = side ? Math.max(8, side / metresPerDot(lat, z)) : 0;
    return '<div class="lr-spotmap' + (o.cls ? " " + o.cls : "") + '"><svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid slice" role="img" aria-label="' + E("Map of the spot") + '">' + tilesOf(lat, lon, z, w, h) +
      (px ? '<rect class="lr-lotbox" x="' + (w / 2 - px / 2).toFixed(1) + '" y="' + (h / 2 - px / 2).toFixed(1) + '" width="' + px.toFixed(1) + '" height="' + px.toFixed(1) + '"/>' : "") + '</svg>' + (px ? "" : '<span class="lr-m-you">' + ico("pin") + '</span>') +
      (o.bare ? "" : '<a class="lr-osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">\u00a9 OpenStreetMap</a>') + '</div>';
  }
  /* The one drawn idea of the page: distance rings around the pin, on the map of the place itself. */
  function rings(p05, p1, lat, lon) {
    return '<svg class="lr-rings" data-lr-in viewBox="0 0 320 280" role="img" aria-label="' + esc(T("people within 500 m") + ": " + num(p05) + ". " + T("people within 1 km") + ": " + num(p1)) + '">' +
      (lat != null && inPH(lat, lon) ? ringMap(lat, lon) : "") + '<circle class="lr-ring lr-ring-3" cx="160" cy="156" r="112"/><circle class="lr-ring lr-ring-1" cx="160" cy="156" r="56"/>' +
      '<path class="lr-ring-pin" d="M160 140c-6.6 0-12 5.2-12 11.6 0 8.2 12 20.4 12 20.4s12-12.200 12-20.400c0-6.400-5.400-11.600-12-11.600z"/><circle cx="160" cy="152" r="4" fill="#fff"/>' +
      '<text class="lr-ring-n" x="160" y="92" text-anchor="middle" data-lr-count="' + Math.round(p05) + '" data-lr-fmt="near">' + esc(near(p05)) + '</text><text class="lr-ring-l" x="160" y="204" text-anchor="middle">500 m</text>' +
      '<text class="lr-ring-n" x="160" y="30" text-anchor="middle" data-lr-count="' + Math.round(p1) + '" data-lr-fmt="near">' + esc(near(p1)) + '</text><text class="lr-ring-l" x="160" y="258" text-anchor="middle">1 km</text></svg>';
  }
  /* The map under the rings, cut to the 1 km circle: 112 units are 1,000 m. */
  function ringMap(lat, lon) {
    var k = metresPerDot(lat, 14) / (1000 / 112), w = 224 / k;
    return '<defs><clipPath id="lr-ringcut"><circle cx="160" cy="156" r="112"/></clipPath></defs><g clip-path="url(#lr-ringcut)"><g class="lr-ring-map" transform="translate(48 44) scale(' + k.toFixed(4) + ')">' + tilesOf(lat, lon, 14, w, w) + '</g></g>';
  }
  /* ---------------- the area lists (step 1) and the pin (step 4) ---------------- */
  /* Is there a road at the pin? Read from the country's road pictures (tools/location/ways.py), on this
   * phone: the pin is sent nowhere. `form.way` keeps the answer, so the free area page can warn as well. */
  var wayPics = {}, waySeq = 0, wayTimer = null;
  /* A picture that holds figures, as a function of column and row that answers the grey of that dot. */
  function greys(url) {
    return new Promise(function (ok, no) {
      var im = new Image();
      im.onload = function () { try { var cv = document.createElement("canvas"); cv.width = im.naturalWidth; cv.height = im.naturalHeight; var x = cv.getContext("2d", { willReadFrequently: true }); x.imageSmoothingEnabled = false; x.drawImage(im, 0, 0); var d = x.getImageData(0, 0, cv.width, cv.height).data, w = cv.width; ok(function (i, j) { return d[4 * (j * w + i)]; }); } catch (e) { no(e); } };
      im.onerror = no; im.src = url;
    });
  }
  function wayPic(name) {
    if (!wayPics[name]) wayPics[name] = greys(WAYS_URL + name + ".png").then(function (at) { return function (i, j) { return window.ESREALTY_LR_WAY.shade(at(i, j)); }; }, function (e) { delete wayPics[name]; throw e; });
    return wayPics[name];
  }
  function checkWay() {
    var W = window.ESREALTY_LR_WAY, lat = form.lat, lon = form.lon, seq = ++waySeq;
    clearTimeout(wayTimer); form.way = null;
    if (!W || lat == null || !inPH(lat, lon)) { paintWay(); return; }
    // The answer for the last pin goes at once when this one needs a picture that is still to come.
    if (!wayPics[W.tile(lat, lon).name]) paintWay();
    wayTimer = setTimeout(function () {
      wayPic(W.tile(lat, lon).name).then(function (at) { return W.check(at, lat, lon); }, function () { return null; }).then(function (k) { if (seq !== waySeq) return; form.way = k; saveForm(); paintWay(); });
    }, 250);
  }
  function wayLine() {
    var k = form.way; if (!k || !form.pinOk) return "";
    if (k.level === "ok") return "";
    return '<div class="lr-waybad" id="lr-waybox">' + ico("road") + '<div><p><b>' + (k.level === "path" ? E("Only a path or a dirt track is near this pin. Cars cannot reach it.") : k.level === "far" ? E("No road is near this pin. The nearest is about {m} m away.", { m: num(Math.round(k.road.m / 10) * 10) }) : E("No road is within 1 km of this pin. Check that it sits on your lot.")) + '</b></p>' +
      '<p>' + E("If the lot really has no road, keep the pin. The report will show how to get a way in.") + '</p>' + (k.road ? '<button type="button" class="lr-btn lr-btn-quiet" data-lr-toroad>' + E("Move the pin to the road") + '</button>' : "") + '</div></div>';
  }
  /* The same answer in a few words, for the bar at the bottom. */
  function wayShort() {
    var k = form.way; if (!k || !form.pinOk) return "";
    return k.level === "ok" ? '<span class="lr-wayok">' + ico("check") + E("A road is near the pin.") + '</span>' : '<button type="button" class="lr-link lr-wayno" data-lr-jump="lr-waybox">' + E("No road at this pin. See what to do.") + '</button>';
  }
  function paintWay() {
    var el = root && root.querySelector("[data-lr-way]"), short = root && root.querySelector("[data-lr-wayshort]"), note = root && root.querySelector("[data-lr-waynote]");
    if (el) el.innerHTML = wayLine();
    if (short) short.innerHTML = wayShort();
    if (note) note.innerHTML = wayNote();
  }
  function wayNote() {
    return form.way && form.way.level !== "ok" ? '<p class="lr-note lr-note-way">' + ico("road") + '<span>' + E("No road reaches this pin, so customers cannot get there yet. The report will say so and show how to get a way in.") + '</span></p>' : "";
  }
  function listLede() { return lighterOn() ? "Every barangay where people live is on the list. Where our map knows the shops well you get the full report, elsewhere the lighter one." : "Only areas our map knows well enough are on the list. It is renewed every month."; }
  /* The lists of areas we cover, or why they are not there. On the first step they stand under a box that finds a
   * barangay by its name, and fold to the chosen one like every other answered question. */
  function areaPart(first) {
    if (!SURE || areasState === "error") return '<p class="lr-note">' + E("The list of areas did not load. Check your signal.") + '</p>' + retryButton();
    var lists = '<div class="lr-area" data-lr-area>' + areaLists() + '</div><span class="lr-err" data-lr-err="place" role="alert"></span>';
    return !first ? lists : '<div class="lr-where1" data-lr-where1><div class="lr-chosen" data-lr-chosen></div><div class="lr-pickarea">' + (FIND ? findBox() + '<p class="lr-or">' + E("Or pick from the lists") + '</p>' : "") + lists +
      twoPrices() + '<details class="lr-which"><summary>' + E(lighterOn() ? "Which report will I get?" : "Which areas are on the list?") + '</summary><p>' + E(listLede()) + '</p></details></div></div>';
  }
  function findBox() {
    return '<div class="lr-findbox"><label class="lr-field">' + E("Type your barangay or town") + '<span class="lr-findin">' + ico("search") + '<input type="search" data-lr-findin role="combobox" aria-expanded="false" aria-controls="lr-found" aria-autocomplete="list" autocomplete="off" autocapitalize="words" spellcheck="false" maxlength="60" enterkeyhint="search"' + (areas ? "" : " disabled") + '></span></label>' +
      '<ul class="lr-found" id="lr-found" role="listbox" aria-label="' + E("Your barangay") + '" data-lr-found hidden></ul><p class="lr-status" data-lr-foundsays role="status"></p></div>';
  }
  /* The names are read when the box is first used: a small file for the whole country, or the areas already here. */
  var names = { rows: null, wide: null, state: "idle" }, found = [], foundAt = -1;
  function loadNames() {
    if (!FIND || !areas || names.state === "loading" || (names.rows && names.wide === wideOn())) return;
    var w = wideOn(), done = function (list) { names = { rows: FIND.open(list), wide: w, state: "ready" }; paintFound(); };
    if (w) { names.state = "loading"; json(NAMES_URL).then(function (d) { done(d.provinces); }, function () { names = { rows: null, wide: null, state: "error" }; paintFound(); }); return; }
    var by = {}, out = []; areas.d.towns.forEach(function (t) { if (!by[t[0]]) out.push([t[0], by[t[0]] = []]); by[t[0]].push([t[1], t[2].map(function (b) { return b[0]; }).join("|")]); }); done(out);
  }
  function paintFound() {
    var box = root && root.querySelector("[data-lr-findin]"); if (!box) return;
    var ul = root.querySelector("[data-lr-found]"), says = root.querySelector("[data-lr-foundsays]"), q = box.value.trim();
    found = names.rows && q.length > 1 ? FIND.search(names.rows, q, 7) : []; foundAt = found.length ? 0 : -1;
    ul.innerHTML = found.map(function (x, i) { return '<li id="lr-found-' + i + '" role="option" data-lr-foundat="' + i + '" aria-selected="' + (i === foundAt) + '">' + ico(x.barangay ? "pin" : "building") + '<span><b>' + esc(x.barangay || x.town) + '</b><small>' + (x.barangay ? esc(x.town + ", " + x.province) : esc(x.province) + ". " + E("City or town. Choose the barangay next.")) + '</small></span></li>'; }).join("");
    ul.hidden = !found.length; box.setAttribute("aria-expanded", String(!!found.length));
    if (found.length) box.setAttribute("aria-activedescendant", "lr-found-0"); else box.removeAttribute("aria-activedescendant");
    say(says, q.length < 2 || found.length ? "" : names.rows && !(lighterOn() && wide.state === "loading") ? T("No barangay by that name. Check the spelling, or use the lists.") : names.state === "error" ? T("The list of areas did not load. Check your signal.") : T("Loading\u2026"));
  }
  function moveFound(by) {
    foundAt = (foundAt + by + found.length) % found.length;
    root.querySelectorAll("[data-lr-foundat]").forEach(function (n, i) { n.setAttribute("aria-selected", String(i === foundAt)); if (i === foundAt) n.scrollIntoView({ block: "nearest" }); });
    root.querySelector("[data-lr-findin]").setAttribute("aria-activedescendant", "lr-found-" + foundAt);
  }
  function takeFound(i) {
    var x = found[i]; if (!x) return;
    var box = root.querySelector("[data-lr-findin]"); box.value = ""; paintFound();
    root.querySelector('[data-lr-err="place"]').textContent = "";
    chooseArea({ province: x.province, town: x.town, barangay: x.barangay || undefined });
    if (!x.barangay) { var next = root.querySelector("[data-lr-area-barangay]"); if (next && !next.disabled) aimAt(next); }
  }
  /* The chosen barangay as one card: how many people are around, and the report it gets with its price. */
  function chosenCard() {
    if (form.lat == null) return "";
    var b = home() || [], c = cellAt(form.lat, form.lon), people = b[5] || (c && c.p1) || 0;
    return '<div class="lr-chosen-top">' + ico("pin") + '<span><b>' + esc(form.place.barangay || "") + '</b><small>' + esc([form.place.town, form.place.province].filter(Boolean).join(", ")) + '</small></span><button type="button" class="lr-link" data-lr-rearea aria-label="' + E("Change") + ': ' + E("Your barangay") + '">' + E("Change") + '</button></div>' +
      (people || canOrder() ? '<div class="lr-chosen-facts">' + (people ? '<p>' + ico("people") + '<span><b>' + esc(near(people)) + '</b> ' + E("people within a 15 minute walk") + '</span></p>' : "") + (canOrder() ? '<p>' + ico("doc") + '<span><b>' + esc(priceText()) + '</b> ' + E(lighterOn() && form.light ? "Lighter report" : "Full report") + '</span></p>' : "") + '</div>' : "");
  }
  var areaOpen = false; // "Change" was pressed on the chosen barangay
  function paintChosen() {
    var el = root && root.querySelector("[data-lr-where1]"); if (!el) return;
    var card = el.querySelector("[data-lr-chosen]"), t = chosenCard(), shut = !!t && !areaOpen, had = document.activeElement && el.querySelector(".lr-pickarea").contains(document.activeElement);
    if (card.innerHTML !== t) card.innerHTML = t;
    el.classList.toggle("lr-picked", shut);
    if (shut && had) el.querySelector("[data-lr-rearea]").focus({ preventScroll: true });
  }
  function pinSays() { return '<p class="lr-status lr-err" data-lr-search-status role="status">' + E(flash.pin || "") + '</p>'; }
  /* Two quick ways to the lot: for someone who stands on it, and for someone who has a link. */
  function pinTools() {
    return '<div class="lr-area-or"><button type="button" class="lr-link" data-lr-locate' + (areas ? "" : " disabled") + '>' + ico("target") + E("Use my location") + '</button>' +
      '<details class="lr-maplink"><summary>' + E("I have a link") + '</summary><form data-lr-search novalidate><label class="lr-field">' + E("Paste the Google Maps link") + '<input name="q" maxlength="400" autocomplete="off" inputmode="url"></label><button class="lr-btn lr-btn-quiet" type="submit">' + E("Find it") + '</button></form></details></div>' + pinSays();
  }
  /* The customer moves the map; the pin stays in the middle of it. */
  function pinMap(shut) {
    return '<div data-lr-mapbox' + (shut ? " hidden" : "") + '><div class="lr-map-wrap"><div class="lr-maphint" data-lr-hint role="status">' + pinHint() + '</div><div id="lr-map" class="lr-map"></div><div class="lr-pin" aria-hidden="true"><svg viewBox="0 0 24 34" width="36" height="51"><path d="M12 1C5.900 1 1 5.800 1 11.700 1 19.600 12 33 12 33s11-13.400 11-21.300C23 5.800 18.100 1 12 1z" fill="#B4521F" stroke="#fff" stroke-width="1.500"/><circle cx="12" cy="12" r="4" fill="#fff"/></svg></div></div>' +
      '<div class="lr-legends"><p class="lr-legend' + (lighterOn() ? " lr-legend-light" : "") + '"><i></i>' + E(lighterOn() ? "Grey: lighter report" : "Grey: not covered yet") + '</p>' + (lotSide() ? '<p class="lr-legend lr-legend-lot"><i></i>' + E("Size of your lot") + '</p>' : "") + '</div><div data-lr-way role="status">' + wayLine() + '</div></div>';
  }
  function pinDock(back, action) {
    return dock(back, action, ico("pin") + '<p class="lr-spot" data-lr-place role="status">' + placeLine() + '</p><div data-lr-wayshort>' + wayShort() + '</div>', !!back);
  }
  function pinButton(text, order) { return '<button type="button" class="lr-btn lr-btn-primary" data-lr-confirm="' + esc(order) + '"' + (pinReady() ? "" : " disabled") + '>' + E(text) + '</button>'; }
  /* The form has moved the pin to the chosen barangay. What is left is a small move, to the lot itself. */
  function stepPin() {
    var down = !SURE || areasState === "error";
    return stepPage(4, "lr-pinstep", '<h1>' + E("Pin the exact spot") + '</h1>' + (down ? areaPart() : pinTools() + pinMap()) + pinDock(3, pinButton("Yes, this is the spot", "")));
  }
  /* The pin of a paid order, which can be changed once: the lists and the map on one page. */
  function stepChange(no) {
    var down = !SURE || areasState === "error";
    return '<section class="lr-step lr-pinstep"><h1>' + E("Change the pin") + '</h1><p class="lr-lede">' + E(listLede()) + '</p>' + areaPart() + (down ? "" : pinTools() + pinMap(form.lat == null)) +
      pinDock(0, pinButton("Use this spot for my order", no) + '<p class="lr-status" data-lr-change-status role="status"></p>') + '</section>';
  }
  /* Three lists, each filled by the answer before it. A list with one entry answers itself. */
  function areaLists() {
    var p = form.place, w = wideOn(), provinces = provincesOf(), towns = p.province ? townsOf(p.province) : [], rows = p.town ? barangaysOf(p.province, p.town) : [], all = rows.map(function (b) { return b[0]; });
    var opt = function (o, value) { return '<option value="' + esc(o) + '"' + (o === value ? " selected" : "") + '>' + esc(o) + '</option>'; };
    var list = function (key, label, options, value, wait, body) {
      return '<label class="lr-field">' + E(label) + '<select data-lr-area-' + key + (options.length ? "" : " disabled") + '><option value="">' + E(wait ? "Loading\u2026" : "Choose") + '</option>' + (body || options.map(function (o) { return opt(o, value); }).join("")) + '</select></label>';
    };
    // With the lighter report on sale, the barangays stand under the report they get.
    var group = function (label, full) { var g = all.filter(function (x, i) { return (rows[i][8] > 0) === full; }); return g.length ? '<optgroup label="' + E(label) + '">' + g.map(function (o) { return opt(o, p.barangay); }).join("") + '</optgroup>' : ""; };
    return list("province", "Province", provinces, p.province, !areas) + list("town", "City or town", towns, p.town, w && !!p.province && listState(p.province) === "loading") +
      list("barangay", "Barangay", all, p.barangay, false, w ? group("Full report", true) + group("Lighter report", false) : "") + (w && p.province && listState(p.province) === "error" ? '<p class="lr-note">' + E("The list of areas did not load. Check your signal.") + '</p>' : "");
  }
  /* The list in use stays the same element: an iPhone opens a list that a script puts the focus on. */
  function paintArea() {
    var el = root && root.querySelector("[data-lr-area]"), was = listInUse(); if (!el) return;
    if (!was) { el.innerHTML = areaLists(); return; }
    var fresh = document.createElement("div"), keep = el.querySelector(was), all = function (s) { return Array.prototype.map.call(s.options, function (o) { return o.value; }).join("|"); }; fresh.innerHTML = areaLists();
    var twin = fresh.querySelector(was), mine = keep.closest("label"), at = twin.closest("label");
    if (all(keep) !== all(twin)) keep.innerHTML = twin.innerHTML;
    keep.disabled = twin.disabled; keep.value = twin.value;
    while (mine.previousSibling) mine.previousSibling.remove(); while (mine.nextSibling) mine.nextSibling.remove();
    while (at.previousSibling) el.insertBefore(at.previousSibling, el.firstChild);
    while (at.nextSibling) el.appendChild(at.nextSibling);
  }
  /* To a list or a text box: the focus with a keyboard, only into view on a touch screen, where the focus would open it. */
  function aimAt(el) {
    if (!el) return;
    if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) el.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" }); else el.focus();
  }
  /* The list the cursor is on, so that a redraw can put it back. */
  function listInUse() { var f = document.activeElement, n = f && f.closest("[data-lr-area]") && f.getAttributeNames().filter(function (x) { return x.indexOf("data-lr-area-") === 0; })[0]; return n ? "[" + n + "]" : ""; }
  function pickArea(t) {
    var p = form.place, of = { province: t.hasAttribute("data-lr-area-province") ? t.value : p.province };
    if (!t.hasAttribute("data-lr-area-province")) of.town = t.hasAttribute("data-lr-area-town") ? t.value : p.town;
    if (t.hasAttribute("data-lr-area-barangay")) of.barangay = t.value;
    say(root.querySelector("[data-lr-search-status]"), ""); flash.pin = ""; root.querySelector('[data-lr-err="place"]').textContent = "";
    chooseArea(of);
  }
  function chooseArea(of) {
    var towns = of.province ? townsOf(of.province) : []; if (!of.town && towns.length === 1) of.town = towns[0];
    var all = of.town ? barangaysOf(of.province, of.town) : []; if (!of.barangay && all.length === 1) of.barangay = all[0][0];
    var b = all.filter(function (x) { return x[0] === of.barangay; })[0];
    form.place = of;
    areaOpen = false;
    if (b) { setPin(b[1], b[2], false, "list"); return; }
    var box = root.querySelector("[data-lr-mapbox]"); if (box) box.hidden = true;
    form.lat = form.lon = null; form.pinOk = form.pinSaid = form.light = false; form.way = null; saveForm(); paintArea(); paintPlace(); paintWay();
  }
  function pinHint() { return form.pinOk && form.pinBy === "list" ? '<p class="lr-pinhint">' + ico("target") + '<span>' + E(pinStarts(), { place: form.place.barangay }) + '</span></p>' : ""; }
  function pinStarts() {
    var b = home() || [], w = lighterOn();
    return b[4] ? (w ? "The full report covers only part of {place}, and the pin starts there. Move the map a little until it sits on the exact spot. In the grey you get the lighter report." : "We cover only part of {place}, and the pin starts there. Move the map a little until it sits on the exact spot. Grey is not covered yet.") :
      w && form.light ? "We put the pin where most people of {place} live. Move the map until it sits on the exact spot." : "We put the pin in the middle of {place}. Move the map a little until it sits on the exact spot.";
  }
  /* The pin of a paid order can be changed once, so the same spot is not a change. */
  function sameSpot() { return !!swap && !!order && form.lat != null && Math.hypot(form.lat - order.lat, form.lon - order.lon) < 1e-5; }
  function pinReady() { return !!areas && form.pinOk && !sameSpot() && !otherReport() && !otherPrice(); }
  function areaNext() { return form.place.town ? "Now choose the barangay." : form.place.province ? "Now choose the city or town." : "Choose the province first."; }
  function placeLine() {
    if (form.lat == null) return E(areaNext());
    if (!form.pinOk) return '<span class="lr-err">' + E(lighterOn() ? "This spot is too far from the barangay you chose. Choose its own barangay from the list." : "We do not cover this spot yet. Move the pin out of the grey.") + '</span> <button type="button" class="lr-link" data-lr-pinhome>' + E("Put the pin back") + '</button>';
    if (otherReport()) return '<span class="lr-err">' + E(form.light ? "This spot gets the lighter report, and your order is for the full one. Move the pin out of the grey." : "This spot gets the full report, and your order is for the lighter one. Move the pin into the grey, nearer the first spot.") + '</span>';
    if (otherPrice()) return '<span class="lr-err">' + E("The new spot has another price. Choose a spot in the same province as the first one.") + '</span>';
    return sameSpot() ? E("Move the map until the pin sits on your lot.") : E("Near {place}", { place: placeLabel(form.place) }) + reportHere();
  }
  /* Which report the pin gets and its price, said while the pin moves. Only while both reports are on sale. */
  function reportHere() { return !lighterOn() || swap || !config ? "" : ' <span class="lr-tier' + (form.light ? " lr-tier-light" : "") + '">' + E(form.light ? "Lighter report, {price}" : "Full report, {price}", { price: priceText() }) + '</span>'; }
  /* `by` is how the pin got there: "map", "gps" and "link" mark a spot, "list" only the middle of a barangay, so that
   * one is asked about again (the pin step and the check before payment). Only the map itself can be moved to a spot we
   * do not cover, and it says so there; from anywhere else such a spot is not taken, and the answer is false. However
   * the pin moves, the customer says again that it stands on the lot (`pinSaid`). */
  var moving = false; // the page itself moves the map
  var NOT_HERE = "We do not cover that spot yet. Choose an area from the list.";
  function setPin(lat, lon, fromMap, by) {
    if (!areas) { waiting = [lat, lon]; return true; }
    var place = placeAt(lat, lon);
    if (!place && !fromMap) return false;
    // What was said of the shops belongs to the old spot once the pin is more than a short walk away.
    if ((form.shops || []).length && form.lat != null && Math.hypot((lat - form.lat) * 111000, (lon - form.lon) * 108000) > 300) form.shops = [];
    form.lat = Math.round(lat * 1e6) / 1e6; form.lon = Math.round(lon * 1e6) / 1e6;
    if (place) form.place = place;
    form.pinOk = !!place; form.light = !!place && lightAt(lat, lon); form.pinBy = fromMap ? "map" : by || "link"; form.pinSaid = false;
    saveForm(); paintArea(); paintPlace(); checkWay();
    var box = root && root.querySelector("[data-lr-mapbox]"), shut = box && box.hidden; if (!box) return true; // the lists alone: the map comes later
    box.hidden = false;
    if (map && !fromMap) { moving = true; if (shut) map.invalidateSize({ pan: false }); map.setView([form.lat, form.lon], Math.max(map.getZoom(), 17), { animate: false }); moving = false; }
    else if (!map) mountMap();
    if (shut) box.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    return true;
  }
  function goTo(lat, lon, by) { flash.pin = setPin(lat, lon, false, by) ? "" : !lighterOn() ? (form.lat == null ? NOT_HERE : "We do not cover that spot yet. The pin stays where it was.") : form.place.barangay ? "That spot is far from the barangay you chose. Choose its own barangay from the list first." : "Choose the barangay from the list first."; say(root && root.querySelector("[data-lr-search-status]"), T(flash.pin), true); }
  function paintPlace() {
    if (!root) return;
    paintChosen();
    var line = root.querySelector("[data-lr-place]"), btn = root.querySelector("[data-lr-confirm]"), hint = root.querySelector("[data-lr-hint]");
    if (line) line.innerHTML = placeLine();
    if (btn) btn.disabled = !pinReady();
    if (hint) hint.innerHTML = pinHint();
    var your = root.querySelector("[data-lr-your]"); if (your) paintAsks(your);
    paintSide(stepNow());
  }
  function stepNow() { return Number(routeNow.params.get("step") || 1); }
  function coordsIn(text) {
    var m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(text) || /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(text) || /[?&](?:q|ll|query|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i.exec(text) || /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
    return m ? { lat: Number(m[1]), lon: Number(m[2]) } : null;
  }
  function search(q, status) {
    var c = coordsIn(String(q || "").trim());
    if (c) goTo(c.lat, c.lon, "link");
    else say(status, T("No spot can be read from that link. Open it, then copy the address from the top of the browser."), true);
  }
  /* Grey over the spots that cannot be chosen, drawn square by square with the map. */
  function greyLayer() {
    var G = window.L.GridLayer.extend({ createTile: function (c) {
      var cv = document.createElement("canvas"), x; cv.width = cv.height = 256; x = cv.getContext("2d"); x.fillStyle = lighterOn() ? "rgba(68, 60, 54, .2)" : "rgba(68, 60, 54, .42)"; // lighter where the grey can be chosen
      SURE.grey(areas, c.z, c.x, c.y).forEach(function (r) { x.fillRect(r[0], r[1], r[2], r[3]); }); return cv;
    } });
    return new G({ zIndex: 2 });
  }
  /* One side of the lot in metres, if it were a square; nothing while its size is not known. */
  function lotSide() { var z = !swap && LAND && !PLACE.of(form.lot).inside && LAND.sizeOf(form.lot); return z ? Math.sqrt(z.sqm) : 0; }
  function lotBox(c, side) { var a = side / 2 / 111320, b = a / Math.cos(c.lat * Math.PI / 180); return [[c.lat - a, c.lng - b], [c.lat + a, c.lng + b]]; }
  function mountMap() {
    var el = root && root.querySelector("#lr-map");
    if (!el || !window.ESREALTY_LEAFLET || !areas || form.lat == null) return;
    window.ESREALTY_LEAFLET.ensure().then(function () {
      if (!window.L || !el.isConnected || el._lr || form.lat == null) return;
      el._lr = true;
      var start = [form.lat, form.lon];
      var m = map = window.L.map(el, { zoomControl: false, attributionControl: true, minZoom: 12 }).setView(start, 17);
      m.attributionControl.setPrefix(false); window.L.control.zoom({ position: "bottomleft" }).addTo(m); // the hint stands at the top
      window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap" }).addTo(m);
      greyLayer().addTo(m);
      // The ring shows what "within 1 km" means on the ground; the pin lifts while the map moves.
      var reach = window.L.circle(start, { radius: 1000, color: "#B4521F", weight: 2, opacity: 0.7, dashArray: "6 6", fillColor: "#B4521F", fillOpacity: 0.05, interactive: false }).addTo(m);
      var side = lotSide(), lot = side && window.L.rectangle(lotBox(m.getCenter(), side), { className: "lr-lotarea", color: "#14110F", weight: 2, fillColor: "#B4521F", fillOpacity: 0.3, interactive: false }).addTo(m);
      var pinEl = root.querySelector(".lr-pin");
      m.on("move", function () { reach.setLatLng(m.getCenter()); if (lot) lot.setBounds(lotBox(m.getCenter(), side)); });
      m.on("movestart", function () { if (pinEl) pinEl.classList.add("lr-pin-up"); });
      m.on("moveend", function () { if (pinEl) pinEl.classList.remove("lr-pin-up"); });
      m.on("moveend", function () { var c = m.getCenter(); if (!moving && el.isConnected && form.lat != null && (Math.abs(c.lat - form.lat) > 1e-6 || Math.abs(c.lng - form.lon) > 1e-6)) setPin(c.lat, c.lng, true); });
    });
  }

  /* ---------------- step 5: the free snapshot ---------------- */
  function snapshotBody() {
    if (snapState !== "ready" && snapState !== "error") return '<p class="lr-wait">' + E("Loading…") + '</p>';
    var c = cellAt(form.lat, form.lon);
    if (snapState === "error") return '<p class="lr-note">' + E("The area numbers did not load. Check your signal.") + '</p>';
    var strength = ico("signal") + '<h3>' + E("We know this area fairly well") + ' ' + dots(2) + '</h3><small>' + E("Some shops may be missing. A person checks the report.") + '</small>';
    if (!c) return '<div class="lr-snap"><ul class="lr-tiles"><li class="lr-tile lr-tile-wide lr-strength">' + strength + '</li></ul><p class="lr-note">' + E("The free preview covers Batangas for now. The full report covers this spot.") + '</p></div>';
    var covers = [["Trees", c.trees], ["Crops", c.crops], ["Buildings", c.built], ["Grass", c.grass]].sort(function (a, b) { return b[1] - a[1]; });
    var busy = c.u1 >= 5 || c.b1 >= 5 ? c.b1 / Math.max(1, c.u1) : 1, busyText = busy < 0.8 ? "Fewer than usual for this many people." : busy > 1.2 ? "More than usual for this many people." : "About usual for this many people.";
    return '<div class="lr-snap"><figure class="lr-hero">' + rings(c.p05, c.p1, form.lat, form.lon) +
      '<figcaption class="lr-snap-text">' + E("About {p1} people live within 1 km, a walk of about 15 minutes.", { p1: near(c.p1) }) + '<a class="lr-osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">\u00a9 OpenStreetMap</a></figcaption></figure>' +
      '<ul class="lr-tiles">' +
      '<li class="lr-tile" data-lr-in>' + ico("shop") + '<b data-lr-count="' + Math.round(c.b1) + '">' + esc(num(c.b1)) + '</b><span>' + E("shops and places within 1 km") + '</span><small>' + E(busyText) + '</small></li>' +
      '<li class="lr-tile" data-lr-in>' + ico("home") + '<b data-lr-count="' + Math.round(c.roofs) + '">' + esc(num(c.roofs)) + '</b><span>' + E("houses within 1 km") + '</span></li>' +
      '<li class="lr-tile lr-tile-wide" data-lr-in>' + ico("leaf") + '<h3>' + E("What covers the land nearby") + '</h3><div class="lr-rows">' +
      covers.map(function (x) { return '<span>' + E(x[0]) + '</span>' + bar(x[1]) + '<b>' + esc(x[1]) + '%</b>'; }).join("") + '</div></li>' +
      '<li class="lr-tile lr-tile-wide lr-strength">' + strength + '</li></ul>' +
      '<p class="lr-fine">' + E("Open map data, {release}. Population from about 2020.", { release: String(snap.release).slice(0, 10) }) + '</p></div>';
  }
  /* The free look at a spot of the lighter report: what the lists know of its barangay, and why the report is lighter. */
  function lightBody() {
    var b = home() || [];
    var facts = !b[5] ? "" : '<li class="lr-tile" data-lr-in>' + ico("people") + '<b data-lr-count="' + b[5] + '">' + esc(num(b[5])) + '</b><span>' + E("people within 1 km of where most of {place} lives", { place: b[0] }) + '</span></li>' +
      '<li class="lr-tile" data-lr-in>' + ico("shop") + '<b data-lr-count="' + b[6] + '">' + esc(num(b[6])) + '</b><span>' + E(b[6] === 1 ? "kind of small business with enough people there" : "kinds of small business with enough people there") + '</span>' +
      (b[7] ? '<small>' + E(b[7] === 1 ? "One more is on the low side." : "{n} more are on the low side.", { n: b[7] }) + '</small>' : "") + '</li>';
    return '<div class="lr-snap lr-snap-light"><ul class="lr-tiles">' + facts + '<li class="lr-tile lr-tile-wide lr-strength">' + ico("signal") + '<h3>' + E("Our map of shops is thin here") + ' ' + dots(1) + '</h3><small>' +
      E("So this spot gets the lighter report. It sorts businesses by the people who live within a walk, and it does not compare the shops nearby.") + '</small></li></ul>' +
      (facts ? '<p class="lr-fine">' + E("Counted where most of the barangay lives. Your report counts from your pin.") + '</p>' : "") + '</div>';
  }
  function stepArea() {
    var cta = "", say = "", lite = lightNow();
    if (configState === "idle" || configState === "loading") say = '<p class="lr-wait">' + E("Loading\u2026") + '</p>';
    else if (canOrder()) { cta = '<a class="lr-btn lr-btn-primary" href="#/location-report?step=6">' + E("Get the report, {price}", { price: priceText() }) + '</a>'; say = config.ready_by ? ico("clock") + '<p class="lr-ready">' + E("Ready by {time}", { time: manilaTime(config.ready_by) }) + '</p>' : ""; }
    else if (configState === "error") { say = '<p>' + E(deskSays()) + '</p>'; cta = retryButton(); }
    else if (config && config.paused) say = '<p>' + E(deskSays()) + '</p>';
    else { say = '<p>' + E(deskSays()) + '</p>'; cta = '<a class="lr-btn lr-btn-primary" href="#/property-value?service=broker">' + E("Talk to a broker") + '</a>'; }
    return stepPage(5, "lr-snapshot", '<h1>' + E("The area around this spot") + '</h1>' +
      '<p class="lr-where">' + ico("pin") + '<span>' + esc(placeLabel(form.place) || form.place.label || "") + '</span> <a href="#/location-report?step=4">' + E("Change the pin") + '</a></p>' +
      '<div data-lr-waynote>' + wayNote() + '</div>' + (lite ? lightBody() : snapshotBody()) + '<div data-lr-shopbox>' + shopsAsk() + '</div>' + previewNote() +
      '<div class="lr-adds"><h2>' + E(lite ? "In the lighter report" : "In the full report") + '</h2>' + (lite ? lightAdds() : addsList() + lookInside()) + '</div>' +
      '<p class="lr-fine"><a href="#/location-report?step=quote">' + E("Need advice on the land itself? Ask for a Reviewed Land Use Study quote.") + '</a></p>' +
      dock(4, cta, say, true));
  }
  /* The lot and business questions. Each is a row of chips, and "I don't know" is always an answer. */
  var DRAW = window.ESREALTY_LR_DRAW || null;   // the paper model of the place
  var LAND = window.ESREALTY_LR_LAND || null;   // sizes and the space each business needs
  var PLACE = window.ESREALTY_LR_PLACE || null; // whose it is, what stands there, and whether to build
  var LOT_SIZE = (LAND ? LAND.SIZES.map(function (x) { return x.label; }) : ["Under 200 sqm", "200 to 500 sqm", "500 to 1,000 sqm", "1,000 to 5,000 sqm", "Over 5,000 sqm"]).concat(["I don't know"]);
  var LOT_ROAD = ["Main road", "Barangay road", "Narrow street or alley", "No road yet", "I don't know"];
  var ROAD_ICON = { "Main road": "road", "Barangay road": "car", "Narrow street or alley": "walk", "No road yet": "cross", "I don't know": "search" };
  var MORE_ICON = { "Corner lot": "flag", "Middle of the block": "home", "Behind other lots": "building", "Flat": "land", "Sloping": "slope", "Low, floods at times": "drop", "Electricity": "bolt", "Water line": "drop", "Internet": "signal", "I don't know": "search" };
  var LOT_POSITION = ["Corner lot", "Middle of the block", "Behind other lots", "I don't know"];
  var LOT_FLOOR = (LAND ? LAND.FLOORS.map(function (x) { return x.label; }) : []).concat(["I don't know"]);
  var LOT_LEVEL = ["Ground floor, facing the street", "Ground floor, inside", "Upper floor", "I don't know"];
  var LOT_GROUND = ["Flat", "Sloping", "Low, floods at times", "I don't know"];
  var LOT_UTIL = ["Electricity", "Water line", "Internet"];
  var LOT_CLASS = ["Residential", "Commercial", "Farm land", "I don't know"];
  var BUDGETS = ["Under \u20b1100,000", "\u20b1100,000 to \u20b1300,000", "\u20b1300,000 to \u20b11 million", "Over \u20b11 million", "Not sure yet"];
  /* Ideas to tap, with their name in the calculator. Only those that fit the lot are shown, and a big lot
   * starts with the ones that use the land. */
  var IDEA_PICKS = [["Sari-sari store or mini grocery", "sari-sari store"], ["Water refilling station", "water refilling"], ["Food stall or food cart", "food stall/street food"], ["Eatery or carinderia", "eatery/restaurant"], ["Pharmacy", "pharmacy"], ["Laundry shop", "laundry"], ["Milk tea or coffee shop", "coffee shop"], ["Hardware", "hardware"], ["Apartment or boarding house", "dorm/apartment"], ["Car wash", "car wash"], ["Sports court", "sports court/field"],
    ["Private pool or resort", "private pool/resort"], ["Events place", "events place"], ["Farm that takes visitors", "farm/agri-tourism"], ["Plant nursery", "plant nursery/garden"], ["Storage or warehouse", "storage/warehouse"], ["Gas station", "gas station"]];
  function picksFor(lot) {
    var size = LAND && LAND.roomOf(lot), list = IDEA_PICKS.filter(function (p) { return !LAND || LAND.fits(p[1], lot).level !== 0; });
    if (size && size.sqm >= 1000) list = list.filter(function (p) { return LAND.fits(p[1], lot).usual >= 250; }).concat(list.filter(function (p) { return LAND.fits(p[1], lot).usual < 250; }));
    return list.slice(0, 8);
  }
  /* Each size beside something everyone has stood on. */
  var SIZE_LIKE = { "Under 50 sqm": "a few parked cars", "50 to 200 sqm": "a small house lot", "200 to 500 sqm": "a basketball court", "500 to 1,000 sqm": "two basketball courts", "1,000 to 5,000 sqm": "part of a football field", "5,000 sqm to 1 hectare": "a football field", "1 to 5 hectares": "up to seven football fields", "Over 5 hectares": "a big farm", "I don't know": "that is fine too" };
  var FLOOR_LIKE = { "Under 15 sqm": "one parked car", "15 to 30 sqm": "two parked cars", "30 to 60 sqm": "four parked cars", "60 to 120 sqm": "one or two classrooms", "120 to 300 sqm": "half a basketball court", "Over 300 sqm": "a basketball court or more", "I don't know": "that is fine too" };
  /* "200 to 500 sqm" with a picture of the lot beside something everyone knows, both to the same scale. */
  function sizePic(sqm) {
    var W = 132, H = 88, court = sqm >= 420, k = Math.sqrt(W * H / sqm), a = court ? [28, 15] : [5, 2.5], w = Math.max(3, a[0] * k), h = Math.max(2, a[1] * k);
    if (w > W - 6) { h *= (W - 6) / w; w = W - 6; }
    return '<svg class="lr-size-pic" viewBox="0 0 ' + (W + 4) + ' ' + (H + 4) + '" aria-hidden="true"><rect class="lr-size-lot" x="2" y="2" width="' + W + '" height="' + H + '" rx="3"/><rect class="lr-size-ref" x="' + (8).toFixed(1) + '" y="' + Math.max(6, H - h - 4).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="1"/></svg>';
  }
  function sizeSays(lot) {
    var z = LAND && LAND.roomOf(lot); if (!z) return "";
    var k = LAND.kinds(lot), n = k.fit.length + k.tight.length;
    var here = form.pinSaid ? spotMap(form.lat, form.lon, { w: 512, h: 210, sqm: z.sqm }) : ""; // before the pin step the lot has no spot yet
    return (here ? '<div class="lr-size-map">' + here + '</div>' : "") + sizePic(z.sqm) + '<span><b>' + esc(T(LAND.roomText(lot))) + '</b><small>' + E(z.sqm >= 420 ? "The dark box is a basketball court." : "The dark box is a parked car.") + '</small></span>' +
      '<span><b>' + E("{n} of {all}", { n: n, all: k.all }) + '</b><small>' + E("kinds of business fit this size") + '</small></span>' + (here ? '<p class="lr-fine">' + E("{size} at your pin, drawn to scale. The shape is a guess.", { size: T(LAND.roomText(lot)) }) + '</p>' : "");
  }
  /* `icons`: a picture for each answer. `fold`: once answered, only the chosen card shows, with Change beside it. */
  function chips(name, legend, options, value, multi, like, icons, fold) {
    var on = multi ? String(value || "").split(", ") : [value];
    return '<fieldset class="lr-chips' + (like ? " lr-cards" : "") + (icons ? " lr-icons" : "") + '"' + (fold ? ' data-lr-tiles="' + name + '"' : "") + '><legend>' + E(legend) + '</legend>' + (fold ? reask(name, legend) : "") + options.map(function (o) {
      return '<label><input type="' + (multi ? "checkbox" : "radio") + '" name="' + name + '" value="' + esc(o) + '"' + (on.indexOf(o) >= 0 ? " checked" : "") + '><span>' + (like ? '<b>' + E(o) + '</b><small>' + E(like[o] || "") + '</small>' : (icons && icons[o] ? ico(icons[o]) : "") + '<b>' + E(o) + '</b>') + '</span></label>';
    }).join("") + '<span class="lr-err" data-lr-err="' + name + '" role="alert"></span></fieldset>';
  }
  function reask(name, legend) { return '<button type="button" class="lr-link lr-again" data-lr-reask="' + name + '" aria-label="' + E("Change") + ': ' + E(legend) + '">' + E("Change") + '</button>'; }
  /* A question as cards with a picture; `list` comes from js/location_place.js. */
  function tiles(name, legend, list, value) {
    return '<fieldset class="lr-chips lr-cards lr-pics" data-lr-tiles="' + name + '"><legend>' + E(legend) + '</legend>' + reask(name, legend) + list.map(function (o) {
      return '<label><input type="radio" name="' + name + '" value="' + esc(o.v) + '"' + (o.v === value ? " checked" : "") + '><span>' + ico(o.i) + '<b>' + E(o.t) + '</b><small>' + E(o.s) + '</small></span></label>';
    }).join("") + '<span class="lr-err" data-lr-err="' + name + '" role="alert"></span></fieldset>';
  }
  function area(name, label, value) { return '<label class="lr-field lr-field-wide">' + E(label) + '<textarea name="' + name + '" maxlength="200" rows="2">' + esc(value || "") + '</textarea></label>'; }
  /* An amount in pesos, with the sign in the box. */
  function money(name, label, hint, value) {
    return '<label class="lr-field">' + E(label) + '<span class="lr-peso"><i aria-hidden="true">\u20b1</i><input name="' + name + '" value="' + esc(value || "") + '" maxlength="80" autocomplete="off" inputmode="' + (name === "rent" ? "decimal" : "text") + '"></span><small>' + E(hint) + '</small></label>';
  }
  function sec(icon, title) { return '<h2 class="lr-sec">' + ico(icon) + '<span>' + E(title) + '</span></h2>'; }
  function field(name, label, hint, value, attrs) {
    return '<label class="lr-field">' + E(label) + '<input name="' + name + '" value="' + esc(value || "") + '" maxlength="80" ' + (attrs || "") + '><small>' + E(hint) + '</small></label>';
  }
  function stepGoal() {
    var idea = form.mode === "idea", size = LAND && LAND.roomText(form.lot), pl = PLACE ? PLACE.of(form.lot) : {}, k = size && LAND.kinds(form.lot);
    var more = form.about || form.experience || form.ideas[1];
    return stepPage(3, "lr-goal", '<h1>' + E("What do you want to know?") + '</h1>' +
      (size ? '<p class="lr-where lr-fits">' + ico("home") + '<span>' + E(pl.inside ? "Your space:" : "Your lot:") + ' <b>' + esc(T(size)) + '</b>. ' + E("{n} of {all} kinds of business fit it.", { n: k.fit.length + k.tight.length, all: k.all }) + '</span> <a href="#/location-report?step=2">' + E("Edit") + '</a></p>' : "") +
      '<form data-lr-goal novalidate><div class="lr-choices">' +
      '<label class="lr-choice"><input type="radio" name="mode" value="best"' + (idea ? "" : " checked") + '><span>' + ico("shop") + '<b>' + E("What business fits here?") + '</b><small>' + E(size ? "We rank the ones that fit your place and this spot." : "We rank the best ones for this spot.") + '</small></span></label>' +
      '<label class="lr-choice"><input type="radio" name="mode" value="idea"' + (idea ? " checked" : "") + '><span>' + ico("bulb") + '<b>' + E("Is my business idea good here?") + '</b><small>' + E("We test up to two ideas.") + '</small></span></label></div>' +
      // The business the customer has in mind: asked only when they picked their own idea.
      '<div class="lr-ideas" data-lr-ideas' + (idea ? "" : " hidden") + '>' + sec("bulb", "Your business idea") +
      '<div class="lr-picks" role="group" aria-label="' + E("Common ideas") + '">' + picksFor(form.lot).map(function (p) { return '<button type="button" data-lr-pick="' + esc(ideaName(p[1])) + '" aria-pressed="' + (form.ideas[0] === ideaName(p[1]) ? "true" : "false") + '">' + ico(bizIcon(p[1])) + '<span>' + E(p[0]) + '</span></button>'; }).join("") + '</div>' +
      bizList("idea1", "Choose the business", form.ideas[0]) +
      '<details class="lr-group"' + (more ? " open" : "") + '><summary>' + ico("plus") + '<span><b>' + E("Tell us more about it") + '</b><small>' + E("What you will sell, your experience, a second idea") + '</small></span></summary>' +
      area("about", "What will you sell or offer? (optional)", form.about) +
      chips("experience", "Have you run this kind of business before?", ["Yes", "No, this is my first"], form.experience) +
      bizList("idea2", "A second idea (optional)", form.ideas[1]) + '</details></div>' +
      sec("wallet", "How much can you put in?") + chips("budget", "How much can you put in?", BUDGETS, form.lot.budget) +
      (pl.changes || pl.tenure === "buy" ? '<p class="lr-fine">' + (pl.changes ? E("Count the building work in it.") + " " : "") + (pl.tenure === "buy" ? E("Leave out the price of the property.") : "") + '</p>' : "") +
      dock(2, '<button type="submit" class="lr-btn lr-btn-primary">' + E("Continue") + '</button>', '<p data-lr-sum role="status">' + goalSum() + '</p>', true) + '</form>');
  }
  function goalSum() { var idea = form.mode === "idea"; return idea && !form.ideas[0] ? E("Choose the business.") : '<b>' + E(idea ? "Is my business idea good here?" : "What business fits here?") + '</b>' + (idea ? " " + esc(form.ideas[0]) : ""); }
  /* The list of businesses we have figures for (js/location_idea.js; the quick report reads the same file). An order
     keeps the English name, whatever the language of the page. */
  var IDEA = window.ESREALTY_LR_IDEA || null;
  var ideaAsked = false;
  function loadIdea() {
    if (IDEA || ideaAsked || !U.loadScriptOnce) return;
    ideaAsked = true;
    U.loadScriptOnce("js/location_idea.js?v=5", "ESREALTY_LR_IDEA").then(function (m) { IDEA = m; redraw(); }, function () { ideaAsked = false; });
  }
  /* The pictures, the maps and the calculator of the report (js/location_scene.js, with the sums of
   * js/location_money.js). The site loads both before this file; without them the page still draws,
   * only without those sections. */
  var scenePage = null;
  function scenes() {
    var S = window.ESREALTY_LR_SCENE;
    if (!scenePage && S) scenePage = S.page({ esc: esc, ico: ico, bar: bar, nice: nice, E: E, T: T, mark: function (key, name) { return ICONS[name || bizIcon(key)] || ""; }, kind: function (key) { return key === "other" ? T("Something else") : kindName(key); } });
    return scenePage;
  }
  /* The live Google Maps list of a paid report (js/location_google.js). The sample and the staff preview have none. */
  var googlePage = null;
  function googleList() {
    var G = window.ESREALTY_LR_GOOGLE;
    if (!googlePage && G) googlePage = G.page({ E: E, T: T, nice: nice, lang: lang, reach: function (km) { var W = window.ESREALTY_LR_WAY; return W ? W.reach(km) : km + " km"; } });
    return googlePage;
  }
  /* The report on the screen, for the parts that answer to taps and typing. */
  function openReport() {
    if (soloNow()) return scenes() && root ? { r: soloReport(), no: "plan", lot: {}, goal: {}, root: root, solo: true } : null;
    var r = routeNow && routeNow.path === "report/sample" ? sample : order && (order.report || order.quick);
    return r && root ? { r: r, no: (r.about || {}).order_no || "", lot: lotOf(routeNow.path === "report/sample" ? example(r) : order), goal: ((routeNow.path === "report/sample" ? example(r) : order) || {}).goal || {}, root: root } : null;
  }
  /* The calculator on a page of its own: every business we have figures for, and no place. */
  var soloWas = null;
  /* The shop of the calculator lights up what the box being typed in pays for. */
  function onBox(ev) { if (!ev.target.closest || !ev.target.closest(".lr-cin")) return; var sc = scenes(), o = sc && openReport(); if (o) sc.focus(ev.type === "focusin" ? ev.target : null, o); }
  function soloNow() { return !!routeNow && routeNow.path === "location-report" && routeNow.params.get("step") === "calculator"; }
  function soloReport() {
    var M = window.ESREALTY_LR_MONEY, area = (form.place || {}).region || "Calabarzon";
    if (!soloWas || soloWas.place.region !== area) soloWas = { about: {}, place: { region: area }, businesses: Object.keys(M.RUN).map(function (k) { return { name: k, start: M.start(k) }; }).sort(function (a, b) { return nice(a.name) < nice(b.name) ? -1 : 1; }).concat([{ name: "other", start: [] }]) };
    return soloWas;
  }
  function stepCalculator() {
    var sc = scenes(), html = sc && window.ESREALTY_LR_MONEY ? sc.solo(soloReport(), "plan") : "";
    return '<div class="lr-solo">' + (html || '<h1>' + E("Part of this page did not load") + '</h1><p class="lr-lede">' + E("Check your connection, then open the page again. Your answers are kept.") + '</p>') +
      '<div class="lr-cnext"><p><b>' + E("Next, check the place.") + '</b> ' + E("The location report shows who lives nearby, who sells the same, and how customers get there.") + '</p><a class="lr-btn lr-btn-primary" href="#/location-report">' + E("Check a location") + '</a></div></div>';
  }
  /* The sample has no order: its made-up lot and question are kept in the report itself. */
  function example(r) { return ((r || {}).about || {}).sample_order || null; }
  function lotOf(o) { return Object.assign({}, (o || {}).lot || {}, (o || {}).facts || {}); }
  function ideaKind(text) { return IDEA && String(text || "").trim() ? IDEA.classify(text) : null; }
  function ideaName(key) { return IDEA ? IDEA.title(key) : key; }
  function kindKeys() { return IDEA ? Object.keys(IDEA.NOUN).filter(function (k) { return IDEA.classify(IDEA.title(k)).key === k; }).sort(function (a, b) { return kindName(a).localeCompare(kindName(b)); }) : []; }
  /* What fits the place first. The rest is shown too, so nobody wonders where their idea went. */
  function bizList(name, label, value) {
    var all = kindKeys(), big = all.filter(tooSmall), fit = all.filter(function (k) { return big.indexOf(k) === -1; });
    var options = function (list, off) { return list.map(function (k) { var v = ideaName(k); return '<option value="' + esc(v) + '"' + (off ? " disabled" : v === value ? " selected" : "") + '>' + esc(kindName(k)) + '</option>'; }).join(""); };
    return '<label class="lr-field lr-bizlist">' + E(label) + '<select name="' + name + '"' + (IDEA ? "" : " disabled") + '><option value="">' + E("Choose") + '</option>' + (big.length ? '<optgroup label="' + E("Fits your place") + '">' + options(fit) + '</optgroup><optgroup label="' + E("Does not fit your place") + '">' + options(big, true) + '</optgroup>' : options(fit)) + '</select>' +
      (name === "idea1" ? '<span class="lr-err" data-lr-idea-err role="alert"></span>' : "") + '</label>';
  }
  /* An idea that needs more land than the lot has is said at once, before any payment. */
  function tooSmall(key) { return !!LAND && LAND.fits(key, form.lot).level === 0; }
  function smallSays(key) {
    var f = LAND.fits(key, form.lot), name = noun(key); name = name.charAt(0).toUpperCase() + name.slice(1);
    if (f.why === "ground") return E("{name} needs open ground, and yours is a space inside a building.", { name: name });
    if (f.why === "building") return E("{name} needs a building, and you chose to keep the land open.", { name: name });
    if (f.floor) return E("{name} needs at least {n}, more than your space has.", { name: name, n: LAND.say(f.least) });
    return f.front && LAND.sizeOf(form.lot) && LAND.sizeOf(form.lot).hi >= f.least ? E("{name} needs about {n} m of road front, more than your lot has.", { name: name, n: f.front }) : E("{name} needs at least {n}, more than your lot has.", { name: name, n: LAND.say(f.least) });
  }
  function markPicks(text) { root.querySelectorAll("[data-lr-pick]").forEach(function (b) { b.setAttribute("aria-pressed", text === b.getAttribute("data-lr-pick") ? "true" : "false"); }); }

  /* ---------------- the shops nearby, and the check before payment ---------------- */
  /* The open map learns slowly that a shop closed. The customer, who knows the street, can say so for the
   * nearest ones and add a missing one: here before paying, and on the order page from the report itself.
   * What each answer does to the count is in js/location_shops.js. */
  var SHOPS = window.ESREALTY_LR_SHOPS || null, SCREEN = window.ESREALTY_LR_SCREEN || null;
  var shopIndex = null, shopFiles = {}, shopRows = null, shopKey = "", shopMore = false;
  function json(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }); }
  function loadShops() {
    var key = form.lat + "," + form.lon; if (!SHOPS || form.lat == null || shopKey === key) return;
    shopKey = key; shopRows = null; shopMore = false;
    (shopIndex ? Promise.resolve(shopIndex) : json(SHOPS_URL + "index.json")).then(function (ix) {
      shopIndex = ix;
      return Promise.all(SHOPS.files(form.lat, form.lon, ix).map(function (f) { return shopFiles[f] || (shopFiles[f] = json(SHOPS_URL + f + ".json").catch(function () { delete shopFiles[f]; return []; })); }));
    }).then(function (parts) { if (shopKey !== key) return; shopRows = [].concat.apply([], parts); }, function () { if (shopKey === key) { shopKey = ""; shopRows = []; } }).then(function () { if (shopKey === key || !shopKey) paintShops(); });
  }
  function ideaKeys() { return form.mode === "idea" ? form.ideas.map(function (t) { var k = ideaKind(t); return k && k.type === "business" ? k.key : ""; }).filter(Boolean) : []; }
  function shopsNear() { return SHOPS && shopRows && shopIndex ? SHOPS.near(shopRows, shopIndex, form.lat, form.lon, ideaKeys()) : []; }
  function kindName(key) { var t = lang() === "fil" ? noun(key) : nice(key); return t.charAt(0).toUpperCase() + t.slice(1); }
  /* One row for each shop with Open and Closed, then the ones that were added. `told` holds the answers;
   * an added shop that was sent already (not in `unsent`) can no longer be taken back here. */
  function shopRowsHtml(list, told, unsent) {
    var by = {}, mine = function (x) { return !unsent || unsent.some(function (y) { return y.state === "new" && y.name === x.name; }); }; SHOPS.clean(told).forEach(function (x) { if (x.id) by[x.id] = x.state; });
    return '<ul class="lr-shoplist">' + list.map(function (x) {
      var b = function (state, label) { return '<button type="button" data-lr-tell="' + state + '" data-id="' + esc(x.id) + '" data-name="' + esc(x.name) + '" aria-pressed="' + (by[x.id] === state ? "true" : "false") + '">' + E(label) + '</button>'; };
      return '<li><div><b>' + esc(x.name) + '</b><small>' + esc(kindName(x.kind)) + (x.m != null ? ", " + esc(num(x.m)) + " m" : "") + '</small></div>' +
        (x.checked ? '<span class="lr-shopby">' + ico("check") + esc(x.checked) + '</span>' : '<div class="lr-two" role="group" aria-label="' + esc(x.name) + '">' + b("open", "Open") + b("closed", "Closed") + '</div>') + '</li>';
    }).join("") + SHOPS.clean(told).filter(function (x) { return x.state === "new"; }).map(function (x) {
      return '<li><div><b>' + esc(x.name) + '</b><small>' + esc(kindName(x.kind)) + ", " + E("added by you") + '</small></div>' + (mine(x) ? '<button type="button" class="lr-link" data-lr-drop="' + esc(x.name) + '">' + E("Remove") + '</button>' : "") + '</li>';
    }).join("") + '</ul>';
  }
  function addShop(kind) {
    var keys = IDEA ? Object.keys(IDEA.NOUN).sort(function (a, b) { return kindName(a).localeCompare(kindName(b)); }) : [];
    return '<details class="lr-group lr-addshop"><summary>' + ico("plus") + '<span><b>' + E("Add a shop we missed") + '</b></span></summary><form data-lr-addshop novalidate>' +
      '<label class="lr-field">' + E("Name of the shop") + '<input name="shopname" maxlength="60" autocomplete="off"></label>' +
      '<label class="lr-field">' + E("What it sells") + '<select name="shopkind"><option value="">' + E("Choose") + '</option>' + keys.map(function (k) { return '<option value="' + esc(k) + '"' + (k === kind ? " selected" : "") + '>' + esc(kindName(k)) + '</option>'; }).join("") + '</select></label>' +
      '<div class="lr-cta"><button type="submit" class="lr-btn lr-btn-quiet">' + E("Add it") + '</button><p class="lr-status" role="status"></p></div></form></details>';
  }
  /* Folded, because most people do not know and need not say: the map's own rule leaves out the shops that
   * Facebook stopped listing (tools/location/listed.py). */
  function shopFold(title, small, open, html) {
    return '<details class="lr-group lr-shopfold"' + (open ? " open" : "") + '><summary>' + ico("shop") + '<span><b>' + E(title) + '</b><small>' + E(small) + '</small></span></summary>' + html + '</details>';
  }
  /* What was open and typed before a part is drawn again. */
  function foldsOf(el) {
    var f = el.querySelector(".lr-shopfold"), a = el.querySelector(".lr-addshop"), n = el.querySelector('[name="shopname"]');
    return { fold: !!f && f.open, add: !!a && a.open, name: n ? n.value : "" };
  }
  function keepFolds(el, was) {
    var a = el.querySelector(".lr-addshop"), n = el.querySelector('[name="shopname"]');
    if (a) a.open = was.add; if (n) n.value = was.name;
  }
  function shopsAsk(open) {
    if (!SHOPS || !IDEA) return "";
    var all = shopsNear(), keys = ideaKeys(), some = all.slice(0, shopMore ? 18 : SHOPS.LISTED);
    // Outside the area of the free numbers there is no list yet; the report itself brings one.
    return '<section class="lr-shops">' + shopFold("Know a shop here that has closed?", "You can skip this", open, !shopRows ? '<p class="lr-wait">' + E("Loading\u2026") + '</p>' :
      shopRowsHtml(some, form.shops) + (all.length > some.length && !shopMore ? '<button type="button" class="lr-link" data-lr-moreshops>' + E("Show more shops") + '</button>' : "") + addShop(keys[0])) + '</section>';
  }
  function paintShops() {
    var el = root && root.querySelector("[data-lr-shopbox]");
    if (el) { var was = foldsOf(el); el.innerHTML = shopsAsk(was.fold); keepFolds(el, was); }
    paintChecks();
  }
  /* On the order page: the competitors of the report, to correct after paying. Nothing is sent before Send. */
  var said = [], saidFor = "";
  function reportShops(r) {
    var seenIds = {}, out = [], biz = (r.businesses || []).slice().sort(function (a, b) { return (b.asked ? 1 : 0) - (a.asked ? 1 : 0); }).slice(0, 4);
    biz.forEach(function (b) {
      (b.gone || []).map(function (x) { return [x, "closed"]; }).concat((b.rivals || []).map(function (x) { return [x, ""]; })).forEach(function (p) {
        var x = p[0]; if (!x.id || seenIds[x.id] || out.length >= 16) return; seenIds[x.id] = 1;
        var us = p[1] ? x.by === "us" : x.ok === "us";
        out.push({ id: x.id, name: x.name, m: Math.round(Number(x.km) * 1000), kind: b.name, checked: us ? T(p[1] ? "Closed, our office checked" : "Open, our office checked") : "" });
      });
    });
    return out.sort(function (a, b) { return a.m - b.m; });
  }
  function shopForm(o, r, open) {
    if (!SHOPS || !IDEA || !r) return "";
    if (saidFor !== o.order_no) { said = []; saidFor = o.order_no; }
    var list = reportShops(r), told = SHOPS.clean(said.concat(o.shops || [])), top = (r.businesses || []).filter(function (b) { return b.asked; })[0] || (r.businesses || [])[0] || {};
    return '<section class="lr-step lr-shops" data-lr-shopform>' + shopFold("Is a shop in the report closed?", o.status === "ready" ? "You can skip this. If you tell us, we check it and send a corrected report free." : "You can skip this. If you tell us, we count again free.", open || !!flash.shops,
      shopRowsHtml(list, told, said) + addShop(top.name) + '<div class="lr-cta"><button type="button" class="lr-btn lr-btn-primary" data-lr-sendshops' + (said.length ? "" : " disabled") + '>' + E("Send") + '</button><p class="lr-status" data-lr-shops-status role="status">' + esc(flash.shops || "") + '</p></div>') + '</section>';
  }
  function paintShopForm() {
    var el = root && root.querySelector("[data-lr-shopform]"); if (!el || !order) return;
    var box = document.createElement("div"), was = foldsOf(el); box.innerHTML = shopForm(order, order.report || order.quick, was.fold);
    keepFolds(box, was); el.replaceWith(box.firstChild);
  }

  function checks() { return SCREEN ? SCREEN.sum(SCREEN.check(form, { sure: areas ? !!SURE.at(areas, form.lat, form.lon) : null, light: lightNow() && form.pinOk, past: read(ORDERS_KEY, []), now: Date.now() })) : null; }
  /* The customer's answers as we read them, before they pay: what stops the order, what to know first (one
   * tick), and what is fine (folded). */
  function checksCard() {
    var s = checks(); if (!s) return "";
    var row = function (x) {
      var k = /^idea2?$/.test(x.k) && ideaKind(form.ideas[x.k === "idea" ? 0 : 1]), small = x.level === "warn" && k && k.type === "business" && tooSmall(k.key), v = {}; Object.keys(x.vars).forEach(function (n) { v[n] = x.vars[n]; });
      return '<li class="lr-chk-' + x.level + '">' + ico({ stop: "cross", warn: "flag", ok: "check" }[x.level]) + '<span>' + (small ? smallSays(k.key) + " " + E("The report will say so and rank the ones that fit.") : E(x.say, v)) + '</span>' +
        (x.level === "ok" ? "" : x.step ? '<a href="#/location-report?step=' + x.step + '">' + E("Edit") + '</a>' : '<a href="#/report">' + E("Find my report") + '</a>') + '</li>';
    };
    var first = s.stop.concat(s.warn);
    var allFine = !first.length;
    return (allFine ? "" : '<h2>' + E(s.stop.length ? "Fix this first" : seeFirst() ? "Read this first" : "Read this before you pay") + '</h2>') +
      (first.length ? '<ul class="lr-chklist">' + first.map(row).join("") + '</ul>' : "") +
      (s.warn.length && !s.stop.length ? '<label class="lr-check"><input type="checkbox" data-lr-noted' + (form.noted === s.key ? " checked" : "") + '><span>' + E("I have read this. Make the report with these answers.") + '</span></label><span class="lr-err" data-lr-noted-err role="alert"></span>' : "") +
      '<details class="lr-chkok"><summary>' + ico("check") + '<span>' + E(allFine ? "Your answers look right" : s.ok.length === 1 ? "1 answer is fine" : "{n} answers are fine", { n: s.ok.length }) + '</span></summary><ul class="lr-chklist">' + s.ok.map(row).join("") + '</ul></details>';
  }
  function paintChecks() {
    var el = root && root.querySelector("[data-lr-checks]"); if (!el) return;
    var was = el.querySelector("details"), open = was && was.open, s = checks(), btn = root.querySelector("[data-lr-paybtn]"), err = el.querySelector("[data-lr-noted-err]"), msg = err && err.textContent;
    el.innerHTML = checksCard(); el.className = "lr-checks" + (s && s.stop.length ? " lr-checks-stop" : s && s.warn.length ? " lr-checks-warn" : " lr-checks-fine");
    if (was) el.querySelector("details").open = open;
    if (msg && el.querySelector("[data-lr-noted-err]") && form.noted !== s.key) el.querySelector("[data-lr-noted-err]").textContent = msg;
    if (btn) btn.disabled = !canOrder() || !!(s && s.stop.length);
  }

  /* ---------------- step 1: the area, whose it is, what stands there, what must be built ---------------- */
  /* One question opens the next, from the province on. Choosing the barangay moves the pin there by itself. The answers decide which size is asked for, what the report counts
   * (rent, the price, building work) and which permits it lists. */
  function stepPlace() {
    var l = form.lot, w = PLACE.works(l.use_now), p = PLACE.of(l), shut = function (yes) { return yes ? " hidden" : ""; };
    var here = form.lat != null;
    return stepPage(1, "lr-yourstep", '<h1>' + E("Tell us about the place") + '</h1>' +
      welcome() + '<form data-lr-your novalidate>' + areaPart(true) + pinSays() + '<div data-lr-ask="tenure"' + shut(!here) + '>' + tiles("tenure", "Is it yours?", PLACE.TENURE, l.tenure) +
      '<div class="lr-fields lr-fields-2" data-lr-more="rent"' + shut(p.tenure !== "rent") + '>' + money("rent", "Monthly rent", "for example 15,000", l.rent) + field("lease", "Years of the lease", "for example 3", l.lease, 'inputmode="decimal"') + '</div>' +
      '<div class="lr-fields" data-lr-more="buy"' + shut(p.tenure !== "buy") + '>' + money("price", "Asking price", "for example 2.5 million", l.price) + '</div></div>' +
      '<div data-lr-ask="use_now"' + shut(!(here && l.tenure)) + '>' + tiles("use_now", "What is there now?", PLACE.NOW, l.use_now) + '</div>' +
      '<div data-lr-ask="work"' + shut(!(here && l.tenure && p.on)) + '>' + (w.length ? tiles("work", "Do you need to build?", w, l.work) : "") + '</div>' +
      dock(0, '<button type="submit" class="lr-btn lr-btn-primary">' + E("Continue") + '</button>', '<p data-lr-sum role="status">' + placeSum() + '</p>', true) + '</form>' + calcLink());
  }
  /* The way to the calculator, for those who have an idea and no place yet. */
  function calcLink() { return '<a class="lr-calclink" href="#/location-report?step=calculator">' + ico("wallet") + '<span><b>' + E("Plan your costs first") + '</b><small>' + E("Free calculator, no order needed") + '</small></span></a>'; }
  function placeSum() { if (form.lat == null) return E(areaNext()); var a = PLACE.labels(form.lot).map(function (x) { return T(x); }); return a.length ? '<b>' + esc(a[0]) + '</b>' + (a.length > 1 ? ". " + esc(a.slice(1).join(". ")) : "") : E("Whose place it is comes first."); }
  /* Shows the questions that follow from the answers so far. */
  function paintAsks(f) {
    var p = PLACE.of(form.lot), here = form.lat != null, owned = here && !!form.lot.tenure;
    f.querySelector('[data-lr-ask="tenure"]').hidden = !here;
    f.querySelectorAll("[data-lr-more]").forEach(function (n) { n.hidden = n.getAttribute("data-lr-more") !== p.tenure; });
    f.querySelector('[data-lr-ask="use_now"]').hidden = !owned; f.querySelector('[data-lr-ask="work"]').hidden = !(owned && p.on);
    f.querySelector("[data-lr-sum]").innerHTML = placeSum();
    foldAnswered(f);
  }
  /* Once the next question is open, the one before shows its answer only. "Change" opens it again. */
  function foldAnswered(f) {
    var done = { tenure: !!form.lot.tenure, use_now: !!(form.lot.tenure && PLACE.of(form.lot).on), area: !!form.lot.area, floor_area: !!form.lot.floor_area };
    f.querySelectorAll("[data-lr-tiles]").forEach(function (n) { var k = n.getAttribute("data-lr-tiles"); n.classList.toggle("lr-asked", !!done[k] && n.getAttribute("data-lr-open") !== "1" && !!n.querySelector("input:checked")); });
  }
  /* An answer is kept at once. A new thing on the lot has its own answers about building, so those are asked again. */
  function placeLive(f, name) {
    var had = PLACE.works(form.lot.use_now).map(function (w) { return w.v; }).join();
    keepLot(new FormData(f), ["tenure", "use_now", "work", "rent", "lease", "price"]);
    var works = PLACE.works(form.lot.use_now);
    if (name === "use_now" && had !== works.map(function (w) { return w.v; }).join()) { delete form.lot.work; f.querySelector('[data-lr-ask="work"]').innerHTML = tiles("work", "Do you need to build?", works, ""); }
    var opened = name && f.querySelector('[data-lr-tiles="' + name + '"]'); if (opened) opened.removeAttribute("data-lr-open");
    saveForm(); paintAsks(f); paintSide(1);
    if (name) { var err = f.querySelector('[data-lr-err="' + name + '"]'); if (err) err.textContent = ""; }
  }
  function placeDone() { return PLACE.of(form.lot).told; }

  /* ---------------- step 2: the size, then the rest of the place ---------------- */
  /* The size decides which businesses can fit at all. It is the land, or the floor when the business goes
   * inside a house, a building or a unit. Only questions that fit the place are asked. */
  function stepLot() {
    var l = form.lot, p = PLACE.of(l), asks = PLACE.asks(l), has = function (k) { return asks.indexOf(k) !== -1; }, inside = p.inside;
    var err = function (k) { return '<span class="lr-err" data-lr-err="' + k + '" role="alert"></span>'; };
    var size = function (name, label, hint) { return '<label class="lr-field">' + E(label) + '<input name="' + name + '" value="' + esc(l[name] || "") + '" maxlength="40" autocomplete="off"><small>' + E(hint) + '</small>' + err(name) + '</label>'; };
    var land = size("sqm", inside ? "Size of the lot (optional)" : "Exact size (optional)", "for example 350 sqm, or 2 hectares");
    return stepPage(2, "lr-lotstep", '<h1>' + E(p.unit ? "How big is the unit?" : inside ? "How big is the space inside?" : "How big is the land?") + '</h1>' +
      '<p class="lr-lede">' + E("The size decides which businesses fit.") + '</p>' +
      '<form data-lr-lot novalidate>' +
      (inside ? chips("floor_area", "Floor space you can use", LOT_FLOOR, l.floor_area, false, FLOOR_LIKE, null, true) : chips("area", "Lot size", LOT_SIZE, l.area, false, SIZE_LIKE, null, true)) +
      '<div class="lr-sizer"><input type="range" class="lr-slide" data-lr-slide min="0" max="' + (sizeStops().length - 1) + '" step="1" value="' + stopNow(l) + '" style="--at:' + stopShare(stopNow(l)) + '" aria-label="' + E("Drag to set the size") + '" aria-valuetext="' + esc(T(LAND.roomText(l) || "Drag to set the size")) + '"><small>' + E("Drag to set the size") + '</small>' +
      '<div class="lr-size" data-lr-size role="status">' + sizeSays(l) + '</div><div data-lr-kinds>' + kindsHtml(l) + '</div></div>' +
      '<div class="lr-fields lr-fields-2">' + (inside ? size("floor", "Exact floor size (optional)", "for example 40 sqm, or 5 x 8 m") : land) + field("frontage", inside ? "Width of the front in metres (optional)" : "Frontage in metres (optional)", "for example 12", l.frontage, 'inputmode="decimal"') + '</div>' +
      (has("level") ? chips("level", "Which floor", LOT_LEVEL, l.level) : "") +
      chips("road", "Road in front", LOT_ROAD, l.road, false, null, ROAD_ICON) +
      '<h2>' + E(p.unit ? "More about the unit" : inside ? "More about the place" : "More about the lot") + '</h2><p class="lr-fine" data-lr-filled>' + filledSays() + '</p><div class="lr-groups">' +
      (p.builds ? group("hammer", "What you will build", "floor" + (has("old") ? " old" : ""), '<div class="lr-fields">' + size("floor", "Floor area you will build (optional)", "for example 40 sqm, or 5 x 8 m") + (has("old") ? size("old", "Floor area to tear down (optional)", "for example 80 sqm") : "") + '</div>') : "") +
      (has("position") ? group("home", inside ? "The lot around it" : "Where it sits", (inside ? "sqm area " : "") + "position ground", (inside ? '<div class="lr-fields">' + land + '</div>' + chips("area", "Lot size", LOT_SIZE, l.area) : "") + chips("position", "Where the lot sits", LOT_POSITION, l.position, false, null, MORE_ICON) + chips("ground", "The ground", LOT_GROUND, l.ground, false, null, MORE_ICON)) : "") +
      group("bolt", "Electricity, water and internet", "utilities", chips("utilities", inside ? "Already in the place" : "Already at the lot", LOT_UTIL, l.utilities, true, null, MORE_ICON)) +
      (has("land_class") ? group("doc", "Papers", "land_class", chips("land_class", "Land class on the tax declaration", LOT_CLASS, l.land_class)) : "") +
      group("building", "What stands beside it", "beside", '<div class="lr-fields">' + area("beside", "What stands beside it? (optional)", l.beside) + '</div>') + '</div>' +
      dock(1, '<button type="submit" class="lr-btn lr-btn-primary">' + E("Continue") + '</button>', '<p data-lr-sum>' + lotSum() + '</p>', true) + '</form>');
  }
  /* The details of the lot sit in folded groups; each says what was answered, so nothing has to be opened to check it. */
  function lotMore() { return PLACE.asks(form.lot).filter(function (k) { return ["area", "floor_area", "road", "sqm"].indexOf(k) === -1 && !(k === "floor" && PLACE.of(form.lot).inside); }); }
  function group(icon, title, names, html, open) {
    return '<details class="lr-group"' + (open ? " open" : "") + '><summary>' + ico(icon) + '<span><b>' + E(title) + '</b><small data-lr-got="' + names + '">' + gotSays(names) + '</small></span></summary>' + html + '</details>';
  }
  function gotSays(names) {
    var got = names.split(" ").map(function (k) {
      var v = form.lot[k], z = v && /^(floor|old|sqm)$/.test(k) && LAND ? LAND.readSize(v) : 0;
      return z ? LAND.say(z) : k === "utilities" && v ? v.split(", ").map(function (x) { return T(x); }).join(", ") : v ? T(v) : "";
    }).filter(Boolean).join(", ");
    return got ? esc(got) : E("Tap to add");
  }
  function filledSays() {
    return E("You can skip these. {n} of {all} added.", { n: lotMore().filter(function (k) { return form.lot[k]; }).length, all: lotMore().length });
  }
  function lotSum() {
    var size = LAND && LAND.roomText(form.lot), k = size && LAND.kinds(form.lot);
    return size ? '<b>' + esc(T(size)) + '</b>. ' + E("{n} of {all} kinds of business fit it.", { n: k.fit.length + k.tight.length, all: k.all }) : E("The size decides which businesses fit.");
  }
  /* Every answer is kept as it is given, and shows at once in its group, in the bar and in the side card. */
  function lotLive(f) {
    readLot(f);
    f.querySelectorAll("[data-lr-got]").forEach(function (n) { n.innerHTML = gotSays(n.getAttribute("data-lr-got")); });
    f.querySelector("[data-lr-filled]").innerHTML = filledSays(); f.querySelector("[data-lr-sum]").innerHTML = lotSum(); foldAnswered(f);
    ["area", "floor_area", "road"].forEach(function (k) { if (form.lot[k] && f.querySelector('[data-lr-err="' + k + '"]')) f.querySelector('[data-lr-err="' + k + '"]').textContent = ""; });
    paintSide(2);
  }
  /* The sizes the slider stops at. A stop is written into the box for the exact size, so it can still be put right. */
  var LAND_STOPS = [10, 20, 30, 40, 50, 75, 100, 125, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 7500, 10000, 15000, 20000, 30000, 40000, 50000, 75000, 100000];
  var FLOOR_STOPS = [4, 6, 8, 10, 12, 15, 18, 20, 24, 30, 36, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 750, 1000];
  function sizeStops() { return PLACE.of(form.lot).inside ? FLOOR_STOPS : LAND_STOPS; }
  function stopNow(lot) {
    var z = LAND.roomOf(lot), stops = sizeStops(), best = Math.round(stops.length * 0.35); if (!z) return best;
    stops.forEach(function (v, i) { if (Math.abs(Math.log(v / z.sqm)) < Math.abs(Math.log(stops[best] / z.sqm))) best = i; }); return best;
  }
  function stopShare(i) { return (i / (sizeStops().length - 1)).toFixed(3); }
  function slideSize(el) {
    var f = el.form, v = sizeStops()[Number(el.value)], box = f.querySelector('[name="' + sizeNames()[0] + '"]');
    box.value = v >= 10000 ? v / 10000 + (v === 10000 ? " hectare" : " hectares") : String(v);
    saySize(f, true); lotLive(f);
  }
  /* What the size has room for: a few pictures that light up, and every kind by name behind a tap. */
  var KIND_PICS = ["sari-sari store", "water refilling", "laundry", "eatery/restaurant", "pharmacy", "hardware", "car wash", "dorm/apartment", "sports court/field", "gas station"];
  function kindsHtml(lot, open) {
    if (!LAND.roomOf(lot)) return "";
    var k = LAND.kinds(lot), group = function (name, list, cls) { return list.length ? '<h3>' + E(name) + ' <span>' + list.length + '</span></h3><ul class="' + cls + '">' + list.map(function (x) { return '<li>' + ico(bizIcon(x)) + esc(IDEA ? kindName(x) : nice(x)) + '</li>'; }).join("") + '</ul>' : ""; };
    return '<details class="lr-kinds"' + (open ? " open" : "") + '><summary><span class="lr-kindpics" aria-hidden="true">' + KIND_PICS.map(function (x) { return '<i' + (LAND.fits(x, lot).level === 0 ? "" : ' class="on"') + '>' + ico(bizIcon(x)) + '</i>'; }).join("") + '</span><span>' + E("See which ones") + '</span></summary>' + group("Fits this size", k.fit, "") + group("Fits, but tight", k.tight, "") + group("Does not fit", k.no, "lr-kindno") + '</details>';
  }
  /* The names of the size that counts here: the typed one, the tapped one, and the bands it falls in. */
  function sizeNames() { return PLACE.of(form.lot).inside ? ["floor", "floor_area", LAND.floorBand] : ["sqm", "area", LAND.bandOf]; }
  /* The picture and the count follow the size as it is typed or tapped; a typed size moves the tapped one. */
  function saySize(f, typed) {
    if (!LAND || !f) return;
    var N = sizeNames(), box = f.querySelector("[data-lr-size]"), typedIn = f.querySelector('[name="' + N[0] + '"]'), text = typedIn.value.trim(), v = LAND.readSize(text), err = f.querySelector('[data-lr-err="' + N[0] + '"]');
    if (typed && v) { var r = f.querySelector('[name="' + N[1] + '"][value="' + N[2](v).label + '"]'); if (r) r.checked = true; var ae = f.querySelector('[data-lr-err="' + N[1] + '"]'); if (ae) ae.textContent = ""; }
    if (!typed) {
      // A tapped size that does not agree with the typed one means the typed one is old.
      var on = f.querySelector('[name="' + N[1] + '"]:checked'); if (v && on && on.value !== N[2](v).label) { typedIn.value = ""; text = ""; v = 0; }
    }
    if (err && (!text || v)) err.textContent = "";
    var now = f.querySelector('[name="' + N[1] + '"]:checked'), lot = { use_now: form.lot.use_now, work: form.lot.work }; lot[N[0]] = v ? text : ""; lot[N[1]] = now ? now.value : "";
    if (box) box.innerHTML = sizeSays(lot);
    var list = f.querySelector("[data-lr-kinds]"), sl = f.querySelector("[data-lr-slide]"), was = list.querySelector("details"), at = stopNow(lot);
    list.innerHTML = kindsHtml(lot, was && was.open);
    if (document.activeElement !== sl || !typed) sl.value = at;
    sl.style.setProperty("--at", stopShare(Number(sl.value))); sl.setAttribute("aria-valuetext", T(LAND.roomText(lot)));
  }
  function keepLot(d, keys) {
    keys.forEach(function (k) { var v = d.getAll(k).map(function (x) { return String(x).trim(); }).filter(Boolean).join(", ").slice(0, 200); if (v) form.lot[k] = v; else delete form.lot[k]; });
  }
  function readGoal(f) {
    var d = new FormData(f);
    form.mode = d.get("mode") === "idea" ? "idea" : "best";
    form.ideas = [String(d.get("idea1") || ""), String(d.get("idea2") || "")]; if (form.ideas[1] === form.ideas[0]) form.ideas[1] = "";
    form.about = String(d.get("about") || "").trim().slice(0, 200);
    form.experience = String(d.get("experience") || "").slice(0, 40);
    keepLot(d, ["budget"]);
    saveForm();
  }
  function readLot(f) {
    var z = LAND && LAND.readSize(f.querySelector('[name="' + sizeNames()[0] + '"]').value); if (z) saySize(f, true);
    keepLot(new FormData(f), PLACE.asks(form.lot)); saveForm();
  }
  /* ---------------- step 6: review and pay ---------------- */
  function stepPay() {
    var c = form.contact || {}, send = sends();
    var q = form.mode === "idea" ? T("Is my business idea good here?") + " " + form.ideas.filter(Boolean).join(", ") : T("What business fits here?");
    var seller = config && config.seller && config.seller.name ? '<p class="lr-fine">' + E("Sold by") + ' ' + esc(config.seller.name) + (config.seller.address ? ", " + esc(config.seller.address) : "") + (config.seller.tin ? ". TIN " + esc(config.seller.tin) : "") + '</p>' : "";
    var fast = !!(config && config.quick), first = seeFirst();
    // "See first": the first result of their own spot comes before the payment, so the pay button is the second choice.
    var next = (first ? [["search", E("Free first result"), E("in about 5 minutes, nothing to pay")], ["wallet", E("You pay only if you want the full report"), esc(priceText()) + ", QR Ph, GCash, Maya, " + E("Card")]]
      : [["wallet", E("You pay"), "QR Ph, GCash, Maya, " + E("Card")]].concat(fast ? [["clock", E("Quick report"), E("about 5 minutes after you pay")]] : []))
      .concat(config && config.ready_by ? [["check", E(fast ? "Checked report" : "Ready"), E("by {time}", { time: manilaTime(config.ready_by) }) + payBefore()]] : []);
    var after = '<h2>' + E("What happens next") + '</h2><ol class="lr-next">' + next.map(function (x) { return '<li>' + ico(x[0]) + '<span><b>' + x[1] + '</b><small>' + x[2] + '</small></span></li>'; }).join("") + '</ol>' +
      '<ul class="lr-promises">' + (fast ? '<li>' + ico("check") + '<span>' + E("The quick report is automatic. The report checked by a person is the final one, and it may change the answer.") + '</span></li>' : "") + '<li>' + ico("check") + '<span>' + E(lightNow() ? "Full refund if no report can be made for this spot or the report is late." : "Full refund if the data is too thin or the report is late.") + '</span></li>' +
      '<li>' + ico("check") + '<span>' + E("A wrong detail is corrected free.") + '</span></li></ul>' +
      '<p class="lr-fine">' + E("No refund once a good report is delivered.") + (lang() === "fil" ? ' ' + E("The report itself is in English.") : "") + '</p>';
    // What is bought first, then where to send it. What happens after paying stands right above the button.
    return '<div class="lr-cols lr-cols-pay"><section class="lr-step lr-paystep">' + progress(6) + '<h1>' + E(first ? "Review and see your result" : "Review and pay") + '</h1>' + previewNote() + '<section class="lr-checks" data-lr-checks></section>' +
      '<div class="lr-order">' + spotMap(form.lat, form.lon, { h: 130 }) + '<div class="lr-order-top"><div><b>' + E(lightNow() ? "Location Business Report, lighter" : "Location Business Report") + '</b><span>' + esc(placeLabel(form.place) || form.place.label || "") + '</span></div><strong>' + esc(priceText()) + '</strong></div>' +
      '<dl><dt>' + E("Question") + '</dt><dd>' + esc(q) + ' <a href="#/location-report?step=3">' + E("Edit") + '</a></dd>' +
      '<dt>' + E("Place") + '</dt><dd>' + esc(PLACE.labels(form.lot).map(function (x) { return T(x); }).join(". ")) + ' <a href="#/location-report?step=1">' + E("Edit") + '</a></dd>' +
      '<dt>' + E("Size") + '</dt><dd>' + esc([T((LAND && LAND.roomText(form.lot)) || ""), T(form.lot.road || "")].filter(Boolean).join(", ")) + ' <a href="#/location-report?step=2">' + E("Edit") + '</a></dd></dl></div>' +
      '<form data-lr-pay novalidate><h2>' + E(send.none ? "How do we reach you?" : "Where do we send the link?") + '</h2><p class="lr-fine">' + E(send.none ? "After you pay, your link shows on the screen. Keep it." : send.email && !send.sms ? "We send it by email." : send.sms && !send.email ? "We send it by text." : "Give an email or a mobile number. One is enough.") + '</p><div class="lr-fields">' +
      '<label class="lr-field">' + E(send.sms && !send.email ? "Email (optional)" : "Email") + '<input name="email" type="email" autocomplete="email" inputmode="email" maxlength="254" value="' + esc(c.email || "") + '"><span class="lr-err" data-lr-err="email" role="alert"></span></label>' +
      '<label class="lr-field">' + E(send.email && !send.sms ? "Mobile number (optional)" : "Mobile number") + '<input name="phone" type="tel" autocomplete="tel" inputmode="tel" maxlength="20" placeholder="0917 123 4567" value="' + esc(c.phone || "") + '"><span class="lr-err" data-lr-err="phone" role="alert"></span></label>' +
      '<label class="lr-field">' + E("Your name (optional)") + '<input name="name" autocomplete="name" maxlength="160" value="' + esc(c.name || "") + '"></label></div>' + after +
      '<label class="lr-check"><input type="checkbox" name="consent"' + (form.consent ? " checked" : "") + '><span>' + E("I agree that SEA ESTATES uses these details to prepare and send my report, as the privacy notice says.") + ' <a href="#/privacy" target="_blank" rel="noopener">' + E("Privacy notice") + '</a></span></label>' +
      '<span class="lr-err" data-lr-err="consent" role="alert"></span>' +
      '<label class="lr-check"><input type="checkbox" name="broker"' + (form.broker ? " checked" : "") + '><span>' + E("A SEA ESTATES broker may contact me about this lot.") + '</span></label>' +
      '<p class="lr-fine">' + E("This is a data report. It is not an appraisal, a feasibility study or legal advice, and it does not promise income.") + '</p>' + seller +
      dock(5, '<button type="submit" class="lr-btn lr-btn-primary" data-lr-paybtn' + (canOrder() ? "" : " disabled") + '>' + E(first ? "See my free result" : "Pay {price}", { price: priceText() }) + '</button><p class="lr-status" data-lr-pay-status role="alert"></p>',
        first ? ico("check") + '<p>' + E("Nothing to pay now.") + ' <button type="button" class="lr-link lr-paynow" data-lr-paynow>' + E("Or pay {price} now", { price: priceText() }) + '</button></p>' : canOrder() || configState === "idle" || configState === "loading" ? ico("lock") + '<p>' + E("Secure payment on PayMongo") + '</p>' : '<p>' + E(deskSays()) + (configState === "error" ? ' <button type="button" class="lr-link" data-lr-retry>' + E("Try again") + '</button>' : "") + '</p>') + '</form></section></div>';
  }
  /* The office offers a free first result before payment (its switch, with the quick report on). */
  function seeFirst() { return canOrder() && !!config.see_first && config.quick !== false; }
  /* What the office can send by itself. An older server does not say, and then both are taken to work. */
  function sends() { var w = (config && config.sends) || { email: true, sms: true }; return { email: !!w.email, sms: !!w.sms, none: !w.email && !w.sms }; }
  /* Texts reach Philippine numbers only. */
  function abroad(phone) { return !/^(63|0)?9\d{9}$/.test(phone.replace(/\D/g, "")); }
  function submitOrder(f, payNow) {
    var d = new FormData(f), status = f.querySelector("[data-lr-pay-status]"), btn = f.querySelector("[data-lr-paybtn]"), other = f.querySelector("[data-lr-paynow]");
    // With "see first" the main button asks for the free result. Paying at once is the small button beside it.
    var look = seeFirst() && !payNow, busy = function (on) { btn.disabled = on; if (other) other.disabled = on; };
    if (btn.disabled || (other && other.disabled)) return; // already on its way: a second press, or Enter, would close the payment page that is opening
    var email = String(d.get("email") || "").trim(), phone = String(d.get("phone") || "").trim();
    form.contact = { email: email, phone: phone, name: String(d.get("name") || "").trim() };
    form.consent = d.get("consent") === "on"; form.broker = d.get("broker") === "on"; saveForm();
    var errs = {};
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errs.email = T("The email address looks wrong.");
    if (phone && !(SCREEN ? SCREEN.phoneOk(phone) : phone.replace(/\D/g, "").length >= 7)) errs.phone = T("The mobile number looks wrong. Write it like 0917 123 4567.");
    var send = sends();
    if (!email && !phone) errs[send.sms && !send.email ? "phone" : "email"] = T(send.email && !send.sms ? "Give your email, so we can send the link." : send.sms && !send.email ? "Give your mobile number, so we can send the link." : "Give an email or a mobile number. One is enough.");
    else if (!email && !errs.phone && send.email && !send.sms) errs.email = T("Give your email, so we can send the link.");
    else if (!phone && !errs.email && send.sms && !send.email) errs.phone = T("Give your mobile number, so we can send the link.");
    else if (!email && !errs.phone && abroad(phone)) errs.email = T("Add your email too. We cannot send a text to a number outside the Philippines.");
    if (!form.consent) errs.consent = T("Please agree to the privacy notice to continue.");
    // A likely slip in the address stops the order once: the link to the report goes there.
    var meant = SCREEN && !errs.email ? SCREEN.mailMeant(email) : "";
    if (meant && form.mailOk !== email) errs.email = " ";
    var s = checks(), mustRead = s && !s.stop.length && s.warn.length && form.noted !== s.key;
    if (s && s.stop.length) { paintChecks(); root.querySelector("[data-lr-checks]").scrollIntoView({ block: "center" }); return; }
    ["email", "phone", "consent"].forEach(function (k) { var el = f.querySelector('[data-lr-err="' + k + '"]'); if (el) el.textContent = errs[k] || ""; });
    if (errs.email === " ") sayMail(f, meant);
    if (mustRead) { var tick = root.querySelector("[data-lr-noted]"); root.querySelector("[data-lr-noted-err]").textContent = T("Read the notes, then tick this box."); tick.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" }); try { tick.focus({ preventScroll: true }); } catch (e) {} return; }
    if (Object.keys(errs).length) { var first = f.querySelector('[name="' + Object.keys(errs)[0] + '"]'); if (first) first.focus(); return; }
    busy(true); status.className = "lr-status"; status.textContent = T(look ? "Asking for your free result…" : "Opening the payment page…");
    var c = cellAt(form.lat, form.lon);
    var body = {
      lat: form.lat, lon: form.lon, place: form.place, snapshot: c ? { p05: c.p05, p1: c.p1, b1: c.b1, u1: c.u1, roofs: c.roofs, trees: c.trees, crops: c.crops, built: c.built, strength: { s: "strong", f: "fair", w: "weak" }[c.s], release: snap.release } : null,
      goal: { mode: form.mode, ideas: form.ideas.filter(Boolean), about: form.about || "", experience: form.experience || "" }, lot: PLACE ? PLACE.clean(form.lot) : form.lot, contact: form.contact, consent: true, broker_followup: form.broker,
      listing_id: form.listing_id || "", agent_slug: form.agent_slug || "", lang: lang(),
      shops: SHOPS ? SHOPS.clean(form.shops) : [], noted: s ? s.warn.map(function (x) { return x.k; }) : [], again: form.again === true, price_seen: priceNow(), report_seen: lightNow() ? "lighter" : "full"
    };
    if (look) body.look = true;
    (preview ? staffToken() : Promise.resolve("")).then(function (token) {
      var h = { "Idempotency-Key": form.key }; if (token) h.Authorization = "Bearer " + token;
      return call("POST", "/orders", body, h);
    }).then(function (res) {
      if (res.code) rememberOrder(res.order_no, res.code, { lat: form.lat, lon: form.lon, place: placeLabel(form.place) || form.place.label || "", idea: form.mode === "idea" ? String(form.ideas.filter(Boolean)[0] || "").toLowerCase() : "" });
      // The answers stay until the order is paid (loadOrder), so a customer who comes back can still change one.
      if (res.checkout_url || res.look) form.sent = res.order_no;
      if (res.checkout_url) { saveForm(); location.href = res.checkout_url; }
      // The first result shows on the order's own page. The answers stay here, so one can still be changed.
      else if (res.look) { saveForm(); location.hash = "#/report/" + res.order_no + "." + res.code; }
      else { startOver(); location.hash = "#/report/" + res.order_no + "." + (res.code || orderCode(res.order_no)); }
    }, function (err) {
      // This order was paid in another browser, for example the one the GCash app opens. What is asked now is a new one.
      if (err.payload && err.payload.used && !f._lrUsed) { f._lrUsed = true; form.key = uid(); form.sent = ""; saveForm(); busy(false); submitOrder(f, payNow); return; }
      // Switched off since the page was opened: the pay button comes back, with the reason.
      if (err.payload && err.payload.look_off && config) { config.see_first = false; redraw(); say(root.querySelector("[data-lr-pay-status]"), err.message, true); return; }
      if (err.payload && err.payload.price_centavos && config) {
        // The server says which report this spot gets and what it costs now.
        var lite = err.payload.report === "lighter", other = lite !== lightNow();
        if (lite) { config.lighter = true; loadWide(); }
        if (other) { form.light = lite; saveForm(); }
        config[priceKey()] = err.payload.price_centavos;
        redraw();
        say(root.querySelector("[data-lr-pay-status]"), T(!other ? "The price is now {price}. Press Pay to go on." : lite ? "This spot gets the lighter report, at {price}. Press Pay to go on." : "This spot gets the full report, at {price}. Press Pay to go on.", { price: priceText() }), true); return;
      }
      busy(false); status.className = "lr-status lr-err"; status.textContent = err.payload && err.payload.twice ? T("You already paid for this report. Your link was sent when you paid.") : err.message;
      // The same person, spot and question: never charged twice by accident, but it stays their choice.
      if (err.payload && err.payload.twice) status.innerHTML = esc(status.textContent) + ' <a href="#/report">' + E("Find my report") + '</a> <button type="button" class="lr-link" data-lr-again>' + E("Buy it again") + '</button>';
    });
  }
  function startOver() { form = Object.assign(blank(), { key: uid() }); saveForm(); }
  function sayMail(f, meant) {
    var el = f.querySelector('[data-lr-err="email"]'); if (!el) return;
    el.innerHTML = E("Did you mean {email}?", { email: meant }) + ' <button type="button" class="lr-btn lr-btn-quiet" data-lr-mail="' + esc(meant) + '">' + E("Yes, use it") + '</button> <button type="button" class="lr-btn lr-btn-quiet" data-lr-mailok>' + E("No, mine is right") + '</button>';
  }
  /* `more` is kept on this phone only: where the order was and what it asked, so the same one is not paid twice. */
  function rememberOrder(no, code, more) {
    var all = read(ORDERS_KEY, []), was = all.filter(function (o) { return o.no === no; })[0] || {}, list = all.filter(function (o) { return o.no !== no; });
    list.unshift(Object.assign({ at: Date.now() }, was, { no: no, code: code }, more || {}));
    store(ORDERS_KEY, list.slice(0, 10));
  }
  function orderCode(no) { var hit = read(ORDERS_KEY, []).filter(function (o) { return o.no === no; })[0]; return hit ? hit.code : ""; }

  /* ---------------- quote request ---------------- */
  function quoteStep() {
    return '<section class="lr-step"><h1>' + E("Ask for a Reviewed Land Use Study quote") + '</h1>' +
      '<p class="lr-lede">' + E("A recommendation on the best use of the land is prepared and signed by a licensed professional. Tell us about the lot and the office will call you with a quote.") + '</p>' +
      '<form data-lr-quote novalidate><div class="lr-fields">' +
      '<label class="lr-field">' + E("Your name") + '<input name="name" autocomplete="name" maxlength="160" required></label>' +
      '<label class="lr-field">' + E("Mobile number") + '<input name="phone" type="tel" autocomplete="tel" inputmode="tel" maxlength="20" required></label>' +
      '<label class="lr-field">' + E("Email (optional)") + '<input name="email" type="email" autocomplete="email" maxlength="254"></label>' +
      '<label class="lr-field">' + E("Lot size") + '<input name="area" maxlength="60"><small>8,000 sqm</small></label>' +
      '<label class="lr-field">' + E("What do you plan for the land?") + '<textarea name="notes" maxlength="800" rows="3"></textarea></label></div>' +
      '<label class="lr-check"><input type="checkbox" name="consent"><span>' + E("I agree that SEA ESTATES uses these details to prepare and send my report, as the privacy notice says.") + ' <a href="#/privacy" target="_blank" rel="noopener">' + E("Privacy notice") + '</a></span></label>' +
      dock(4, '<button type="submit" class="lr-btn lr-btn-primary">' + E("Ask for a quote") + '</button><p class="lr-status" data-lr-quote-status role="alert"></p>') + '</form></section>';
  }

  /* ---------------- status and report ---------------- */
  function parseKey(path) {
    var m = /^report\/(LR-[A-Z0-9]{8})\.([A-Za-z0-9_-]{40,64})$/.exec(path);
    return m ? { no: m[1], code: m[2] } : null;
  }
  /* What makes the page worth drawing again when an answer comes. The reports themselves are known by their number and time. */
  function lookOf(o) { return [o.status, o.report_version, !!o.quick, o.quick_coming, o.quick_missed, o.quick_again, o.quick_at, o.can_change_pin, o.lat, o.lon, o.ready_by, o.late, o.refund_asked, o.refund_state, o.pay_asked, o.sent_to, o.look ? o.look.state : ""].join("|"); }
  var orderAt = 0;
  function loadOrder(k, quiet) {
    if (!quiet) { orderState = "loading"; order = null; }
    orderKey = k.no + "." + k.code; orderAt = Date.now();
    call("GET", "/orders/" + k.no, undefined, { "x-report-code": k.code }).then(function (o) {
      if (orderKey !== k.no + "." + k.code) return;
      var changed = !order || orderState !== "ready" || lookOf(order) !== lookOf(o), paid = ["paid", "preparing", "ready"].indexOf(o.status) !== -1;
      if (order && order.quick_again && !o.quick_again) flash.shops = "";
      order = o; orderState = "ready"; rememberOrder(k.no, k.code, paid ? { paid: true, lat: o.lat, lon: o.lon, place: placeLabel(o.place || {}) || (o.place || {}).label || "", idea: (o.goal || {}).mode === "idea" ? String(((o.goal || {}).ideas || [])[0] || "").toLowerCase() : "" } : null);
      if (paid && form.sent === o.order_no) startOver();
      if (changed || !quiet) redraw();
      schedulePoll(k);
    }, function (err) {
      if (orderKey !== k.no + "." + k.code) return;
      if (quiet && order) { schedulePoll(k); return; }
      orderState = err.status === 404 ? "missing" : "error"; flash.orderError = err.offline ? T("No signal. Your order is safe. This page tries again by itself.") : err.message;
      if (orderState === "error") retryLater();
      redraw();
    });
  }
  /* Back from PayMongo: its word on the payment can take some seconds. Until then nobody is asked to pay again. */
  var PAY_WAIT = 90000;
  function justPaid() { return !!routeNow && routeNow.params.get("from") === "pay" && Date.now() - pollStart < PAY_WAIT; }
  var pollStart = 0;
  function schedulePoll(k) {
    clearTimeout(pollTimer);
    if (!order || ["ready", "refunded"].indexOf(order.status) !== -1) return;
    if (!pollStart) pollStart = Date.now();
    // While the quick report is being made the page looks every ten seconds, so it appears by itself.
    var unpaid = order.status === "awaiting_payment" || order.status === "expired", waiting = unpaid && justPaid();
    var wait = waiting ? 4000 : order.quick_coming || order.quick_again || (order.look && order.look.state === "coming") || Date.now() - pollStart < 120000 ? 10000 : 60000;
    pollTimer = setTimeout(function () {
      if (!root || !root.isConnected || !routeNow || routeNow.path !== "report/" + k.no + "." + k.code) return;
      if (document.hidden) { schedulePoll(k); return; }
      if (waiting && !justPaid()) redraw();
      loadOrder(k, true);
    }, wait);
  }
  function statusLine(o) {
    var withQuick = !!(o.quick || o.quick_coming);
    var stage = withQuick ? (o.quick ? 2 : 1) : o.status === "paid" ? 1 : o.status === "preparing" ? 2 : 4;
    var steps = withQuick ? ["Paid", "Quick report", "Checked by a person", "Final report"] : ["Paid", "Data gathered", "Checked by a person", "Ready "];
    return '<ol class="lr-stages">' + steps.map(function (s, i) { return '<li class="' + (i < stage ? "done" : i === stage ? "now" : "") + '"' + (i === stage ? ' aria-current="step"' : "") + '><i>' + (i < stage ? ico("check") : "") + '</i><span>' + E(s) + '</span></li>'; }).join("") + '</ol>';
  }
  /* The address of this order, without the mark that says the customer came from the payment page. */
  function pageLink() { return location.href.replace(/\?from=pay$/, ""); }
  /* Browsers inside other apps often drop a file made on the page, without a word. */
  function inApp() { return /FBAN|FBAV|FB_IAB|Instagram|Messenger|TikTok|musical_ly|BytedanceWebview|Line\//i.test(navigator.userAgent || ""); }
  function linkBox(o) {
    return '<div class="lr-linkbox"><p>' + E("Keep this page's link. It is the only key to your report.") + '</p><button type="button" class="lr-btn lr-btn-quiet" data-lr-copy>' + E("Copy the link") + '</button></div>' +
      (o && o.sent_to ? '<details class="lr-why lr-reach"><summary>' + E("We reach you at {contact}. Wrong?", { contact: o.sent_to }) + '</summary><form data-lr-contact novalidate><div class="lr-fields">' +
        '<label class="lr-field">' + E("Email") + '<input name="email" type="email" autocomplete="email" inputmode="email" maxlength="254"></label><label class="lr-field">' + E("Mobile number") + '<input name="phone" type="tel" autocomplete="tel" inputmode="tel" maxlength="20"></label></div>' +
        '<div class="lr-cta"><button type="submit" class="lr-btn lr-btn-quiet">' + E("Use this instead") + '</button><p class="lr-status" role="status"></p></div></form></details>' : "");
  }
  /* The pay page promises the money back when the report is late. This is where the customer asks for it. */
  function lateBox(o) {
    if (!o.late) return "";
    return '<div class="lr-note lr-late" role="status"><p><b>' + E("Your report is late. We are sorry.") + '</b> ' + (o.refund_asked ? E("We got your request. The office sends your money back.") : E("You can wait for it, or get all your money back.")) + '</p>' +
      (o.refund_asked ? "" : '<button type="button" class="lr-btn lr-btn-quiet" data-lr-refund>' + E("Ask for my money back") + '</button><p class="lr-status" data-lr-refund-status role="alert"></p>') + '</div>';
  }
  function waitForm(o) {
    var f = o.facts || {};
    var ta = function (name, label) { return '<label class="lr-field">' + E(label) + '<textarea name="' + name + '" maxlength="600" rows="2">' + esc(f[name] || "") + '</textarea></label>'; };
    return '<form class="lr-while" data-lr-facts novalidate><h2>' + E("While you wait") + '</h2><p class="lr-fine">' + E("These answers sharpen the result. Skip any you do not know.") + '</p><div class="lr-fields">' +
      ta("costs", "Your expected monthly costs") + ta("other", "Anything else we should know") + '</div>' +
      '<div class="lr-cta"><button type="submit" class="lr-btn lr-btn-quiet">' + E("Save answers") + '</button><p class="lr-status" data-lr-facts-status role="status"></p></div>' +
      (o.can_change_pin ? '<p class="lr-fine"><a href="#/location-report?step=1&change=' + esc(o.order_no) + '">' + E("Wrong pin? You can change it once before work starts.") + '</a></p>' : "") + '</form>';
  }
  function resendForm() {
    return '<form class="lr-resend" data-lr-resend novalidate><h2>' + E("Lost your link?") + '</h2><div class="lr-fields">' +
      '<label class="lr-field">' + E("Order number, if you have it") + '<input name="order_no" maxlength="11" placeholder="LR-XXXXXXXX" autocapitalize="characters"></label>' +
      '<label class="lr-field">' + E("The email or mobile number you used") + '<input name="contact" maxlength="254"></label></div>' +
      '<div class="lr-cta"><button type="submit" class="lr-btn lr-btn-quiet">' + E("Send my link again") + '</button><p class="lr-status" data-lr-resend-status role="status"></p></div></form>';
  }
  function dayOf(at) { var d = new Date(at); return isNaN(d) ? "" : d.toLocaleDateString(lang() === "fil" ? "fil-PH" : "en-PH", { day: "numeric", month: "short", year: "numeric" }); }
  function ordersHome() {
    var list = read(ORDERS_KEY, []);
    return '<section class="lr-step"><h1>' + E("Orders on this phone") + '</h1>' +
      (list.length ? '<ul class="lr-orders">' + list.map(function (o) {
        return '<li><a href="#/report/' + esc(o.no) + "." + esc(o.code) + '">' + (spotMap(o.lat, o.lon, { w: 200, h: 200, bare: true }) || '<span class="lr-orders-pic">' + ico("doc") + '</span>') + '<span><b>' + esc(o.place || o.no) + '</b>' + (o.idea ? '<span>' + esc(o.idea.charAt(0).toUpperCase() + o.idea.slice(1)) + '</span>' : "") + '<small>' + (o.place ? esc(o.no) + ", " : "") + esc(dayOf(o.at)) + '</small></span>' +
          '<em class="' + (o.paid ? "on" : "") + '">' + E(o.paid ? "Paid" : "Not paid yet") + '</em></a></li>'; }).join("") + '</ul>' + (list.some(function (o) { return o.lat != null; }) ? '<p class="lr-fine"><a class="lr-osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">\u00a9 OpenStreetMap</a></p>' : "") : "") +
      '<p><a class="lr-btn lr-btn-primary" href="#/location-report">' + E("Order a report") + '</a></p>' + resendForm() + '</section>';
  }
  function statusPage(k) {
    if (orderState === "loading" || orderState === "idle") return '<section class="lr-step"><p class="lr-wait">' + E("Loading…") + '</p></section>';
    if (orderState === "error") return '<section class="lr-step"><h1>' + E("Your order {no}", { no: k.no }) + '</h1><p class="lr-note">' + esc(flash.orderError || "") + '</p><div class="lr-cta">' + retryButton() + '</div></section>';
    if (orderState === "missing") return '<section class="lr-step"><h1>' + E("Your order {no}", { no: k.no }) + '</h1><p class="lr-note lr-err">' + E("We could not find this order. Check the link, or ask for it again below.") + '</p>' + resendForm() + '</section>';
    var o = order, head = '<h1>' + E("Your order {no}", { no: o.order_no }) + '</h1>';
    if (o.status === "ready" && o.report) return reportPage(o.report, o) + shopForm(o, o.report);
    if ((o.status === "paid" || o.status === "preparing") && o.quick) return quickPage(o);
    if (o.status === "awaiting_payment" || o.status === "expired") {
      if (o.look && !justPaid()) return firstResult(o);
      if (justPaid()) return '<section class="lr-step">' + head + '<h2>' + E("Checking your payment") + '</h2><div class="lr-quickwait" role="status"><span class="lr-pulse" aria-hidden="true"></span><p>' + E("This takes a few seconds. The page goes on by itself.") + '</p></div></section>';
      // "Nothing was charged" is said only when PayMongo itself answered so.
      var expired = o.status === "expired", back = routeNow.params.get("from") === "pay";
      return '<section class="lr-step">' + head + '<h2>' + E(back ? "Your payment did not reach us" : expired ? "This order was not paid in time" : "Waiting for your payment") + '</h2>' +
        '<p>' + E(!o.pay_asked && (back || expired) ? "If your money was taken, do not pay again. This page checks every minute." : back || expired ? "Nothing was charged. You can still pay now and we start the report." : "Your order is saved for one hour. Pay now to start the report.") + '</p>' +
        '<div class="lr-cta"><button type="button" class="lr-btn lr-btn-primary" data-lr-payagain>' + E("Pay now") + '</button>' + (form.sent === o.order_no && form.pinOk ? '<a class="lr-btn lr-btn-quiet" href="#/location-report?step=6">' + E("Change my answers") + '</a>' : "") + '<p class="lr-status" data-lr-payagain-status role="alert"></p></div>' +
        (!o.pay_asked && (back || expired) ? "" : '<p class="lr-fine">' + E("If you already paid, this page updates by itself within a minute.") + '</p>') + linkBox() + '</section>';
    }
    if (o.status === "refunded") return '<section class="lr-step">' + head + (o.refund_state === "claim" && o.refund_link ?
      '<h2>' + E("Collect your refund") + '</h2><p>' + E("Choose the bank or e-wallet that gets your money. The link works for 3 days.") + '</p><div class="lr-cta"><a class="lr-btn lr-btn-primary" href="' + esc(o.refund_link) + '" target="_blank" rel="noopener">' + E("Choose where it goes") + '</a></div>' :
      '<h2>' + E("This order was refunded") + '</h2><p>' + E(o.refund_state === "failed" ? "The money did not arrive. The office sends it again." : o.refund_state === "done" ? "The money was sent to you." : "The payment goes back the way you paid. It can take a few days to arrive.") + '</p>') + '</section>';
    // Where it is, what is happening now, then when the checked one comes.
    return '<section class="lr-step lr-waiting">' + spotMap(o.lat, o.lon, { h: 190 }) + '<h1>' + E("We are preparing your report") + '</h1>' +
      '<p class="lr-where">' + ico("pin") + '<span>' + esc(placeLabel(o.place || {}) || (o.place || {}).label || "") + '<small>' + E("Your order {no}", { no: o.order_no }) + '</small></span></p>' + lateBox(o) +
      (o.quick_coming ? '<div class="lr-quickwait" role="status"><span class="lr-pulse" aria-hidden="true"></span><p><b>' + E("Your quick report is being made.") + '</b> ' + E("It usually takes about 5 minutes. This page shows it by itself.") + '</p></div>' : o.quick_missed && !o.refund_asked ? '<p class="lr-note">' + E("The quick report could not be made by itself for this spot. A person prepares your report.") + '</p>' : "") + statusLine(o) +
      (o.ready_by && !o.late ? '<p class="lr-eta">' + ico("clock") + '<span>' + E(o.quick_coming ? "The report checked by a person will be ready by {time}." : "Your report will be ready by {time}.", { time: manilaTime(o.ready_by) }) + '</span></p>' : "") +
      linkBox(o) + (o.can_add_facts && !o.refund_asked ? waitForm(o) : "") + '</section>';
  }

  /* "See first": the customer's own first result before any payment. Only the teaser comes from the server (the score,
   * two answers, how the rest came out); everything else of the report opens with the payment. The answers are the
   * report's own words, in English like the report. */
  function firstResult(o) {
    var L = o.look || {}, t = L.teaser || {}, back = routeNow.params.get("from") === "pay", price = peso(o.price_centavos), lighter = t.tier === "lighter" || (o.place || {}).report === "lighter";
    var TONE = { good: "lr-good", careful: "lr-careful", problem: "lr-problem", check: "lr-check-you" }, MARK = { good: "check", careful: "flag", problem: "cross", check: "search" }, SAY = { good: "Good", careful: "Careful", problem: "Problem", check: "You check" }, order4 = ["good", "careful", "problem", "check"];
    var c = t.counts || null, score = Number(t.score), tone = score >= 70 ? "good" : score >= 50 ? "careful" : "problem";
    var words = function (k, n) { return n + " " + (k === "good" ? "good" : k === "careful" ? "to be careful with" : k === "problem" ? (n === 1 ? "problem" : "problems") : "for you to check"); };
    var top = L.state !== "ready" ? "" :
      '<div class="lr-first-top lr-is-' + (t.score == null ? "light" : tone) + '">' +
      (t.score != null ? '<div class="lr-score-total lr-first-dial" data-lr-in role="img" aria-label="' + esc(score) + ' ' + E("out of 100") + '"><svg class="lr-dial" viewBox="0 0 120 120" aria-hidden="true"><path class="lr-dial-track" pathLength="100" d="M26.1 93.9A48 48 0 1 1 93.9 93.9"/><path class="lr-dial-fill" pathLength="100" d="M26.1 93.9A48 48 0 1 1 93.9 93.9" style="stroke-dashoffset:' + (100 - score) + '"/></svg><b data-lr-count="' + esc(score) + '">' + esc(score) + '</b><span>' + E("out of 100") + '</span></div>'
        : t.people_1km ? '<div class="lr-score-total lr-people-total lr-first-dial" data-lr-in><b data-lr-count="' + esc(t.people_1km) + '" data-lr-fmt="near">' + esc(near(t.people_1km)) + '</b><span>' + E("people within 1 km") + '</span></div>' : "") +
      '<div class="lr-first-sum">' + (t.lead ? '<h2>' + esc(t.lead) + '</h2>' : "") +
      '<p class="lr-fine">' + (t.idea ? E("Your idea: {idea}", { idea: t.idea }) : t.mode === "best" && c ? E("Answered for the business the figures back most at this spot.") : "") + '</p>' +
      (c ? '<div class="lr-tally" data-lr-in aria-hidden="true">' + order4.map(function (k) { return new Array((c[k] || 0) + 1).join('<i class="' + TONE[k] + '"></i>'); }).join("") + '</div><ul class="lr-tally-key">' + order4.filter(function (k) { return c[k]; }).map(function (k) { return '<li class="' + TONE[k] + '">' + ico(MARK[k]) + esc(words(k, c[k])) + '</li>'; }).join("") + '</ul>' : "") +
      (lighter && t.groups ? '<p>' + E("Enough people for {a} kinds of business, on the low side for {b}, too few for {c}.", { a: t.groups.enough, b: t.groups.low, c: t.groups.few }) + '</p>' : "") + '</div></div>' +
      '<p class="lr-fine lr-first-what">' + E("A first count by computer from the map. A person has not checked it yet.") + (lang() === "fil" ? ' ' + E("The report itself is in English.") : "") + '</p>' +
      ((t.open || []).length + (t.locked || []).length ? '<ol class="lr-lines lr-first-lines">' +
        (t.open || []).map(function (x) { return '<li class="lr-first-open ' + (TONE[x.level] || "") + '">' + ico(MARK[x.level] || "check") + '<span><b>' + esc(x.q) + '</b><small><em>' + esc(SAY[x.level] || "") + '.</em> ' + esc(x.a) + '</small></span></li>'; }).join("") +
        (t.locked || []).map(function (x) { return '<li class="lr-first-lock">' + ico("lock") + '<span><b>' + esc(x.q) + '</b></span><span class="lr-sr">' + E("Locked") + '</span></li>'; }).join("") + '</ol>' +
        ((t.locked || []).length ? '<p class="lr-fine">' + E("{n} more answers open with the full report.", { n: t.locked.length }) + (t.mode === "best" && t.ranked > 1 ? ' ' + E("{n} kinds of business were compared for this spot. Their names are in the full report.", { n: t.ranked }) : "") + '</p>' : "") : "");
    var wait = L.state === "coming" ? '<div class="lr-quickwait" role="status"><span class="lr-pulse" aria-hidden="true"></span><p><b>' + E("We are counting your spot.") + '</b> ' + E("It usually takes about 5 minutes. This page shows it by itself.") + '</p></div>'
      : L.state === "late" ? '<p class="lr-note" role="status">' + E("The count is taking longer than usual. This page shows it when it is ready.") + '</p>'
      : L.state === "none" ? '<p class="lr-note" role="status">' + E("The computer could not count this spot by itself. If you order, a person prepares your report.") + '</p>' : "";
    var gets = ["All eleven answers, each with its proof", lighter ? "A count sheet to check the shops on foot" : "Competitors counted and shown on a map", "The kinds of business that fit this spot, compared", "Start-up calculator with your own figures", "PDF and spreadsheet to keep", "A person checks it before it is final"];
    return '<section class="lr-step lr-first">' + spotMap(o.lat, o.lon, { h: 150 }) + '<h1>' + E("Your free first result") + '</h1>' +
      '<p class="lr-where">' + ico("pin") + '<span>' + esc(placeLabel(o.place || {}) || (o.place || {}).label || "") + '<small>' + E("Your order {no}", { no: o.order_no }) + '</small></span></p>' + wait + top +
      '<h2>' + E("In the full report") + '</h2><ul class="lr-promises">' + gets.map(function (x) { return '<li>' + ico("check") + '<span>' + E(x) + '</span></li>'; }).join("") + '</ul>' +
      (back ? '<p class="lr-note">' + E(o.pay_asked ? "Nothing was charged. You can still pay now and we start the report." : "If your money was taken, do not pay again. This page checks every minute.") + '</p>' : "") +
      // The way to the full report stays in reach at the bottom of a phone, as the pay button does on the form.
      dock(0, '<button type="button" class="lr-btn lr-btn-primary" data-lr-payagain>' + E("Open the full report, {price}", { price: price }) + '</button><p class="lr-status" data-lr-payagain-status role="alert"></p>', ico("lock") + '<p>' + E("Secure payment on PayMongo") + '</p>') +
      '<p class="lr-fine">' + E(lighter ? "Full refund if no report can be made for this spot or the report is late." : "Full refund if the data is too thin or the report is late.") + ' ' + E("No refund once a good report is delivered.") + '</p>' +
      '<p class="lr-fine">' + E("This is a data report. It is not an appraisal, a feasibility study or legal advice, and it does not promise income.") + '</p>' +
      (form.sent === o.order_no && form.pinOk ? '<p><a class="lr-btn lr-btn-quiet" href="#/location-report?step=6">' + E("Change my answers") + '</a></p>' : "") + linkBox(o) + '</section>';
  }

  /* The quick report: the same page as the checked one, under a notice that says what it is. */
  function quickPage(o) {
    var notes = ((o.quick.about || {}).quick_notes || []).slice(0, 5);
    return lateBox(o) + (o.quick_again ? '<div class="lr-quickwait" role="status"><span class="lr-pulse" aria-hidden="true"></span><p><b>' + E("We are counting again.") + '</b> ' + E("It usually takes about 5 minutes. This page shows it by itself.") + '</p></div>' : "") +
      '<details class="lr-note lr-quick"><summary>' + ico("clock") + '<span><b>' + E("Quick report, not yet checked by a person.") + '</b> ' + (o.ready_by && !o.late ? E("The checked one replaces this by {time}.", { time: manilaTime(o.ready_by) }) : E("The checked one replaces this.")) + '</span></summary>' +
      '<p>' + E("Made automatically from the map a few minutes after you paid. A person has not checked it yet.") + ' ' + E("The checked report is the final one, and it may change the answer.") + '</p>' + statusLine(o) +
      (notes.length ? '<h3>' + E("What the quick report left out") + '</h3>' + list(notes) : "") + '</details>' +
      reportPage(o.quick, o, false, true) + shopForm(o, o.quick) +
      '<section class="lr-step lr-quick-after">' + linkBox(o) + (o.can_add_facts && !o.refund_asked ? waitForm(o) : "") + '</section>';
  }

  /* Which shops were left out or added, and how many of the rest may have closed. */
  function shopNotes(b) {
    var t = SHOPS ? SHOPS.lines(b) : [];
    return t.length ? '<p class="lr-fine lr-shopnote">' + t.map(esc).join(" ") + '</p>' : "";
  }
  /* The report: verdict first, then the proof, then what to do. `o` is absent for the sample. */
  function list(items, icon) { return items && items.length ? '<ul' + (icon ? ' class="lr-icolist"' : "") + '>' + items.map(function (s) { return '<li>' + (icon ? ico(icon) : "") + '<span>' + esc(s) + '</span></li>'; }).join("") + '</ul>' : ""; }
  /* The screen speaks plainly; the PDF keeps the exact terms and every figure. */
  var CALL = { go: "Good fit", test: "Try small first", not_backed: "Not a good fit here" };
  var PART = { People: "People nearby", Gap: "Few competitors", Access: "Easy to reach", Data: "How sure we are" };
  /* Names and section findings come from js/location_idea.js, which the PDF reads too, so the page
   * and the PDF never disagree. The site loads it before this file; if it is missing the page still
   * draws, with the names as the report holds them. */
  var REASON_ICON = { access: "road", rivals: "shop", people: "people", spending: "wallet" };
  function nice(name) { return IDEA ? IDEA.title(name) : String(name == null ? "" : name); }
  function groupName(g) { return IDEA ? IDEA.group(g) : String(g == null ? "" : g); }
  function findings(r) { return IDEA ? IDEA.heads(r) : { biz: "Businesses checked at this spot", people: "People and spending nearby", place: "The land around the spot", next: "What to do next" }; }
  /* Pesos in millions for a table column whose heading carries the unit. */
  function mil(n) { n = (Number(n) || 0) / 1e6; return n > 0 && n < 0.05 ? "under 0.1" : n.toFixed(1).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  /* The proof sits folded under its finding: the panels and the row of buttons open it. A wide screen has the
   * room to show the plan and the lot open; a phone shows their findings. */
  var FOLD_ICON = { yours: "wallet", land: "slope", biz: "rank", people: "people", demand: "search", drivers: "building", traffic: "car", place: "slope", money: "wallet", economy: "signal", papers: "doc" };
  function fold(html) { return html.replace(/^<section class="lr-proof" id="lr-s-([\w-]+)"><h2>([\s\S]*?)<\/h2>([\s\S]*)<\/section>$/, function (all, id, head, body) { return '<details class="lr-proof lr-fold" id="lr-s-' + id + '"><summary>' + ico(FOLD_ICON[id] || "doc") + '<h2>' + head + '</h2></summary>' + body + '</details>'; }); }
  /* Opens a section with everything it sits in, and says how the button that opens all of them stands. */
  function unfold(el) { for (; el && el !== root; el = el.parentNode) if (el.tagName === "DETAILS") el.open = true; }
  function reportPage(r, o, plain, quick) {
    if (!IDEA) loadIdea();
    var H = findings(r), S = scenes(), no = (r.about || {}).order_no || "", lot = lotOf(o || example(r)), own = !!o;
    var v = r.verdict || {}, a = r.about || {}, p = r.place || {}, loc = r.location || {}, ch = r.checks || {}, people = r.people || {};
    var rc = people.roof_check, ringsRows = (people.rings || []);
    var r1 = ringsRows.filter(function (x) { return x.km === 1; })[0], r05 = ringsRows.filter(function (x) { return x.km === 0.5; })[0], W = window.ESREALTY_LR_WAY, reach = function (km) { return W ? W.reach(km) : km + " km"; };
    // The people within 1 km as the answer counts them: the middle of the population map and the roofs where the two differ.
    var near1 = W && W.within(r, 1) != null ? W.two(W.within(r, 1)) : r1 ? r1.mid : 0;
    var conf = { high: ["We are very sure", 3], medium: ["We are fairly sure", 2], low: ["We are less sure", 1] }[v.confidence] || ["", 0];
    // The lighter report, for a spot outside the sure areas: sorted by people alone, with no score (quick_report.js).
    var lighter = a.tier === "lighter", groups = v.groups || {}, levelOf = function (b) { var e = W && W.enough(r, b); return e ? e.level : null; }, LEVEL = ["Too few people", "People on the low side", "Enough people"];
    var score = Math.max(0, Math.min(100, Number(v.score) || 0)), grade = score >= 70 ? "Strong location" : score >= 50 ? "Fair location" : "Weak location", tone = score >= 70 ? "good" : score >= 50 ? "careful" : "problem";
    var pct = function (n, d) { return d > 0 ? 100 * n / d : 0; };
    var biz = (r.businesses || []).map(function (b, i) {
      var share = b.share_needed_low != null && b.share_needed_high != null ? b.share_needed_low + "% to " + b.share_needed_high + "%" : "";
      var here = Number(b.here) || 0, usual = Number(b.usual) || 0;
      var gap = lighter && levelOf(b) != null ? [["many", "same", "few"][levelOf(b)], levelOf(b) === 2 ? "check" : "", LEVEL[levelOf(b)]] : b.unsure && !here ? ["same", "", "None on our map"] : here === 0 ? ["none", "check", "None nearby"] : here < usual ? ["few", "check", "Fewer than usual"] : here > Math.max(usual, Number(b.usual_high) || 0) ? ["many", "", "More than usual"] : ["same", "", "About usual"];
      var usually = b.usual_low != null && b.usual_high != null ? (b.usual_low === b.usual_high ? String(b.usual_high) : b.usual_low + " to " + b.usual_high) : "about " + b.usual;
      var more = (b.note ? '<p>' + esc(b.note) + '</p>' : "") +
        (b.rivals && b.rivals.length === 1 && !b.here ? '<p class="lr-fine">Nearest one: ' + esc(b.rivals[0].name) + ', ' + esc(reach(b.rivals[0].km)) + ' away.</p>' :
        b.rivals && b.rivals.length ? '<h4>Nearest competitors (' + b.rivals.length + ')</h4><ul class="lr-rivals">' + b.rivals.map(function (x) { return '<li>' + esc(x.name) + ' <small>' + esc(reach(x.km)) + (x.rating ? ", rated " + esc(x.rating) + (x.reviews ? " from " + esc(num(x.reviews)) + " reviews" : "") : "") + (SHOPS && SHOPS.tag(x) ? ", " + esc(SHOPS.tag(x)) : "") + '</small></li>'; }).join("") + '</ul>' : "") + shopNotes(b) +
        (b.kind ? '<p class="lr-fine">Best place for it: ' + esc(b.kind) + '.</p>' : "") +
        (b.cost_notes && b.cost_notes.length ? '<h4>Costs we assumed</h4><ul class="lr-rivals">' + b.cost_notes.map(function (x) { return '<li>' + esc(x.label) + ': ' + esc(x.value) + (x.source ? ' <small>' + esc(x.source) + '</small>' : "") + '</li>'; }).join("") + '</ul>' : "");
      return '<li class="lr-biz' + (i === 0 ? " lr-biz-top" : "") + '" data-lr-in><div class="lr-biz-head"><span class="lr-rank">' + (i + 1) + '</span><h3>' + ico(bizIcon(b.name)) + '<span>' + esc(nice(b.name)) + '</span></h3><span class="lr-gap lr-gap-' + gap[0] + '">' + (gap[1] ? ico(gap[1]) : "") + gap[2] + '</span></div>' +
        '<ul class="lr-facts-row"><li>' + ico("shop") + '<span>' + (lighter && b.likely != null ? 'About <b>' + esc(num(b.likely)) + '</b> ' + (b.likely === 1 ? "is" : "are") + ' likely within ' + esc(reach(b.radius_km)) + '. Maps miss most of them, so count on foot.' : b.loose ? (here ? '<b>' + esc(num(here)) + '</b> on our map' : "None on our map") + ' within ' + esc(reach(b.radius_km)) + '. Not compared here, so count on foot.' : (b.unsure && !here ? "None on our map" : '<b>' + esc(num(here)) + '</b> ' + (here === 1 ? "competitor" : "competitors")) + ' within ' + esc(reach(b.radius_km)) + '. Similar places usually have ' + esc(usually) + '.') + '</span></li>' +
        (b.people_typical && W && W.enough(r, b) ? '<li>' + ico("people") + '<span>About <b>' + esc(num(W.two(W.enough(r, b).people))) + '</b> people live within ' + esc(reach(b.radius_km)) + '. ' + (b.likely != null ? "The country has one for every " + esc(num(b.people_typical)) + " people." : "Shops of this kind usually have about " + esc(num(b.people_typical)) + " around them.") + '</span></li>' : "") +
        (b.spending_month ? '<li>' + ico("wallet") + '<span><b>' + esc(pesos(b.spending_month)) + '</b> spent on this each month by families nearby.</span></li>' : "") +
        (share ? '<li>' + ico("rank") + '<span>You would need <b>' + esc(share) + '</b> of that spending.</span></li>' : "") +
        (b.searches_month != null ? '<li>' + ico("people") + '<span><b>' + esc(num(b.searches_month)) + '</b> online searches a month' + (b.search_area ? " (" + esc(b.search_area) + ")" : "") + '.</span></li>' : "") + '</ul>' +
        (more ? '<details' + (i === 0 ? " open" : "") + '><summary>Why</summary>' + more + '</details>' : "") + '</li>';
    });
    var bizTop = biz.slice(0, 3).join(""), bizRest = biz.slice(3).join("");
    /* One table to compare every business checked: items in rows, measures in columns, the unit in
     * the heading, numbers to the right. Four columns, so it fits a phone. */
    var compare = (r.businesses || []).length ? '<table class="lr-table lr-cmp"><caption>How each business compares at this spot, best first</caption><thead><tr><th scope="col">Business</th><th scope="col">Here</th><th scope="col">Usual</th><th scope="col">Spent<small>\u20b1M a month</small></th></tr></thead><tbody>' +
      r.businesses.map(function (b, i) {
        var here = Number(b.here) || 0, usual = b.usual_low != null && b.usual_high != null ? (b.usual_low === b.usual_high ? String(b.usual_high) : b.usual_low + " to " + b.usual_high) : String(b.usual);
        return '<tr' + (i === 0 ? ' class="lr-cmp-top"' : "") + '><th scope="row"><div class="lr-cmp-name"><span class="lr-cmp-rank">' + (i + 1) + '</span><span>' + esc(nice(b.name)) + '<small>' + (b.asked ? "your idea, " : "") + 'within ' + esc(reach(b.radius_km)) + '</small></span></div></th><td>' + esc(num(here)) + (b.unsure && !here ? '<small>on our map</small>' : "") + '</td><td>' + esc(usual) + '</td><td>' + (b.spending_month ? esc(mil(b.spending_month)) : "\u2013") + '</td></tr>';
      }).join("") + '</tbody></table><p class="lr-src">Here: businesses of this kind on the map. Usual: the range in similar places. Spent: what families in reach spend on it each month, in millions of pesos.</p>' : "";
    if (lighter) {
      var chips = function (head, names, tone) { return names && names.length ? '<div class="lr-group-row lr-group-' + tone + '"><h3>' + head + ' <span>' + names.length + '</span></h3><ul class="lr-chips">' + names.map(function (x) { return '<li>' + esc(nice(x)) + '</li>'; }).join("") + '</ul></div>' : ""; };
      var FROM = { list: "licence list", likely: "likely", map: "on our map", none: "on our map" };
      var sheet = (r.count_sheet || []).length ? '<h3>Count sheet</h3><p class="lr-fine">Walk the distance shown from the lot and count the shops of each kind that are open. Enough people and few shops is the sign to look for. The sheet is in the PDF too, to print.</p><table class="lr-table lr-cmp lr-sheet"><caption>What to count on foot, the kinds with the most people to spare first</caption><thead><tr><th scope="col">Business</th><th scope="col">People<small>here / usual</small></th><th scope="col">Known</th><th scope="col">Your count</th></tr></thead><tbody>' +
        r.count_sheet.map(function (x) { return '<tr><th scope="row"><div class="lr-cmp-name"><span>' + esc(nice(x.name)) + '<small>walk ' + esc(reach(x.radius_km)) + (x.level === 1 ? ", people on the low side" : "") + '</small></span></div></th><td>' + esc(num(x.people_here)) + '<small>usual ' + esc(num(x.people_typical)) + '</small></td><td>' + esc(num(x.from === "likely" ? x.likely : x.here)) + '<small>' + FROM[x.from] + '</small></td><td><input type="number" inputmode="numeric" min="0" max="999" aria-label="Your count: ' + esc(nice(x.name)) + '"></td></tr>'; }).join("") +
        '</tbody></table><p class="lr-src">People: those living within the walk, against the number a shop of this kind usually has around it in places like this. Known: shops on a government licence list, the likely number, or those our map holds. Our map misses shops here.</p>' : "";
      compare = '<div class="lr-groups">' + chips("Enough people", groups.enough, "ok") + chips("People on the low side", groups.low, "mid") + chips("Too few people", groups.few, "no") + '</div>' + sheet;
    }
    var spend = (people.spending || []).slice().sort(function (x, y) { return y.km1 - x.km1; }), spendTop = spend.length ? spend[0].km1 : 1;
    var cover = (loc.land_cover || []).slice().sort(function (x, y) { return y.pct_1km - x.pct_1km; });
    var sl = Number(loc.slope_pct);
    var tiles = [loc.slope_pct != null ? ["slope", sl < 3 ? "Flat" : sl < 8 ? "Gentle slope" : sl < 18 ? "Sloping" : "Steep", "the ground nearby"] : null,
      loc.buildings_1km != null ? ["building", num(loc.buildings_1km), "buildings within 1 km"] : null, !r.access && (loc.roads || []).length ? ["road", num(loc.roads[0].m) + " m", "to the nearest road"] : null].filter(Boolean);
    var parts = S ? { cover: S.cover(r), see: S.see(r, no, own), way: S.way(r, no, lot), yours: S.yours(r, no, lot), land: S.land(r, no, lot), map: S.map(r, no), demand: S.demand(r, no, lot), traffic: S.traffic(r, no, own), money: S.money(r, no, lot), change: S.whatIf(r), brief: S.brief(r, no, lot, (o || example(r) || {}).goal || {}), drivers: S.drivers(r, no), economy: S.economy(r), papers: S.papers(r, no, lot), plan: plain ? "" : S.plan(r, no, lot) } : { cover: "", see: "", way: "", yours: "", land: "", map: "", demand: "", traffic: "", money: "", change: "", brief: "", drivers: "", economy: "", papers: "" };
    var jump = [["see", "Location", parts.see], ["way", "Getting there", parts.way], ["yours", "Your plan", parts.yours], ["land", PLACE && PLACE.of(lot).inside ? "Your space" : "Your lot", parts.land], ["biz", "Businesses", 1], ["map", "Competitors", parts.map], ["people", "People", 1], ["demand", "Demand", parts.demand], ["drivers", "Big places", parts.drivers], ["traffic", "Traffic", parts.traffic], ["place", "The ground", 1], ["money", "Money and risk", parts.money], ["economy", "Economy", parts.economy], ["papers", "Papers", parts.papers], ["next", "Next steps", 1]].filter(function (j) { return j[2]; });
    // The answer, what to do and the calculator stand open. Everything that proves them waits behind one button.
    var tight = !!parts.brief && !plain;
    // The files, or the way to order one like it, stay in reach at the bottom of the screen.
    var actions = plain ? "" : o ? dock(0, '<button type="button" class="lr-btn lr-btn-primary" data-lr-pdf>' + ico("download") + E("Download PDF") + '</button><button type="button" class="lr-btn lr-btn-quiet" data-lr-xlsx aria-label="' + E("Download spreadsheet") + '">' + E("Spreadsheet") + '</button><p class="lr-status" data-lr-dl-status role="status">' + (inApp() ? E("Inside Facebook or Messenger a file may not save. Open this page in Chrome or Safari.") : "") + '</p>')
      : dock(0, '<a class="lr-btn lr-btn-primary" href="#/location-report">' + E("Order a report") + '</a>', '<p>' + E("Get one for your lot.") + '</p>');
    var after = o && !quick ? '<section class="lr-after"><h2>' + E("Talk to a SEA ESTATES broker") + '</h2><p>' + E("A broker can walk the lot with you and check the papers.") + '</p><div class="lr-cta"><button type="button" class="lr-btn lr-btn-primary" data-lr-broker>' + E("Talk to a SEA ESTATES broker") + '</button><p class="lr-status" data-lr-broker-status role="status"></p></div>' +
      '<div class="lr-rate" data-lr-rate><p>' + E("Was this report useful?") + '</p><div role="group" aria-label="' + E("Was this report useful?") + '">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" data-lr-star="' + n + '" aria-label="' + n + ' of 5" aria-pressed="' + (o.rating === n ? "true" : "false") + '"' + (o.rating >= n ? ' class="on"' : "") + '>' + ico("star") + '</button>'; }).join("") + '</div><p class="lr-status" data-lr-rate-status role="status">' + (o.rating ? E("Thank you.") : "") + '</p></div>' +
      '<details class="lr-tell"><summary>' + E("Report a wrong detail") + '</summary><form data-lr-say="wrong"><textarea name="text" maxlength="600" rows="3" aria-label="' + E("Report a wrong detail") + '"></textarea><button type="submit" class="lr-btn lr-btn-quiet">' + E("Send") + '</button><p class="lr-status" role="status"></p></form></details>' +
      (o.question_asked ? "" : '<details class="lr-tell"><summary>' + E("Ask one follow-up question") + '</summary><form data-lr-say="question"><textarea name="text" maxlength="600" rows="3" aria-label="' + E("Ask one follow-up question") + '"></textarea><button type="submit" class="lr-btn lr-btn-quiet">' + E("Send") + '</button><p class="lr-status" role="status"></p></form></details>') + '</section>' : "";
    /* The answer stands alone at the top. Why it came out so (the idea's own check, the three reasons, the
     * score) is one tap away; without the eleven questions it stays open. */
    var why = '<details class="lr-why"' + (parts.brief ? "" : " open") + '><summary>' + (lighter ? "Why this answer" : "Why this score") + '</summary>' + ((v.ideas || []).length ? '<div class="lr-idea-calls"><h2>' + (o || plain ? "Your idea, checked" : "The customer\u2019s idea, checked") + '</h2>' + v.ideas.map(function (d) { return '<div class="lr-idea lr-idea-' + esc(d.call) + '"><h3>' + esc(d.name) + ' <span>' + ico(d.call === "go" ? "check" : d.call === "test" ? "flag" : "cross") + esc(CALL[d.call] || "") + '</span></h3><p>' + esc(d.why) + '</p><p class="lr-fine"><b>What would change this:</b> ' + esc(d.would_change) + '</p></div>'; }).join("") + '</div>' : "") +
      '<ol class="lr-reasons" data-lr-in>' + (v.reasons || []).map(function (x) { var t = REASON_ICON[x.topic]; return '<li' + (t ? ' class="lr-reason-fact"' : "") + '>' + ico(t || "check") + '<span>' + esc(x.text) + '</span></li>'; }).join("") + '</ol>' +
      (lighter ? "" : '<div class="lr-score" data-lr-in><ul>' + (v.score_parts || []).map(function (s) { return '<li aria-label="' + esc(PART[s.name] || s.name) + ': ' + esc(s.points) + ' of ' + esc(s.max) + '"><span>' + esc(PART[s.name] || s.name) + '</span>' + bar(pct(s.points, s.max || 1)) + '<span><b>' + esc(s.points) + '</b> of ' + esc(s.max) + '</span></li>'; }).join("") + '</ul></div>') +
      (v.confidence_why ? '<p class="lr-fine">' + esc(conf[0]) + '. ' + esc(v.confidence_why) + '</p>' : "") + '</details>';
    return '<article class="lr-report' + (plain ? " lr-report-plain" : "") + '">' + (o || plain ? "" : '<details class="lr-note lr-note-sample"><summary><span><b>' + E("Sample report") + '</b> ' + E("Real map, made-up lot") + '</span></summary><p>' + esc(a.sample_note || "") + '</p></details>') +
      '<header class="lr-verdict lr-is-' + (lighter ? "light" : tone) + (parts.cover ? "" : " lr-nocover") + '" id="lr-s-verdict">' + parts.cover + '<div class="lr-top">' +
      // A lighter report has no score: the people within 1 km stand where the dial would be.
      (lighter ? '<div class="lr-score-total lr-people-total" data-lr-in role="img" aria-label="About ' + esc(num(near1)) + ' people live within 1 km"><b>' + esc(num(near1)) + '</b><span>people within 1 km</span></div>' :
      '<div class="lr-score-total" data-lr-in role="img" aria-label="Score ' + esc(score) + ' out of 100">' +
      '<svg class="lr-dial" viewBox="0 0 120 120" aria-hidden="true"><path class="lr-dial-track" pathLength="100" d="M26.1 93.9A48 48 0 1 1 93.9 93.9"/><path class="lr-dial-fill" pathLength="100" d="M26.1 93.9A48 48 0 1 1 93.9 93.9" style="stroke-dashoffset:' + (100 - score) + '"/></svg>' +
      '<b data-lr-count="' + esc(score) + '">' + esc(v.score) + '</b><span>out of 100</span></div>') +
      '<div class="lr-top-text"><p class="lr-where">' + ico("pin") + '<span>' + esc(placeLabel(p)) + '</span></p><h1>' + esc(v.sentence || "") + '</h1>' +
      '<p class="lr-pills"><span class="lr-conf lr-grade"><b>' + (lighter ? "Lighter report" : grade) + '</b></span><span class="lr-conf lr-conf-' + esc(v.confidence) + '">' + dots(conf[1]) + '<b>' + esc(conf[0]) + '</b></span></p>' + why + '</div></div></header>' + parts.brief + (parts.plan || "") +
      (tight ? '<details class="lr-all"><summary><i aria-hidden="true">' + ico("search") + '</i><span><b>' + E("See all the details") + '</b><small>' + E("Maps, people, shops nearby, roads, costs and papers") + '</small></span></summary>' : "") + '<div class="lr-body"><nav class="lr-jump" aria-label="Report sections">' + jump.map(function (j) { return '<button type="button" data-lr-jump="lr-s-' + j[0] + '">' + j[1] + '</button>'; }).join("") + '</nav><div class="lr-main">' + parts.see + parts.way + (tight ? "" : parts.yours + parts.land) + (parts.brief ? '<div class="lr-folds-head"><h2>More proof</h2><button type="button" class="lr-link" data-lr-openall aria-expanded="false">Open every section</button></div>' : "") + [tight ? parts.yours : "", tight ? parts.land : "",
      '<section class="lr-proof" id="lr-s-biz"><h2>' + esc(H.biz) + '</h2><p class="lr-fine">' + (lighter ? "This lighter report sorts micro businesses, the kind run by up to nine people, by the people who live within a walk of the spot. It does not compare the shops nearby. Count them on foot with the sheet below." : "This report ranks micro businesses, the kind run by up to nine people. Customers are counted within 1 km or less, because they walk. A business ranks high when enough people live within a walk of it and few like it are there.") + '</p>' + compare + parts.map + (own && googleList() && (r.businesses || []).length ? googleList().box(!!o.google_key, !!SHOPS && SHOPS.thin(r), lighter) : "") +
      '<h3>' + (lighter ? "The first " : "Why the top ") + (biz.length >= 3 ? "three" : biz.length === 2 ? "two" : "one") + (lighter ? " by people" : "") + '</h3><ol class="lr-bizlist">' + bizTop + '</ol>' +
      (bizRest ? '<details class="lr-morebiz"><summary>Show ' + (biz.length - 3) + ' more businesses</summary><ol class="lr-bizlist" start="4">' + bizRest + '</ol></details>' : "") + '</section>',
      '<section class="lr-proof" id="lr-s-people"><h2>' + esc(H.people) + '</h2><div class="lr-snap">' + (r05 && r1 ? '<figure class="lr-hero">' + rings(r05.mid, r1.mid) + '<figcaption>People living within 500 m and 1 km</figcaption></figure>' : "") +
      (rc ? '<div class="lr-tile" data-lr-in>' + ico("home") + '<b data-lr-count="' + Math.round(rc.roofs) + '">' + esc(num(rc.roofs)) + '</b><span>houses within 1 km</span></div>' : "") + '</div>' +
      '<details><summary>See all the numbers</summary>' +
      (rc ? '<div class="lr-pair"><span>People, counted by houses</span>' + bar(pct(rc.people_from_roofs, Math.max(rc.people_from_roofs, rc.people_on_map))) + '<b>' + esc(num(rc.people_from_roofs)) + '</b><span>People, on the population map</span>' + bar(pct(rc.people_on_map, Math.max(rc.people_from_roofs, rc.people_on_map)), true) + '<b>' + esc(num(rc.people_on_map)) + '</b></div>' + (rc.note ? '<p class="lr-fine">' + esc(rc.note) + '</p>' : "") : "") +
      '<table class="lr-table"><caption>People living near the spot</caption><thead><tr><th scope="col">Within</th><th scope="col">Low</th><th scope="col">Likely</th><th scope="col">High</th></tr></thead><tbody>' + ringsRows.map(function (x) { return '<tr><th scope="row">' + esc(reach(x.km)) + '</th><td>' + esc(num(x.low)) + '</td><td>' + esc(num(x.mid)) + '</td><td>' + esc(num(x.high)) + '</td></tr>'; }).join("") + '</tbody></table></details>' +
      (spend.length ? '<h3>What families within 1 km spend each month</h3><div class="lr-rows lr-rows-wide" data-lr-in>' + spend.slice(0, 5).map(function (x) { return '<span>' + esc(groupName(x.group)) + '</span>' + bar(pct(x.km1, spendTop)) + '<b>' + esc(pesos(x.km1)) + '</b>'; }).join("") + '</div>' +
      '<details><summary>See all ' + spend.length + '</summary><table class="lr-table"><caption>What families spend each month, in \u20b1 million, biggest first</caption><thead><tr><th scope="col">Spent on</th><th scope="col">Within 500 m</th><th scope="col">Within 1 km</th></tr></thead><tbody>' + spend.map(function (x) { return '<tr><th scope="row">' + esc(groupName(x.group)) + '</th><td>' + esc(mil(x.m500)) + '</td><td>' + esc(mil(x.km1)) + '</td></tr>'; }).join("") + '</tbody></table></details>' : "") + '</section>', parts.demand, parts.drivers, parts.traffic,
      '<section class="lr-proof" id="lr-s-place"><h2>' + esc(H.place) + '</h2>' +
      (tiles.length ? '<ul class="lr-tiles lr-tiles-3">' + tiles.map(function (t) { return '<li class="lr-tile">' + ico(t[0]) + '<b>' + esc(t[1]) + '</b><span>' + t[2] + '</span></li>'; }).join("") + '</ul>' : "") +
      (cover.length ? '<h3>What covers the land nearby</h3><div class="lr-rows" data-lr-in>' + cover.map(function (x) { return '<span>' + esc(groupName(x.name)) + '</span>' + bar(x.pct_1km) + '<b>' + esc(x.pct_1km) + '%</b>'; }).join("") + '</div>' : "") +
      ((loc.neighbours || []).length ? '<h3>What is beside it</h3><ul class="lr-near">' + loc.neighbours.map(function (x) { return '<li><span>' + esc(x.name) + (x.kind ? ' <small>' + esc(x.kind) + '</small>' : "") + '</span><b>' + esc(num(x.m)) + ' m ' + esc(x.side || "") + '</b></li>'; }).join("") + '</ul>' : "") + list(loc.notes) + parts.change + '</section>', parts.money, parts.economy, parts.papers].map(parts.brief ? fold : String).join("") +
      '<section class="lr-do" id="lr-s-next"><h2>What to do next</h2>' +
      (ch.next_step && !parts.brief ? '<div class="lr-nextstep">' + ico("flag") + '<div><h3>Your next step</h3><p>' + esc(ch.next_step) + '</p></div></div>' : "") +
      ((ch.visit_checklist || []).length ? '<h3>Site-visit checklist</h3><ul class="lr-checklist">' + ch.visit_checklist.map(function (s, i) { return '<li><label><input type="checkbox" data-lr-tick="' + i + '"><span>' + esc(s) + '</span></label></li>'; }).join("") + '</ul>' : "") +
      ((ch.avoid || []).length ? '<h3>What to avoid</h3>' + list(ch.avoid, "cross") : "") +
      ((ch.land_facts || []).length ? '<details><summary>Facts about the land</summary>' + list(ch.land_facts) + '</details>' : "") +
      '<h3>Limits of this report</h3><div class="lr-fine">' + list(ch.limits) + '</div></section>' + (tight ? '</div></div></details><p class="lr-fine lr-limit">' + E("Made from maps and public statistics. It is not an appraisal, a feasibility study or a promise of income.") + '</p><div class="lr-tail">' : "") + after +
      '<footer class="lr-foot"><p>Report ' + esc(a.order_no || "") + ', ' + (quick ? "quick version, not yet checked by a person" : 'version ' + esc(a.version || 1)) + ', made ' + esc(a.made_on || "") + '. Map release ' + esc(a.map_release || "") + (a.census_year ? ". Census " + esc(a.census_year) : "") + '.</p>' +
      ((a.sources || []).length ? '<details><summary>Where the figures come from</summary><ul class="lr-plain">' + a.sources.map(function (s) { return '<li>' + esc(s.name) + (s.date ? " (" + esc(s.date) + ")" : "") + '</li>'; }).join("") + '</ul></details>' : "") + '</footer></div>' + (tight ? "" : '</div>') + actions + '</article>';
  }
  /* ---------------- render and wire ---------------- */
  function inner() {
    var r = routeNow;
    if (r.path === "report") return ordersHome();
    if (r.path === "report/sample") return sample ? reportPage(sample, null) : '<section class="lr-step"><p class="lr-wait">' + E("Loading…") + '</p></section>';
    if (r.path.indexOf("report/") === 0) { var k = parseKey(r.path); return k ? statusPage(k) : ordersHome(); }
    var step = r.params.get("step") || "1";
    if (step === "quote") return quoteStep();
    if (step === "calculator") return stepCalculator();
    if (r.params.get("change")) return stepChange(r.params.get("change"));
    if (!(PLACE && LAND)) return '<section class="lr-step"><h1>' + E("Part of this page did not load") + '</h1><p class="lr-lede">' + E("Check your connection, then open the page again. Your answers are kept.") + '</p></section>';
    // Nobody lands on a step whose questions need the answers of the one before.
    if (Number(step) > 1 && (form.lat == null || !placeDone())) step = "1";
    if (Number(step) > 2 && !((form.lot.area || form.lot.floor_area) && form.lot.road)) step = "2";
    if (Number(step) > 3 && form.mode === "idea" && !form.ideas[0]) step = "3";
    if (Number(step) > 4 && !(form.pinOk && form.pinSaid)) step = "4";
    // The address says the step that is shown. If it still named the step that was asked for, the button that leads
    // there would change nothing.
    if (step !== (r.params.get("step") || "1")) { r.params.set("step", step); if (window.history && window.history.replaceState) window.history.replaceState(window.history.state, "", location.pathname + location.search + "#/location-report?" + r.params); }
    return step === "2" ? stepLot() : step === "3" ? stepGoal() : step === "4" ? stepPin() : step === "5" ? stepArea() : step === "6" ? stepPay() : stepPlace();
  }
  var lateDraw = false; // a redraw that waits until the name is typed or the list is left
  function redraw(now) {
    if (!root || !root.isConnected) return;
    // While somebody types a name or uses a list the page stays, with its keyboard; only the lists and the names change.
    if (!now && (typingName() || listInUse())) { lateDraw = true; paintArea(); loadNames(); paintFound(); return; }
    lateDraw = false;
    var hadMap = !!root.querySelector("#lr-map") && routeNow.path === "location-report" && (stepNow() === 4 || routeNow.params.get("change")) && map;
    if (hadMap) { paintPlace(); return; }
    // A late answer (settings, the data file) must not wipe what someone is typing.
    var st = capture();
    root.innerHTML = inner(); wire(); restore(st);
  }
  /* What someone has typed, the messages beside the fields and where the cursor is, so a redraw of
   * the same screen (by this page or by the site around it) can put them back. */
  function capture() {
    var focus = document.activeElement && root.contains(document.activeElement) ? document.activeElement : null;
    var find = root.querySelector("[data-lr-findin]"), st = { find: find ? find.value : "", finding: typingName(), typed: [], messages: [], open: Array.prototype.map.call(root.querySelectorAll("details"), function (d) { return d.open; }), list: focus ? listInUse() : "", focusKey: focus && focus.name ? focus.name + "|" + (focus.type === "radio" ? focus.value : "") : "" };
    root.querySelectorAll("input[name], textarea[name], select[name]").forEach(function (n) { st.typed.push([n.name, n.type, n.value, n.checked]); });
    root.querySelectorAll("[data-lr-err], [data-lr-idea-err]").forEach(function (n, i) { st.messages[i] = n.textContent; });
    return st;
  }
  function restore(st) {
    var folds = root.querySelectorAll("details");
    if (folds.length === st.open.length) folds.forEach(function (d, i) { d.open = st.open[i]; });
    st.typed.forEach(function (t) {
      root.querySelectorAll('[name="' + t[0] + '"]').forEach(function (n) {
        if (n.type !== t[1]) return;
        if (n.type === "radio") { if (n.value === t[2]) n.checked = t[3]; }
        else if (n.type === "checkbox") { if (n.value === t[2]) n.checked = t[3]; }
        else n.value = t[2];
      });
    });
    var ideasBox = root.querySelector("[data-lr-ideas]"), ideaMode = root.querySelector('[name="mode"][value="idea"]');
    if (ideasBox && ideaMode) ideasBox.hidden = !ideaMode.checked;
    var your = root.querySelector("[data-lr-your]"); if (your) paintAsks(your);
    root.querySelectorAll("[data-lr-err], [data-lr-idea-err]").forEach(function (n, i) { if (st.messages[i]) n.textContent = st.messages[i]; });
    var find = root.querySelector("[data-lr-findin]"); if (find && (st.find || st.finding)) { find.value = st.find; if (st.finding) find.focus({ preventScroll: true }); loadNames(); paintFound(); }
    var list = st.list && root.querySelector(st.list); if (list && !(window.matchMedia && window.matchMedia("(pointer: coarse)").matches)) list.focus({ preventScroll: true });
    if (st.focusKey) {
      var again = Array.prototype.filter.call(root.querySelectorAll('[name="' + st.focusKey.split("|")[0] + '"]'), function (n) { return n.type !== "radio" || n.value === st.focusKey.split("|")[1]; })[0];
      if (again) { try { again.focus({ preventScroll: true }); } catch (e) { /* older browsers */ } }
    }
  }
  /* Motion. Each screen plays once: marked blocks start in their "before" state only when motion is
   * allowed, and settle when they are first seen. A late redraw of the same screen shows them settled. */
  var seen = null, shopAt = null, animKey = "", kept = null, lastAt = "";
  function at(route) { return route ? route.path + "|" + (route.params.get("step") || "") : ""; }
  function calm() { return !window.IntersectionObserver || !window.requestAnimationFrame || !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function countUp(el) {
    var end = Number(el.getAttribute("data-lr-count")), fmt = el.getAttribute("data-lr-fmt") === "near" ? near : num, t0 = null;
    if (!isFinite(end) || end <= 0) return;
    function tick(t) {
      if (t0 == null) t0 = t;
      var k = Math.min(1, (t - t0) / 900);
      el.textContent = fmt(Math.round(end * (1 - Math.pow(1 - k, 3))));
      if (k < 1 && el.isConnected) window.requestAnimationFrame(tick);
    }
    el.textContent = fmt(0); window.requestAnimationFrame(tick);
  }
  function play(el) {
    el.classList.remove("lr-pre");
    if (el.hasAttribute("data-lr-count")) countUp(el);
    el.querySelectorAll("[data-lr-count]").forEach(countUp);
    if (el.hasAttribute("data-lrc-scene") && scenes()) { shopAt = Date.now(); scenes().open(el); }
  }
  function animate() {
    if (seen) { seen.disconnect(); seen = null; }
    var marks = root.querySelectorAll("[data-lr-in]");
    if (!marks.length) return;
    var key = routeNow.path + "|" + (routeNow.params.get("step") || "") + "|" + (order ? order.status + (order.quick ? "q" : "") + (order.look ? order.look.state : "") : "");
    // The shop of the calculator goes up in about a second and a half. A redraw in that time starts it once more, or it would stand there at once.
    var shop = root.querySelector("[data-lrc-scene]");
    if (key === animKey && shop && !calm() && (shopAt == null || Date.now() - shopAt < 1500)) { marks = [shop]; }
    else if (key === animKey || calm()) { animKey = key; return; }
    else shopAt = null;
    animKey = key;
    seen = new window.IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { seen.unobserve(en.target); play(en.target); } });
    }, { threshold: 0.15 });
    marks.forEach(function (m) { m.classList.add("lr-pre"); seen.observe(m); });
  }
  function wire() {
    var r = routeNow, step = r.params.get("step") || "1";
    if (r.path === "location-report") {
      loadConfig(); loadSnapshot(); loadAreas(); loadWide(); freshConfig();
      if (step !== "1") loadIdea();
      if (step === "5" || step === "6") { loadShops(); paintChecks(); }
      map = null;
      if (root.querySelector("#lr-map")) {
        mountMap();
        // Changing the pin of an order starts from where it is now.
        if (areas && swap && order && order.order_no === r.params.get("change") && form.lat == null && !form.place.province) setPin(order.lat, order.lon, false, "map");
      }
      // A slow connection may not have answered by now, so the road is looked up again before the customer pays.
      if (root.querySelector("[data-lr-waynote], [data-lr-way]") && !form.way) checkWay();
      if (step === "5" && !flash.hit && cellAt(form.lat, form.lon)) { flash.hit = true; call("POST", "/hit", { step: "snapshot" }).catch(function () {}); }
    }
    var lotForm = root.querySelector("[data-lr-lot]"); if (lotForm) foldAnswered(lotForm);
    paintChosen();
    animate();
    var sc = scenes(), open = sc && (r.path.indexOf("report/") === 0 || soloNow()) && openReport();
    if (open) { sc.bind(open); sc.watch(root); }
    if (googleList() && r.path.indexOf("report/") === 0) googleList().bind(root, (order && (order.report || order.quick)) || {}, order && order.google_key);
    var first = root.querySelector("h1");
    if (first && flash.focusNext) { first.setAttribute("tabindex", "-1"); try { first.focus({ preventScroll: true }); } catch (e) {} flash.focusNext = false; }
  }
  /* Marks the section being read in the row of sections, and keeps its button in view. */
  var spyWait = false;
  function spy() {
    spyWait = false;
    var nav = root && root.isConnected && root.querySelector(".lr-jump"); if (!nav) return;
    var line = nav.getBoundingClientRect(), side = line.height > 200, edge = (side ? Math.max(line.top, 90) : line.bottom) + 40, now = null, buttons = Array.prototype.slice.call(nav.children);
    // The buttons are in the order of the page. A section inside a closed one has no place on the screen.
    buttons.forEach(function (b) { var el = root.querySelector("#" + b.getAttribute("data-lr-jump")); if (el && !el.parentNode.closest("details:not([open])") && el.getBoundingClientRect().top <= edge) now = b; });
    if (now === nav.querySelector("[aria-current]")) return;
    buttons.forEach(function (b) { if (b === now) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    if (now && side) { if (nav.scrollHeight > nav.clientHeight) nav.scrollTo({ top: now.offsetTop - nav.offsetTop - (nav.clientHeight - now.offsetHeight) / 2, behavior: calm() ? "auto" : "smooth" }); }
    else if (now) nav.scrollTo({ left: now.offsetLeft - (nav.clientWidth - now.offsetWidth) / 2, behavior: calm() ? "auto" : "smooth" });
  }
  if (window.addEventListener) window.addEventListener("scroll", function () { if (!spyWait) { spyWait = true; window.requestAnimationFrame(spy); } }, { passive: true });
  function say(el, text, bad) { if (el) { el.className = "lr-status" + (bad ? " lr-err" : ""); el.textContent = text; } }

  function onSubmit(ev) {
    var f = ev.target;
    if (f.matches("[data-lr-search]")) { ev.preventDefault(); search(f.querySelector("input").value, root.querySelector("[data-lr-search-status]")); }
    else if (f.matches("[data-lr-goal]")) {
      ev.preventDefault(); readGoal(f);
      if (form.mode === "idea" && !form.ideas[0]) { var e = f.querySelector("[data-lr-idea-err]"); e.textContent = T("Choose the business."); f.querySelector('[name="idea1"]').focus(); return; }
      flash.focusNext = true; location.hash = "#/location-report?step=4";
    }
    else if (f.matches("[data-lr-your]")) {
      ev.preventDefault(); placeLive(f);
      if (form.lat == null) {
        var blankList = f.querySelector("[data-lr-area-" + (form.place.town ? "barangay" : form.place.province ? "town" : "province") + "]");
        if (blankList) { f.querySelector('[data-lr-err="place"]').textContent = T(areaNext()); aimAt(blankList); }
        return;
      }
      var miss = ["tenure", "use_now", "work"].filter(function (k) { return !form.lot[k]; })[0];
      if (miss) { f.querySelector('[data-lr-err="' + miss + '"]').textContent = T({ tenure: "Choose one. \u201cJust looking\u201d is fine.", use_now: "Choose what is there now.", work: "Choose one. \u201cNot sure yet\u201d is fine." }[miss]); f.querySelector('[name="' + miss + '"]').focus(); return; }
      form.lot = PLACE.clean(form.lot); saveForm(); flash.focusNext = true; location.hash = "#/location-report?step=2";
    }
    else if (f.matches("[data-lr-lot]")) {
      ev.preventDefault(); readLot(f);
      var N = sizeNames(), need = { road: T("Choose the road in front. \u201cI don\u2019t know\u201d is fine.") }; need[N[1]] = T("Choose the size. \u201cI don\u2019t know\u201d is fine.");
      var missing = [N[1], "road"].filter(function (k) { return !form.lot[k]; });
      Object.keys(need).forEach(function (k) { var el = f.querySelector('[data-lr-err="' + k + '"]'); if (el) el.textContent = form.lot[k] ? "" : need[k]; });
      var wrong = ["floor", "sqm", "old"].map(function (k) { return f.querySelector('[name="' + k + '"]'); }).filter(function (n) { return n && n.value.trim() && LAND && !LAND.readSize(n.value); })[0];
      if (wrong) { f.querySelector('[data-lr-err="' + wrong.name + '"]').textContent = T("Write it in sqm or hectares, for example 350 or 2 hectares."); var inFold = wrong.closest("details"); if (inFold) inFold.open = true; wrong.focus(); return; }
      if (missing.length) { var firstChip = f.querySelector('[name="' + missing[0] + '"]'); if (firstChip) firstChip.focus(); return; }
      flash.focusNext = true; location.hash = "#/location-report?step=3";
    }
    else if (f.matches("[data-lr-pay]")) { ev.preventDefault(); submitOrder(f); }
    else if (f.matches("[data-lr-addshop]")) {
      ev.preventDefault();
      var an = f.querySelector('[name="shopname"]'), ak = f.querySelector('[name="shopkind"]'), as = f.querySelector(".lr-status"), here = !!f.closest("[data-lr-shopform]");
      if (!/[a-z\u00f1]{2}/i.test(an.value)) { say(as, T("Type the name of the shop."), true); an.focus(); return; }
      if (!ak.value) { say(as, T("Choose what it sells."), true); ak.focus(); return; }
      var more = SHOPS.clean((here ? said : form.shops || []).concat({ name: an.value, state: "new", kind: ak.value }));
      an.value = "";
      if (here) { said = more; flash.shops = ""; paintShopForm(); } else { form.shops = more; saveForm(); paintShops(); }
      var next = root.querySelector('[name="shopname"]'); if (next) next.focus({ preventScroll: true });
    }
    else if (f.matches("[data-lr-quote]")) {
      ev.preventDefault();
      var d = new FormData(f), st = f.querySelector("[data-lr-quote-status]"), btn = f.querySelector("button[type=submit]");
      if (d.get("consent") !== "on") { say(st, T("Please agree to the privacy notice to continue."), true); return; }
      btn.disabled = true;
      call("POST", "/study-quote", { name: d.get("name"), phone: d.get("phone"), email: d.get("email"), area: d.get("area"), notes: d.get("notes"), consent: true, lat: form.lat, lon: form.lon, place: form.place, agent_slug: form.agent_slug || "" }, { "Idempotency-Key": uid() })
        .then(function (res) { f.reset(); say(st, T("Request saved. The office will call you. Reference {ref}.", { ref: res.ref })); }, function (err) { say(st, err.message, true); }).then(function () { btn.disabled = false; });
    }
    else if (f.matches("[data-lr-facts]")) {
      ev.preventDefault();
      var fd = new FormData(f), facts = {}, fs = f.querySelector("[data-lr-facts-status]");
      ["frontage", "beside", "costs", "other"].forEach(function (k) { var v = String(fd.get(k) || "").trim(); if (v) facts[k] = v; });
      call("POST", "/orders/" + order.order_no + "/facts", { facts: facts }, { "x-report-code": orderKey.split(".")[1] }).then(function () { say(fs, T("Saved")); order.facts = Object.assign({}, order.facts, facts); }, function (err) { say(fs, err.message, true); });
    }
    else if (f.matches("[data-lr-resend]")) {
      ev.preventDefault();
      var rd = new FormData(f), rs = f.querySelector("[data-lr-resend-status]");
      call("POST", "/resend", { order_no: String(rd.get("order_no") || "").trim().toUpperCase(), contact: String(rd.get("contact") || "").trim() })
        .then(function () { say(rs, T("If we find an order for this contact, the link is on its way.")); }, function (err) { say(rs, err.message, true); });
    }
    else if (f.matches("[data-lr-contact]")) {
      ev.preventDefault();
      var cd = new FormData(f), cst = f.querySelector(".lr-status"), to = { email: String(cd.get("email") || "").trim(), phone: String(cd.get("phone") || "").trim() };
      if (!to.email && !to.phone) { say(cst, T("Give an email or a mobile number. One is enough."), true); return; }
      call("POST", "/orders/" + order.order_no + "/contact", to, { "x-report-code": orderKey.split(".")[1] })
        .then(function (res) { order.sent_to = res.sent_to; redraw(); say(root.querySelector("[data-lr-contact] .lr-status"), T(res.sent ? "Saved. We sent your link there." : "Saved")); }, function (err) { say(cst, err.message, true); });
    }
    else if (f.matches("[data-lr-say]")) {
      ev.preventDefault();
      var kind = f.getAttribute("data-lr-say"), ss = f.querySelector(".lr-status"), text = String(new FormData(f).get("text") || "").trim();
      call("POST", "/orders/" + order.order_no + "/" + kind, { text: text }, { "x-report-code": orderKey.split(".")[1] })
        .then(function () { f.reset(); say(ss, T(kind === "wrong" ? "Sent. We will correct the report if the detail is wrong." : "Sent. We answer by the contact you gave.")); if (kind === "question") order.question_asked = true; }, function (err) { say(ss, err.message, true); });
    }
  }
  function onClick(ev) {
    // "See first": paying at once is its own small button. It is no submit button, so Enter in a field never pays.
    var now = ev.target.closest && ev.target.closest("[data-lr-paynow]"); if (now && now.form) { submitOrder(now.form, true); return; }
    var sc = scenes(), open = sc && openReport();
    if (open && root.contains(ev.target) && sc.click(ev.target, open)) { if (googleList()) googleList().follow(); return; }
    if (ev.target.matches("dialog.lr-sheet")) { ev.target.close(); return; } // a tap beside the sheet
    if (ev.target.closest(".lr-sheet a")) ev.target.closest("dialog").close();
    var t = ev.target.closest("[data-lr-reask],[data-lr-locate],[data-lr-toroad],[data-lr-pinhome],[data-lr-confirm],[data-lr-copy],[data-lr-payagain],[data-lr-pdf],[data-lr-xlsx],[data-lr-broker],[data-lr-star],[data-lr-jump],[data-lr-openall],[data-lr-pick],[data-lr-tell],[data-lr-drop],[data-lr-moreshops],[data-lr-sendshops],[data-lr-mail],[data-lr-mailok],[data-lr-again],[data-lr-retry],[data-lr-refund],[data-lr-foundat],[data-lr-rearea],[data-lr-sheetopen],[data-lr-sheetclose],[data-lr-restart]");
    if (!t || !root.contains(t)) return;
    var code = orderKey.split(".")[1];
    var inOrder = !!t.closest("[data-lr-shopform]");
    if (t.hasAttribute("data-lr-retry")) { t.disabled = true; retryNow(); }
    else if (t.hasAttribute("data-lr-foundat")) takeFound(Number(t.getAttribute("data-lr-foundat")));
    else if (t.hasAttribute("data-lr-rearea")) { areaOpen = true; paintChosen(); var first = root.querySelector("[data-lr-findin], [data-lr-area-province]"); aimAt(first); }
    else if (t.hasAttribute("data-lr-sheetopen")) openSheet();
    else if (t.hasAttribute("data-lr-sheetclose")) t.closest("dialog").close();
    else if (t.hasAttribute("data-lr-restart")) {
      var go = t.getAttribute("data-lr-restart"), saved = t.closest("[data-lr-saved], [data-lr-welcome]");
      if (go === "yes") { startOver(); cameBack = areaOpen = false; flash.focusNext = true; if (/step=1$|location-report$/.test(location.hash)) redraw(true); else location.hash = "#/location-report?step=1"; }
      else { saved.outerHTML = saved.hasAttribute("data-lr-welcome") ? welcome(go === "ask") : savedNote(go === "ask"); var b0 = root.querySelectorAll('[data-lr-restart="' + (go === "ask" ? "yes" : "ask") + '"]'); b0.forEach(function (b) { if (b.getClientRects().length) b.focus({ preventScroll: true }); }); }
    }
    else if (t.hasAttribute("data-lr-reask")) {
      var ask = t.closest("[data-lr-tiles]"); ask.setAttribute("data-lr-open", "1"); foldAnswered(ask.closest("form"));
      var was = ask.querySelector("input:checked"); if (was) was.focus({ preventScroll: true });
    }
    else if (t.hasAttribute("data-lr-refund")) {
      t.disabled = true;
      call("POST", "/orders/" + order.order_no + "/refund", {}, { "x-report-code": code }).then(function () { order.refund_asked = true; redraw(); }, function (err) { t.disabled = false; say(root.querySelector("[data-lr-refund-status]"), err.message, true); });
    } else if (t.hasAttribute("data-lr-tell")) {
      var shop = { id: t.getAttribute("data-id"), name: t.getAttribute("data-name") }, word = t.getAttribute("data-lr-tell");
      if (inOrder) { said = SHOPS.tell(said, shop, word); flash.shops = ""; paintShopForm(); } else { form.shops = SHOPS.tell(form.shops, shop, word); saveForm(); paintShops(); }
      var same = root.querySelector('[data-lr-tell="' + word + '"][data-id="' + shop.id + '"]'); if (same) same.focus({ preventScroll: true });
    } else if (t.hasAttribute("data-lr-drop")) {
      var off = function (list) { return SHOPS.clean(list).filter(function (x) { return x.state !== "new" || x.name !== t.getAttribute("data-lr-drop"); }); };
      if (inOrder) { said = off(said); paintShopForm(); } else { form.shops = off(form.shops); saveForm(); paintShops(); }
      var next = root.querySelector(".lr-addshop summary"); if (next) next.focus({ preventScroll: true });
    } else if (t.hasAttribute("data-lr-moreshops")) {
      var had = root.querySelectorAll(".lr-shoplist [data-lr-tell]").length; shopMore = true; paintShops();
      var fresh = root.querySelectorAll(".lr-shoplist [data-lr-tell]")[had]; if (fresh) fresh.focus({ preventScroll: true });
    }
    else if (t.hasAttribute("data-lr-sendshops")) {
      t.disabled = true;
      call("POST", "/orders/" + order.order_no + "/shops", { shops: said }, { "x-report-code": code }).then(function (res) {
        order.shops = res.shops; order.quick_again = !!res.again; said = [];
        flash.shops = T(res.again ? "Thank you. We are counting again." : order.status === "ready" ? "Thank you. We check it, then send you a corrected report." : "Thank you. The checked report will use it.");
        redraw(); schedulePoll({ no: order.order_no, code: code });
      }, function (err) { t.disabled = false; say(root.querySelector("[data-lr-shops-status]"), err.message, true); });
    } else if (t.hasAttribute("data-lr-mail") || t.hasAttribute("data-lr-mailok")) {
      var mf = t.closest("form"), box = mf.querySelector('[name="email"]');
      if (t.hasAttribute("data-lr-mail")) box.value = t.getAttribute("data-lr-mail");
      form.mailOk = box.value.trim(); form.contact = Object.assign({}, form.contact, { email: box.value.trim() }); saveForm(); mf.querySelector('[data-lr-err="email"]').textContent = ""; box.focus();
    } else if (t.hasAttribute("data-lr-again")) { form.again = true; saveForm(); submitOrder(t.closest("form")); }
    else if (t.hasAttribute("data-lr-pick")) {
      var ideaBox = root.querySelector('[name="idea1"]'); ideaBox.value = t.getAttribute("data-lr-pick"); goalLive(ideaBox.form);
    } else if (t.hasAttribute("data-lr-openall")) {
      var openIt = t.getAttribute("aria-expanded") !== "true";
      root.querySelectorAll(".lr-fold").forEach(function (d) { d.open = openIt; });
      t.setAttribute("aria-expanded", String(openIt)); t.textContent = openIt ? T("Close every section") : T("Open every section");
    } else if (t.hasAttribute("data-lr-jump")) {
      var to = root.querySelector("#" + t.getAttribute("data-lr-jump"));
      unfold(to);
      if (to) to.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
    } else if (t.hasAttribute("data-lr-locate")) {
      var st = root.querySelector("[data-lr-search-status]");
      if (!navigator.geolocation) { say(st, T("Your phone did not share its location. Move the map instead.")); return; }
      navigator.geolocation.getCurrentPosition(function (pos) { goTo(pos.coords.latitude, pos.coords.longitude, "gps"); }, function () { say(st, T("Your phone did not share its location. Move the map instead.")); }, { enableHighAccuracy: true, timeout: 10000 });
    } else if (t.hasAttribute("data-lr-toroad")) {
      if (form.way && form.way.road) goTo(form.way.road.lat, form.way.road.lon, "map");
    } else if (t.hasAttribute("data-lr-pinhome")) {
      var from = home(); if (from) setPin(from[1], from[2], false, "list");
    } else if (t.hasAttribute("data-lr-confirm")) {
      var changing = t.getAttribute("data-lr-confirm");
      if (!changing) { form.pinSaid = true; saveForm(); flash.focusNext = true; location.hash = "#/location-report?step=5"; return; }
      var cs = root.querySelector("[data-lr-change-status]"), c = orderCode(changing);
      t.disabled = true;
      call("POST", "/orders/" + changing + "/facts", { pin: { lat: form.lat, lon: form.lon, place: form.place } }, { "x-report-code": c })
        .then(function () { order = null; orderKey = ""; orderState = "idle"; location.hash = "#/report/" + changing + "." + c; }, function (err) { t.disabled = false; say(cs, err.message, true); });
    } else if (t.hasAttribute("data-lr-copy")) {
      var done = function () { t.textContent = T("Copied"); };
      try { navigator.clipboard.writeText(pageLink()).then(done, done); } catch (e) { done(); }
    } else if (t.hasAttribute("data-lr-payagain")) {
      var ps = root.querySelector("[data-lr-payagain-status]"); t.disabled = true;
      call("POST", "/orders/" + order.order_no + "/pay", {}, { "x-report-code": code }).then(function (res) { location.href = res.checkout_url; }, function (err) { t.disabled = false; say(ps, err.message, true); if (err.payload && err.payload.paid) loadOrder({ no: order.order_no, code: code }, true); });
    } else if (t.hasAttribute("data-lr-pdf") || t.hasAttribute("data-lr-xlsx")) {
      var ds = root.querySelector("[data-lr-dl-status]"), pdf = t.hasAttribute("data-lr-pdf");
      say(ds, pdf ? T("Making the PDF…") : ""); t.disabled = true;
      U.loadScriptOnce("js/location_report_pdf.js?v=20", "ESREALTY_LR_PDF").then(function (m) { return pdf ? m.pdf(order.report || order.quick, pageLink(), order) : m.xlsx(order.report || order.quick, order); })
        .then(function (file) { say(ds, ""); download(file.bytes, file.name, file.type); }, function (err) { say(ds, (err && err.message) || "Could not make the file. Please try again.", true); })
        .then(function () { t.disabled = false; });
    } else if (t.hasAttribute("data-lr-broker")) {
      var bs = root.querySelector("[data-lr-broker-status]"); t.disabled = true;
      call("POST", "/orders/" + order.order_no + "/broker", {}, { "x-report-code": code }).then(function (res) { say(bs, T("A broker will contact you. Reference {ref}.", { ref: res.ref })); }, function (err) { t.disabled = false; say(bs, err.message, true); });
    } else if (t.hasAttribute("data-lr-star")) {
      var n = Number(t.getAttribute("data-lr-star")), rs = root.querySelector("[data-lr-rate-status]");
      call("POST", "/orders/" + order.order_no + "/rating", { rating: n }, { "x-report-code": code }).then(function () {
        order.rating = n; root.querySelectorAll("[data-lr-star]").forEach(function (b) { b.setAttribute("aria-pressed", Number(b.getAttribute("data-lr-star")) === n ? "true" : "false"); b.classList.toggle("on", Number(b.getAttribute("data-lr-star")) <= n); }); say(rs, T("Thank you."));
      }, function (err) { say(rs, err.message, true); });
    }
  }
  /* After a tap the next question comes into view. The arrow keys also change an answer; those leave the page still. */
  var tapped = 0;
  function nextAsk(t) {
    if (Date.now() - tapped > 1200) return;
    var next = { tenure: PLACE.of(form.lot).tenure === "rent" || PLACE.of(form.lot).tenure === "buy" ? null : '[data-lr-ask="use_now"]', use_now: '[data-lr-ask="work"]' }[t.name], el = next && root.querySelector(next);
    if (el && !el.hidden) el.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
  }
  function onKey(ev) {
    if (!ev.target.matches("[data-lr-findin]")) return;
    if (ev.key === "Enter") { ev.preventDefault(); if (found.length) takeFound(foundAt); } // never sends the form
    else if (ev.key === "Escape" && ev.target.value) { ev.preventDefault(); ev.target.value = ""; paintFound(); }
    else if (found.length && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) { ev.preventDefault(); moveFound(ev.key === "ArrowDown" ? 1 : -1); }
  }
  function onInput(ev) {
    if (ev.target.matches("[data-lr-findin]")) { loadNames(); paintFound(); return; }
    if (ev.target.matches("[data-lr-slide]")) { slideSize(ev.target); return; }
    var t = ev.target, sc = scenes(), open = sc && openReport();
    if (open && (/^lrl-/.test(t.name) || (/^lrc[np]?-/.test(t.name))) && sc.typed(t, open)) return;
    // A tap also sends "input" first; those are read on "change", once the typed size has been put right.
    if (t.form && t.form.matches("[data-lr-lot]") && t.type !== "radio" && t.type !== "checkbox") { if (t.name === sizeNames()[0]) saySize(t.form, true); lotLive(t.form); }
    if (t.form && t.form.matches("[data-lr-your]") && t.type !== "radio") placeLive(t.form);
  }
  function onChange(ev) {
    if (ev.target.matches("[data-lr-findin], [data-lr-slide]")) return;
    if (/^(rent|price)$/.test(ev.target.name) && /^\s*\d{4,}\s*$/.test(ev.target.value)) ev.target.value = num(Number(ev.target.value)); // 15000 reads as 15,000
    if (ev.target.name === "phone" && /^09\d{9}$/.test(ev.target.value.trim())) ev.target.value = ev.target.value.trim().replace(/(\d{4})(\d{3})(\d{4})/, "$1 $2 $3");
    var t = ev.target, sc = scenes(), open = sc && openReport();
    if (open && (sc.changed(t, open) || (t.type === "file" && sc.picked(t, open)))) return;
    if (t.matches("[data-lr-noted]")) { var cs = checks(); form.noted = t.checked && cs ? cs.key : ""; saveForm(); if (t.checked) root.querySelector("[data-lr-noted-err]").textContent = ""; }
    else if (t.name === "shopname" && IDEA) { var gk = IDEA.classify(t.value), sel = t.form.querySelector('[name="shopkind"]'); if (gk.type === "business" && !sel.value) sel.value = gk.key; }
    else if (t.name === "email" && t.form && t.form.matches("[data-lr-pay]")) { var mm = SCREEN && SCREEN.mailMeant(t.value.trim()); if (mm && form.mailOk !== t.value.trim()) sayMail(t.form, mm); else t.form.querySelector('[data-lr-err="email"]').textContent = ""; }
    else if (t.closest("[data-lr-area]")) pickArea(t);
    else if (t.form && t.form.matches("[data-lr-your]")) { placeLive(t.form, t.name); if (t.type === "radio") nextAsk(t); }
    else if (t.form && t.form.matches("[data-lr-lot]")) { var tile = t.closest("[data-lr-tiles]"); if (tile) tile.removeAttribute("data-lr-open"); if (t.name === sizeNames()[1]) saySize(t.form, false); lotLive(t.form); }
    else if (t.form && t.form.matches("[data-lr-goal]")) { if (t.name === "mode") root.querySelector("[data-lr-ideas]").hidden = t.value !== "idea"; goalLive(t.form); }
  }
  function goalLive(f) { readGoal(f); markPicks(form.ideas[0]); f.querySelector("[data-lr-sum]").innerHTML = goalSum(); if (form.ideas[0]) f.querySelector("[data-lr-idea-err]").textContent = ""; paintSide(3); }
  function download(bytes, name, type) {
    var url = URL.createObjectURL(new Blob([bytes], { type: type })), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  var cssAdded = false;
  function ensureCss() {
    if (cssAdded) return; cssAdded = true;
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "css/location_report.css?v=25"; document.head.appendChild(l);
  }

  window.ESREALTY_LOCATION_REPORT = {
    NOTICE_VERSION: NOTICE_VERSION,
    FIL: FIL,
    title: function (route) {
      if (route.path.indexOf("report") === 0) return (order && route.path !== "report/sample" && route.path !== "report" ? order.order_no + " | " : "") + "Location Business Report | SEA ESTATES";
      return "Location report: what business fits your lot | SEA ESTATES";
    },
    /* The report exactly as the customer will see it, for the back office before publishing. */
    preview: function (report) { ensureCss(); return '<div class="lr">' + reportPage(report, null, true) + '</div>'; },
    html: function (route) {
      // The site redraws the page when its own data arrives. If that lands on the screen already
      // showing, keep what the customer has typed.
      kept = root && root.isConnected && at(route) === at(routeNow) ? capture() : null;
      var moving = route.path === "location-report" && route.params.get("change");
      if (moving && !swap) { swap = form; form = blank(); } else if (!moving && swap) { form = swap; swap = null; }
      ensureCss(); routeNow = route; return '<div class="lr" data-lr' + (lang() === "fil" ? ' lang="fil"' : "") + '>' + inner() + '</div>';
    },
    bind: function (el, route) {
      if (!el) return;
      var arrived = lastAt !== at(route);
      lastAt = at(route);
      routeNow = route; root = el; clearTimeout(pollTimer);
      var shell = el.querySelector("[data-lr]") || el;
      if (arrived && !calm()) { shell.classList.add("lr-enter"); setTimeout(function () { shell.classList.remove("lr-enter"); }, 400); }
      if (!el._lrBound) { el._lrBound = true; el.addEventListener("submit", onSubmit); el.addEventListener("focusin", onBox); el.addEventListener("focusout", onBox); el.addEventListener("pointerdown", function () { tapped = Date.now(); }); el.addEventListener("click", onClick); el.addEventListener("change", onChange); el.addEventListener("input", onInput); el.addEventListener("keydown", onKey); el.addEventListener("focusout", function () { setTimeout(function () { if (lateDraw && !typingName() && !listInUse()) redraw(); }, 400); }); el.addEventListener("focusin", function (ev) { if (ev.target.matches("[data-lr-findin]")) loadNames(); }); }
      // From a listing: the pin and the listing come in the address.
      if (route.path === "location-report" && route.params.get("lat") && route.params.get("listing")) {
        var la = Number(route.params.get("lat")), lo = Number(route.params.get("lon"));
        if (inPH(la, lo) && form.listing_id !== route.params.get("listing")) { form.listing_id = String(route.params.get("listing")).slice(0, 120); form.agent_slug = String(route.params.get("agent") || "").slice(0, 70); goTo(la, lo, "link"); }
      }
      if (route.path === "report/sample" && !sample) fetch(SAMPLE_URL).then(function (r) { return r.json(); }).then(function (d) { sample = d; redraw(); }, function () {});
      var k = route.path.indexOf("report/") === 0 ? parseKey(route.path) : null;
      if (k && orderKey !== k.no + "." + k.code) { pollStart = Date.now(); loadOrder(k); }
      // Coming back to the page asks again at once. A finished report is asked about now and then: it may have been corrected.
      else if (k && order && (["ready", "refunded"].indexOf(order.status) === -1 || Date.now() - orderAt > 120000)) loadOrder(k, true);
      wire();
      if (kept) { restore(kept); kept = null; }
    }
  };
})();
