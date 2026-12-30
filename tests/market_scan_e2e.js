(async function () {
  var log = [], checks = [], ok;
  var C = window.ESREALTY.core;
  window.__msLog = log; window.confirm = () => true;
  setTimeout(function(){ log.push("WD"); window.__msDone = true; }, 120000);
  var wait = ms => new Promise(r => setTimeout(r, ms));
  try {
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    document.querySelector("#auth-role").value="super-admin";
    document.querySelector("#auth-test").click(); await wait(500);
    document.querySelector('[data-view="market"]').click(); await wait(700);
    // Live scan, NCR/Metro Manila
    var reg=document.querySelector("#ms-region"); reg.value="NCR"; reg.dispatchEvent(new Event("change",{bubbles:true})); await wait(250);
    var prov=document.querySelector("#ms-province"); prov.value="Metro Manila"; prov.dispatchEvent(new Event("change",{bubbles:true})); await wait(250);
    var c=document.querySelector("#ms-city"); c.value="Manila"; c.dispatchEvent(new Event("change",{bubbles:true})); await wait(150);
    document.querySelector("#ms-run").click();
    await wait(300); log.push("started");
    // Poll until the page stops saying it is looking (max 75s)
    var scanning=true, polls=0;
    while(scanning && polls<95){ await wait(800); polls++;
      scanning = !!document.querySelector("#market-status [data-ms-busy]");
    }
    log.push("scanning finished after "+polls+" polls ("+(polls*0.8)+"s)");
    var sites=document.querySelectorAll("#market-results [data-ms-site]").length, found=document.querySelector("#market-results [data-ms-found]");
    var shown=found?+found.getAttribute("data-ms-found"):0;
    log.push("sites="+sites+" shown="+shown);
    checks.push({name:"scan finishes", ok:!scanning, detail:(polls*0.8)+"s"});
    checks.push({name:"it says which websites answered", ok:sites>=2, detail:String(sites)});
    checks.push({name:"results shown", ok:shown>0&&document.querySelectorAll("#market-results .ms-card").length===shown, detail:String(shown)});
    checks.push({name:"the count is written in words", ok:!!found&&/\d/.test(found.textContent), detail:found?found.textContent.slice(0,80):"none"});
    // Use-as-comp handoff into active appraisal
    var btn=document.querySelector("[data-ms-comp]");
    checks.push({name:"use-as-comp button", ok:!!btn, detail:""});
    if(btn){
      var firstTitle=(document.querySelector("#market-results .ms-card .ms-title").textContent||"").trim().slice(0,15).replace(/&/g,"&amp;");
      btn.click(); await wait(500);
      var nav=document.querySelector('[data-view="appraisal"]');
      var onAppr = document.querySelector("#content").innerHTML;
      checks.push({name:"jumps to appraisal comps", ok:!!document.querySelector(".comp-card")||/Homes sold near it/.test(onAppr), detail:onAppr.length+" chars"});
      checks.push({name:"comp added", ok: firstTitle.length>3 && onAppr.indexOf(firstTitle)!==-1, detail:"t="+firstTitle});
    }
    ok = checks.every(c=>c.ok)&&checks.length>0;
  } catch(e){ log.push("ERR:"+e.message); ok=false; }
  window.__msChecks=checks; window.__msOk=ok; window.__msDone=true;
})();