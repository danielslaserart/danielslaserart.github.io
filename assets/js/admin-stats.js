document.addEventListener("DOMContentLoaded", () => {
  const box=document.getElementById("visitorCounter");
  if(!box||localStorage.getItem("excludeVisitorCount")!=="true")return;
  const $=id=>document.getElementById(id);
  const scope=$("dlaStats"), status=$("dlaStatsStatus"), login=$("dlaStatsLogin"), data=$("dlaStatsData");
  const base="https://qsnlwppbcczjwxwuhbkv.supabase.co";
  const apiKey="sb_publishable_R0Y-88wMebNVn580N5DvlQ_1xYezwhU";
  const storageKey="dla-private-stats-session-v1";
  const calculatorKey="sb-qsnlwppbcczjwxwuhbkv-auth-token", ignoreKey="dla-stat-ignore-calc";
  let token=null, expires=0, sharedSession=false, busy=false, detailsDirty=true, generation=0, lastSummary=0,lastDetailRequest=0;
  try {const saved=JSON.parse(sessionStorage.getItem(storageKey)||"null");if(saved&&saved.expires>Date.now()){token=saved.token;expires=saved.expires;}}catch{}
  function calculatorSession(){
    try{
      if(sessionStorage.getItem(ignoreKey)==="yes")return null;
      const s=JSON.parse(localStorage.getItem(calculatorKey)||"null");
      if(s?.access_token&&typeof s.access_token==="string"&&Number(s.expires_at)*1000>Date.now()+30000)return {token:s.access_token,expires:Number(s.expires_at)*1000-30000};
    }catch{}
    return null;
  }
  if(!token){const existing=calculatorSession();if(existing){token=existing.token;expires=existing.expires;sharedSession=true;}}
  const num=n=>typeof n==="number"&&Number.isFinite(n)?n.toLocaleString("de-DE"):"–";
  const date=d=>new Date(d+"T12:00:00Z").toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit"});
  function clear(){
    token=null;expires=0;sharedSession=false;generation++;detailsDirty=true;lastSummary=0;
    try{sessionStorage.removeItem(storageKey);}catch{}
    login.hidden=false;data.hidden=true;$("dlaStatsToday").textContent="Anmelden";
    for(const id of ["statToday","statWeek","statMonth","statTotal","dlaStatsUpdated","dlaStatsCompare","dlaStatsChartDates","dlaStatsDay"])$(id).textContent="–";
    for(const id of ["dlaStatsChart","dlaStatsRefs","dlaStatsPages","dlaStatsDevices","dlaStatsContacts","dlaStatsProjects","dlaStatsCampaigns"])$(id).replaceChildren();
  }
  async function get(mode,days){
    if(sharedSession){
      const current=calculatorSession();
      if(!current){clear();throw Error("login");}
      token=current.token;expires=current.expires;
    }
    if(!token||expires<=Date.now()){clear();throw Error("login");}
    const q=new URLSearchParams({mode,days:String(days||30)});
    const r=await fetch(base+"/functions/v1/goatcounter-stats?"+q,{headers:{apikey:apiKey,authorization:"Bearer "+token},cache:"no-store"});
    if(r.status===401||r.status===403){clear();throw Error("login");}
    if(!r.ok)throw Error("unavailable");
    return await r.json();
  }
  function showSummary(s){
    for(const [id,key] of [["statToday","today"],["statWeek","week"],["statMonth","month"],["statTotal","total"]])$(id).textContent=num(s[key]);
    $("dlaStatsToday").textContent="Heute: "+num(s.today);
    $("dlaStatsUpdated").textContent="Zahlen aktualisiert: "+new Date(s.updatedAt).toLocaleString("de-DE",{timeZone:"Europe/Berlin"});
    login.hidden=true;data.hidden=false;status.textContent="";lastSummary=Date.now();
  }
  function list(id,rows){
    const el=$(id);el.replaceChildren();
    if(!Array.isArray(rows)){el.textContent="Derzeit nicht verfügbar";return;}
    if(!rows.length){el.textContent="Keine Daten";return;}
    const ul=document.createElement("ul");
    for(const row of rows){
      const li=document.createElement("li"),name=document.createElement("span"),count=document.createElement("strong");
      name.textContent=row.name;count.textContent=num(row.count);
      li.append(name,count);ul.append(li);
    }
    el.append(ul);
  }
  async function renderDetails(d,days,g){
    const chart=$("dlaStatsChart");chart.replaceChildren();$("dlaStatsDay").textContent="Tippe einen Balken an, um den Tag und die genaue Zahl zu sehen.";
    if(!Array.isArray(d.chart)){$("dlaStatsCompare").textContent="Diagramm derzeit nicht verfügbar";$("dlaStatsChartDates").textContent="";}
    else{
      const current=d.current, previous=d.previous, delta=previous>0?Math.round((current-previous)/previous*100):null;
      $("dlaStatsCompare").textContent=num(current)+" Besuche · Vorperiode: "+num(previous)+(delta===null?"":(" · "+(delta>0?"+":"")+delta+" %"));
      const max=Math.max(1,...d.chart.map(x=>x.count));
      for(const row of d.chart){
        const bar=document.createElement("button");bar.type="button";
        const label=date(row.date)+": "+num(row.count);
        bar.className="dla-chart-bar";bar.title=label;bar.setAttribute("aria-label",label);bar.setAttribute("aria-pressed","false");bar.addEventListener("click",()=>{chart.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed","false"));bar.setAttribute("aria-pressed","true");$("dlaStatsDay").textContent=date(row.date)+" · "+num(row.count)+" Besuche";});bar.style.setProperty("--dla-bar-height",(row.count===0?2:Math.max(3,Math.round(row.count/max*100)))+"%");
        chart.append(bar);
      }
      $("dlaStatsChartDates").textContent=date(d.chart[0].date)+" – "+date(d.chart[d.chart.length-1].date)+" · Tagesmaximum: "+num(max===1&&current===0?0:max);
    }
    list("dlaStatsRefs",d.refs);list("dlaStatsPages",d.pages);list("dlaStatsDevices",d.devices);
    list("dlaStatsCampaigns",d.campaigns);
    document.querySelectorAll(".dla-recent-period").forEach(x=>x.textContent=d.recentDay?"Zeitraum: seit "+date(d.recentDay)+" (einschl. heute)":"");
    if(!d.clicks){list("dlaStatsContacts",null);list("dlaStatsProjects",null);}
    else {
      const c=d.clicks.contacts||{};
      list("dlaStatsContacts",[{name:"WhatsApp",count:c.whatsapp},{name:"E-Mail",count:c.email},{name:"Instagram-Profil",count:c.instagram},{name:"Facebook-Seite",count:c.facebook}]);
      const rows=Array.isArray(d.clicks.projects)?d.clicks.projects:[];
      if(!rows.length)list("dlaStatsProjects",[]);
      else{
        let names=new Map();
        try{names=await window.dlaStatProjects?.names()||names;}catch{}
        if(g!==generation||days!==Number($("dlaStatsRange").value))return;
        const el=$("dlaStatsProjects");el.replaceChildren();const ul=document.createElement("ul");
        for(const row of rows){
          const li=document.createElement("li"),name=document.createElement("span"),count=document.createElement("strong");
          name.textContent=names.get(row.key)||"Projekt (ältere oder nicht zugeordnete Referenz)";
          count.textContent="Link "+num(row.open)+" · Bild "+num(row.zoom);
          li.append(name,count);ul.append(li);
        }
        el.append(ul);
      }
    }
    detailsDirty=false;
  }
  async function refresh(withDetails=false,force=false){
    if(busy||!token||document.hidden)return;
    const g=generation;
    busy=true;
    try{
      if(force||Date.now()-lastSummary>55_000){
        const sum=await get("summary");
        if(g!==generation)return;
        showSummary(sum);
        
      }
      if(withDetails&&scope.open&&g===generation&&(detailsDirty||force)){
        status.textContent="Details werden geladen …";
        const delay=Math.max(0,1150-(Date.now()-Math.max(lastSummary,lastDetailRequest)));
        if(delay)await new Promise(r=>setTimeout(r,delay));
        if(g!==generation||!scope.open)return;
        const days=Number($("dlaStatsRange").value);
        lastDetailRequest=Date.now();
        const d=await get("details",days);
        if(g!==generation)return;
        if(days===Number($("dlaStatsRange").value)){
          await renderDetails(d,days,g);if(g===generation)status.textContent="";
        }
      }
    }catch(e){if(e.message==="login")status.textContent="Bitte erneut mit deinem Geschäftskonto anmelden.";else status.textContent="Statistik konnte nicht aktualisiert werden. Bitte erneut versuchen.";}
    finally{busy=false;if(g===generation&&scope.open&&token&&detailsDirty&&(status.textContent===""||status.textContent==="Details werden geladen …"))refresh(true,false);}
  }
  login.addEventListener("submit",async e=>{
    e.preventDefault();
    const button=login.querySelector("button");
    button.disabled=true;status.textContent="Anmeldung läuft …";
    const email=login.elements.email.value.trim(),password=login.elements.password.value;
    try{
      const r=await fetch(base+"/auth/v1/token?grant_type=password",{method:"POST",headers:{apikey:apiKey,"content-type":"application/json"},body:JSON.stringify({email,password}),cache:"no-store"});
      if(!r.ok)throw Error("login");
      const result=await r.json();
      if(typeof result.access_token!=="string"||!Number.isFinite(result.expires_in))throw Error("login");
      token=result.access_token;expires=Date.now()+result.expires_in*1000-30000;sharedSession=false;generation++;
      try{sessionStorage.setItem(storageKey,JSON.stringify({token,expires}));}catch{}
      await refresh(true,true);
    }catch{clear();status.textContent="Anmeldung nicht möglich. Prüfe deine Zugangsdaten.";}
    finally{login.elements.password.value="";button.disabled=false;}
  });
  scope.addEventListener("toggle",()=>{if(scope.open&&token)refresh(true,false);});
  $("dlaStatsRange").addEventListener("change",()=>{detailsDirty=true;$("dlaStatsChart").replaceChildren();$("dlaStatsCompare").textContent="Wird geladen …";for(const id of ["dlaStatsRefs","dlaStatsPages","dlaStatsDevices","dlaStatsContacts","dlaStatsProjects","dlaStatsCampaigns"])$(id).textContent="Wird geladen …";refresh(true,false);});
  $("dlaStatsRefresh").addEventListener("click",()=>{detailsDirty=true;refresh(true,true);});
  $("dlaStatsClose").addEventListener("click",()=>{scope.open=false;scope.querySelector("summary").focus();});
  $("dlaStatsLogout").addEventListener("click",async()=>{
    const old=sharedSession?null:token;try{sessionStorage.setItem(ignoreKey,"yes");}catch{}clear();scope.open=false;status.textContent="Abgemeldet (Kalkulator bleibt angemeldet).";
    if(old)try{await fetch(base+"/auth/v1/logout?scope=local",{method:"POST",headers:{apikey:apiKey,authorization:"Bearer "+old}});}catch{}
  });
  const campaignSelect=$("dlaCampaignSelect"), campaignLink=$("dlaCampaignLink");
  function updateCampaign(){
    const campaign=campaignSelect.value;
    const source=["instagram","facebook"].includes(campaign)?campaign:"qr";
    const url=new URL("https://danielslaserart.de/");
    url.searchParams.set("utm_campaign",campaign);
    url.searchParams.set("utm_source",source);
    url.searchParams.set("utm_medium",source==="qr"?"offline":"social");
    campaignLink.value=url.toString();
    $("dlaCampaignStatus").textContent="";
  }
  campaignSelect.addEventListener("change",updateCampaign);
  $("dlaCampaignCopy").addEventListener("click",async()=>{
    try{await navigator.clipboard.writeText(campaignLink.value);$("dlaCampaignStatus").textContent="Link kopiert.";}
    catch{campaignLink.focus();campaignLink.select();$("dlaCampaignStatus").textContent="Link markiert. Du kannst ihn jetzt kopieren.";}
  });
  updateCampaign();
  box.hidden=false;
  if(token)refresh(false,true);
  else status.textContent="Melde dich mit deinem Kalkulator-Konto an. Falls du dort bereits angemeldet bist, öffne zuerst den Kalkulator und lade diese Seite neu.";
  window.addEventListener("storage",e=>{if(e.key===calculatorKey&&sharedSession){if(!calculatorSession()){clear();scope.open=false;status.textContent="Kalkulator-Sitzung beendet.";}else refresh(scope.open,false);}});
  window.setInterval(()=>{if(token){if(expires<=Date.now()&&!calculatorSession()){clear();status.textContent="Sitzung abgelaufen.";}else refresh(false,false);}},60000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&token)refresh(scope.open,false);});
});