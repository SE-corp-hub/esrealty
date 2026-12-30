"use strict";
/* The start-up calculator on its own page (#/location-report?step=calculator), as a customer uses it: every figure typed,
   costs of their own, the slider, what is kept after a reload, starting over, the money in hand, any other business,
   and the words in Filipino. The sums are in location_calc_node. Desktop and phone widths in CI. */
window.__msChecks = [];
window.__msDone = false;
function chk(n, ok, d) { window.__msChecks.push({ name: n, ok: !!ok, detail: d == null ? "" : String(d).slice(0, 300) }); }
(async () => {
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (fn, ms) => { const end = Date.now() + (ms || 9000); while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) { /* not yet */ } await wait(50); } return null; };
    const q = s => document.querySelector(s), qa = s => Array.from(document.querySelectorAll(s)), shown = n => !!n && n.checkVisibility();
    const text = s => ((typeof s === "string" ? q(s) : s) || { textContent: "" }).textContent.replace(/\s+/g, " ").trim();
    const box = n => q('[name="lrc-' + n + '"]'), fire = (el, t) => el.dispatchEvent(new Event(t, { bubbles: true }));
    const type = (el, v) => { el.focus({ preventScroll: true }); el.value = v; fire(el, "input"); fire(el, "change"); };
    const list = (n, v) => { const s = q('[name="' + n + '"]'); s.value = v; fire(s, "change"); };
    const need = () => text("[data-lrc-need] .lr-cbig"), openAll = () => qa(".lr-cg").forEach(d => { d.open = true; });
    const go = async h => { location.hash = h; await wait(150); };

    /* ---- the way in ---- */
    await go("#/location-report?step=1");
    const link = await until(() => shown(q(".lr-calclink")) && q(".lr-calclink"));
    chk("the first step of the form leads to the calculator, free and without an order", link && /step=calculator$/.test(link.getAttribute("href")) && /no order needed/.test(text(link)) && link.getBoundingClientRect().height >= 44, text(link));
    await go("#/location-report?step=calculator");
    await until(() => shown(q("[data-lrc-need]")));
    const names = qa('[name="lrcBiz"] option').map(o => o.value);
    chk("the calculator opens with one heading, no order and a long list of businesses", qa("[data-lr] h1").length === 1 && names.length > 30 && names.indexOf("other") >= 0, names.length);
    list("lrcBiz", "water refilling"); await wait(100);
    chk("each group says its sum while it is closed", qa(".lr-cg").length === 4 && qa(".lr-cg summary small").every(n => text(n).length > 3), qa(".lr-cg summary small").map(text).join(" | "));
    chk("the example figures are called examples", /example/i.test(text("[data-lr]")));
    openAll();
    chk("every box has a name, room for a thumb and letters a phone does not zoom in on", qa(".lr-plan input, .lr-plan select").length >= 24 && qa(".lr-plan input, .lr-plan select").every(n => { const c = getComputedStyle(n); return (n.labels && n.labels.length || n.getAttribute("aria-label")) && n.getBoundingClientRect().height >= 43.5 && parseFloat(c.fontSize) >= 16; }), qa(".lr-plan input, .lr-plan select").filter(n => n.getBoundingClientRect().height < 43.5 || parseFloat(getComputedStyle(n).fontSize) < 16).map(n => n.name).join());

    /* ---- typing ---- */
    [["setup", "200k"], ["build", "100,000"], ["stock", "20000"], ["permits", "6000"], ["signs", ""], ["deposit", "2"], ["reserve", "3"], ["rent", "5000"], ["staff", "1"], ["wage", "600"], ["other", "8000"], ["net", ""], ["supplies", ""], ["ads", ""], ["loan", ""], ["own", "10000"], ["qty", "120"], ["sale", "25"], ["cost", "5"], ["days", "26"]].forEach(([n, v]) => type(box(n), v));
    // 200,000 + 100,000 + 20,000 + 6,000 + 2 rents + 3 months of (5,000 + 600 x 26 x 1.21 + 8,000 + 10,000) = 461,628
    chk("the money to open is the sum of what was typed", need() === "\u20b1462,000", need());
    chk("typed numbers get their commas", box("setup").value === "200,000" && box("stock").value === "20,000" && box("signs").value === "", box("setup").value);
    // bills 41,876; 20 left on each; 26 days: 80.5 a day
    chk("the sales that pay the bills follow", /^81 jugs a day pay the bills/.test(text("[data-lrc-even]")), text("[data-lrc-even]"));
    chk("a month is shown as sales, costs and what is left", /78,000/.test(text("[data-lrc-month]")) && /left each month, before tax/.test(text("[data-lrc-month]")) && /not a forecast or a promise of income/.test(text("[data-lrc-month]")), text("[data-lrc-month]"));
    type(box("rent"), "not sure"); chk("words in a money box keep the last figure", need() === "\u20b1462,000" && box("rent").value === "5,000", need() + " " + box("rent").value);

    /* ---- the money in hand ---- */
    type(box("have"), "300000"); chk("it says how much is short", /short/.test(text("[data-lrc-need]")) && !!q("[data-lrc-need] .lr-cno"), text("[data-lrc-need]"));
    type(box("borrow"), "200000"); chk("it says when there is enough", /You have enough/.test(text("[data-lrc-need]")) && !!q("[data-lrc-need] .lr-cyes"), text("[data-lrc-need]"));

    /* ---- costs of their own ---- */
    q('[data-lrc-add="once"]').click();
    chk("a cost of their own can be added, and the name box is ready", document.activeElement === q('[name="lrcn-once-0"]'), document.activeElement && document.activeElement.name);
    type(q('[name="lrcn-once-0"]'), "Delivery bike"); type(q('[name="lrcp-once-0"]'), "60,000");
    chk("it is in the total", need() === "\u20b1522,000", need());
    q('[data-lrc-add="once"]').click(); q('[data-lrc-off="once-1"]').click();
    chk("one row can be taken out and the other stays", qa('[name^="lrcn-once"]').length === 1 && q('[name="lrcn-once-0"]').value === "Delivery bike" && need() === "\u20b1522,000");

    /* ---- the slider ---- */
    const slide = box("slide"); slide.focus({ preventScroll: true }); slide.value = "60"; fire(slide, "input");
    chk("the slider changes the sales and stays the same slider under the finger", box("slide") === slide && /60/.test(text("[data-lrc-says]")) && /short each month/.test(text("[data-lrc-month]")) && box("qty").value === "60", text("[data-lrc-says]") + " " + box("qty").value);
    fire(slide, "change"); type(box("qty"), "120");

    q(".lr-csolo summary").click();
    chk("slow and busy months, and costs that go up, wait behind one tap", qa(".lr-csolo .lr-cases li").filter(shown).length === 6 && /84 jugs a day/.test(text(".lr-case-slow")) && !/competitor/.test(text(".lr-csolo")), text(".lr-csolo"));
    /* ---- the page ---- */
    chk("nothing runs over the side", document.documentElement.scrollWidth <= innerWidth + 1 && qa(".lr-ccard, .lr-cg, .lr-cown").every(n => n.scrollWidth <= n.clientWidth + 1), document.documentElement.scrollWidth);
    await go("#/location-report?step=1"); await until(() => q(".lr-calclink")); await go("#/location-report?step=calculator"); await until(() => shown(q("[data-lrc-need]")));
    chk("what was typed is still there after leaving the page", need() === "\u20b1522,000" && q('[name="lrcBiz"]').value === "water refilling" && q('[name="lrcn-once-0"]').value === "Delivery bike", need());
    list("lrcBiz", "other"); await wait(100); openAll();
    chk("another business keeps figures of its own", need() !== "\u20b1522,000" && box("setup").value !== "200,000", need());
    type(box("sale"), "10"); type(box("cost"), "12");
    chk("a price below the cost is said in words", /does not cover what each one costs/.test(text("[data-lrc-even]")), text("[data-lrc-even]"));
    list("lrcBiz", "water refilling"); await wait(100);

    /* ---- Filipino ---- */
    const lang = () => q("[data-sf-lang]"), english = /You need, to open|Pay once, before|Pay every month|What you sell|The money you have|Add your own cost|left each month|Worked out from|Building|Setup and|Months of rent|Workers you|Slow month|goes? up/;
    if (lang()) {
      lang().click(); await wait(250); await until(() => shown(q("[data-lrc-need]"))); openAll();
      chk("the calculator can be read in Filipino, with the same sums", need() === "\u20b1522,000" && !english.test(text("[data-lr]")), text("[data-lr]").match(english) + " " + text("[data-lrc-need]"));
      lang().click(); await wait(250); await until(() => shown(q("[data-lrc-need]")));
    } else chk("the page can be read in Filipino", false, "no language button");

    /* ---- starting over ---- */
    q("[data-lr-calc-reset]").click();
    chk("Start over asks once more", need() === "\u20b1522,000" && /Tap again/.test(text("[data-lr-calc-reset]")), text("[data-lr-calc-reset]"));
    q("[data-lr-calc-reset]").click(); await wait(100);
    chk("then the example figures are back", need() !== "\u20b1522,000" && !q('[name="lrcn-once-0"]'), need());
  } catch (e) {
    chk("test ran without error", false, String(e && e.stack || e));
  } finally {
    window.__msOk = window.__msChecks.length > 0 && window.__msChecks.every(c => c.ok);
    window.__msDone = true;
  }
})();
