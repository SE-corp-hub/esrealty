(async function () {
  var log = [], checks = [], ok;
  window.__msLog = log; window.confirm = () => true;
  setTimeout(function(){ log.push("WD"); window.__msDone = true; }, 100000);
  var wait = ms => new Promise(r => setTimeout(r, ms));
  function setSel(id, val){
    var el=document.querySelector(id);
    el.value=val;
    el.dispatchEvent(new Event("change",{bubbles:true}));
  }
  /* How the list was read: now, again (Look again), saved (a list from before) or stale. */
  function chipMeta(){ var r=document.querySelector("#ms-stores-results [data-store-read]"); return r ? r.getAttribute("data-store-read") : ""; }
  function resultsDone(){
    var r=document.querySelector("#ms-stores-results");
    if(!r) return false;
    return !document.querySelector("[data-stores-busy]") && !!r.querySelector("[data-store-read],[data-stores-failed]");
  }
  function waitResults(timeoutMs){
    return new Promise(function(resolve){
      var t0=Date.now();
      var poll=setInterval(function(){
        if(resultsDone()){ clearInterval(poll); resolve(true); }
        else if(Date.now()-t0>timeoutMs){ clearInterval(poll); resolve(false); }
      },400);
    });
  }
  function clickFind(){ document.querySelector("#ms-stores-run").click(); }
  try {
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    document.querySelector("#auth-role").value="super-admin";
    document.querySelector("#auth-test").click(); await wait(500);
    document.querySelector('[data-view="market"]').click(); await wait(700);
    document.querySelector('[data-market-show="stores"]').click(); await wait(500);
    var card=document.querySelector("#ms-stores-card");
    checks.push({name:"store locator card present", ok:!!card, detail:card?"yes":"missing"});
    setSel("#ms-stores-region","NCR"); await wait(250);
    setSel("#ms-stores-province","Metro Manila"); await wait(250);
    setSel("#ms-stores-city","Makati"); await wait(200);
    var cat=document.querySelector("#ms-stores-cat"); cat.value="convenience"; cat.dispatchEvent(new Event("change",{bubbles:true})); await wait(150);
    var minb=document.querySelector("#ms-stores-minb"); minb.value="4"; minb.dispatchEvent(new Event("input",{bubbles:true}));
    log.push("find 1");
    clickFind();
    var got1=await waitResults(85000);
    await wait(400);
    log.push("chip1="+chipMeta());
    checks.push({name:"first find returns results", ok:got1&&!!chipMeta(), detail:chipMeta()});
    var refBtn=document.querySelector("#ms-stores-refresh");
    checks.push({name:"refresh button present", ok:!!refBtn, detail:refBtn?"yes":"missing"});
    refBtn.click();
    log.push("refresh clicked");
    var sawRefreshing=false;
    for(var i=0;i<60 && !sawRefreshing;i++){ await wait(200); if(document.querySelector('[data-stores-busy="again"]')) sawRefreshing=true; }
    var got2=await waitResults(85000);
    await wait(500);
    var chip2=chipMeta();
    log.push("chip2="+chip2);
    checks.push({name:"refresh ticks status and ends fresh", ok:sawRefreshing&&got2&&/^(again|now)$/.test(chip2), detail:"statusRefreshing="+sawRefreshing+" chip="+chip2});
    log.push("find 2 (cache)");
    clickFind();
    var got3=await waitResults(85000);
    await wait(400);
    var chip3=chipMeta();
    log.push("chip3="+chip3);
    checks.push({name:"re-find serves cached data", ok:got3&&chip3==="saved", detail:chip3});
    ok=checks.every(c=>c.ok)&&checks.length>0;
  } catch(e){ log.push("ERR:"+e.message); ok=false; }
  window.__msChecks=checks; window.__msOk=ok; window.__msDone=true;
})();