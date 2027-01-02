(async function () {
  var log = [], checks = [], ok;
  window.__msLog = log; window.confirm = () => true;
  setTimeout(function(){ log.push("WD"); window.__msDone = true; }, 90000);
  var wait = ms => new Promise(r => setTimeout(r, ms));
  function setv(s,v){var e=document.querySelector(s); if(e){e.value=v; e.dispatchEvent(new Event("input",{bubbles:true})); e.dispatchEvent(new Event("change",{bubbles:true}));} return !!e;}
  function savePsModal(){ var m=document.querySelector("#ps-modal"); if(!m) return false;
    var b=m.querySelector("[data-ps-save]"); if(b){b.click(); return true;} return false;}
  function saveModal(){ var m=document.querySelector("#ps-modal"); if(!m) return false; var b=m.querySelector("[data-ps-save]"); if(b){b.click(); return true;} return false;}
  try {
    localStorage.clear();
    document.querySelector("#auth-role").value="super-admin";
    document.querySelector("#auth-test").click(); await wait(500);
    window.__ESREALTY_GO('presell'); await wait(650);
    // Create project
    document.querySelector("[data-ps-new-project]").click(); await wait(350);
    setv("#psf-name","FinCalc Test"); saveModal(); await wait(800);
    // Open detail
    var card=document.querySelector("[data-ps-open]"); if(card) card.click(); await wait(800);
    checks.push({name:"detail", ok:!!document.querySelector("[data-ps-add-unit]") && /FinCalc Test/.test(document.querySelector("#content").textContent), detail:""});
    // Add unit
    document.querySelector("[data-ps-add-unit]").click(); await wait(350);
    setv("#psf-unit-no","201");
    saveModal(); await wait(550);
    html=document.querySelector("#content").innerHTML;
    checks.push({name:"unit created", ok:/201/.test(html), detail:""});
    // RESERVE the unit (needed for schedule)
    var openUnit=async function(){ var u=Array.from(document.querySelectorAll("[data-ps-unit]")).find(function(b){return /201/.test(b.textContent);}); if(u&&!document.querySelector("[data-ps-reserve-btn],[data-ps-sched]")){ u.click(); await wait(400); } };
    await openUnit();
    var resBtn=document.querySelector("[data-ps-reserve-btn]");
    if(resBtn){ resBtn.click(); await wait(350);
      setv("#psf-res-name","Test Buyer");
      saveModal(); await wait(500); }
    html=document.querySelector("#content").innerHTML;
    checks.push({name:"reserved", ok:/Reserved/.test(html), detail:""});
    // OPEN SCHEDULE modal
    var schedB=document.querySelector("[data-ps-sched]");
    checks.push({name:"schedule btn", ok:!!schedB, detail:""});
    if(schedB) schedB.click(); await wait(400);
    var sm=document.querySelector("#ps-modal");
    checks.push({name:"schedule modal opens", ok:!!sm&&/Payments for unit|No payment is planned/.test(sm.innerHTML), detail:""});
    // Set TCP + generate
    setv("#psf-tcp","6500000"); setv("#psf-resfee","50000"); setv("#psf-dpmonths","24"); setv("#psf-loanpct","90"); setv("#psf-rate","7.5"); setv("#psf-years","15");
    var genB=sm.querySelector("[data-ps-gen]");
    if(genB) { genB.click(); await wait(500); }
    else {
      // find a generate button inside modal
      Array.from((document.querySelector("#ps-modal")||{querySelectorAll:()=>[]}).querySelectorAll("button")).forEach(function(b){ if(/Generate/i.test(b.textContent)) b.click(); });
      await wait(500);
    }
    html=(document.querySelector("#ps-modal")||{innerHTML:""}).innerHTML;
    checks.push({name:"the plan adds up: 10% down in 24 months, 90% loan", ok:/₱650,000/.test(html)&&/₱5,850,000/.test(html)&&/₱27,083[^<]* a month for 24 months/.test(html), detail:(html.match(/Loan[^<]{0,60}/)||["none"])[0].slice(0,60)});
    checks.push({name:"monthly amort shown", ok:/about ₱[\d,.]+ a month for 15 years/.test(html), detail:(html.match(/about ₱[\d,.]+ a month/g)||[]).join(", ")});
    // Close schedule
    var closeB=sm?sm.querySelector("[data-ps-save]"):null; if(closeB) closeB.click(); await wait(400);
    // Check inline payment summary on unit row
    html=document.querySelector("#content").innerHTML;
    checks.push({name:"inline pay summary", ok:/(Next payment: |Collect )₱[\d,]+/.test(document.querySelector("[data-next]").textContent), detail:document.querySelector("[data-next]").textContent.slice(0,80)});
    ok=checks.every(c=>c.ok)&&checks.length>0;
  } catch(e){ log.push("ERR:"+e.message); ok=false; }
  window.__msChecks=checks; window.__msOk=ok; window.__msDone=true;
})();