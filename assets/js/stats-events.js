(() => {
  "use strict";
  const galleries=["besondere-projekte.html","lasergravur-holz.html","personalisierte-geschenke.html","kreative-einzelstuecke.html","wandbilder-dekoration.html","lederlabels.html","folien-textildesign.html","firmen-vereine.html"];
  const clean=s=>String(s||"").replace(/\s+/g," ").trim();
  const projectSelector="section.project-detail, article[data-gallery-card], a.reference-tile[data-reference], article.special-project-card, article.latest-project-card, a.project-search-result-link";
  function imagePath(raw){
    const value=clean(raw).replace(/^\.\//,"").replace(/^\//,"");
    return /^assets\/images\/[a-zA-Z0-9_./%\-]+\.(?:webp|png|jpe?g|gif|avif)$/i.test(value)&&!value.includes("..")?value:"";
  }
  function hash(path){
    let h=2166136261;
    for(let i=0;i<path.length;i++)h=Math.imul(h^path.charCodeAt(i),16777619)>>>0;
    return h.toString(36);
  }
  function info(project){
    if(!project||project.id==="deine-idee"||project.classList.contains("idea-highlight-card"))return null;
    const imgs=[...project.querySelectorAll("img")];
    const special=project.matches("section.project-detail");
    const img=special?(imgs.find(x=>/nachher/i.test(x.getAttribute("alt")||""))||imgs[0]):imgs[0];
    const path=imagePath(img?.getAttribute("src"));
    if(!path)return null;
    const title=clean(project.querySelector(special?"h2":"h3,h2,strong")?.textContent)||clean(img.getAttribute("alt"))||"Projekt";
    return {key:hash(path),title};
  }
  function contact(href){
    if(!href)return "";
    if(/^mailto:/i.test(href))return "email";
    if(/^whatsapp:/i.test(href))return "whatsapp";
    try{
      const u=new URL(href,location.origin), domain=u.hostname.toLowerCase(), p=u.pathname.toLowerCase();
      if(domain==="wa.me"||domain==="api.whatsapp.com"||domain==="web.whatsapp.com")return "whatsapp";
      if((domain==="instagram.com"||domain==="www.instagram.com")&&p.startsWith("/daniels.laser.art"))return "instagram";
      if((domain==="facebook.com"||domain==="www.facebook.com"||domain==="m.facebook.com")&&p.startsWith("/daniels.laser.art"))return "facebook";
    }catch{}
    return "";
  }
  function track(action){
    if(new URLSearchParams(location.search).get("dlart")==="hide"||localStorage.getItem("excludeVisitorCount")==="true")return;
    if(!window.goatcounter||typeof window.goatcounter.count!=="function")return;
    try{window.goatcounter.count({path:action,title:"Daniel’s Laser Art – statistische Interaktion",event:true,no_session:true,referrer:""});}catch{}
  }
  document.addEventListener("click",event=>{
    if(!event.isTrusted||event.defaultPrevented)return;
    const target=event.target instanceof Element?event.target:null;
    if(!target||target.closest("#visitorCounter"))return;
    const anchor=target.closest("a[href]");
    const channel=contact(anchor?.getAttribute("href"));
    if(channel){track("dla-contact-"+channel);return;}
    const special=target.closest("section.project-detail");
    const p=special||target.closest(projectSelector);
    if(!p)return;
    const item=info(p);
    if(!item)return;
    const isZoom=!!target.closest("img[data-lightbox-src],[data-customer-photo-button]");
    const isOpen=!!anchor&&!!target.closest("a.reference-tile[data-reference],article.special-project-card,article.latest-project-card,a.project-search-result-link");
    if(isZoom||isOpen)track("dla-project-"+item.key+"-"+(isZoom?"zoom":"open"));
  },true);
  // Parse public gallery HTML only on demand; no scripts execute during mapping.
  let mapping=null;
  async function names(){
    if(mapping)return mapping;
    const rows=await Promise.allSettled(["index.html",...galleries].map(async url=>{
      const response=await fetch(url,{cache:"no-cache",credentials:"same-origin"});
      if(!response.ok)throw Error("gallery");
      return new DOMParser().parseFromString(await response.text(),"text/html");
    }));
    const result=new Map();
    for(const row of rows){
      if(row.status!=="fulfilled")continue;
      for(const node of row.value.querySelectorAll(projectSelector)){
        if(node.closest("section.project-detail")&&node.tagName!=="SECTION")continue;
        const item=info(node);if(item&&!result.has(item.key))result.set(item.key,item.title);
      }
    }
    if(rows.every(r=>r.status==="fulfilled"))mapping=result;
    return result;
  }
  window.dlaStatProjects={names};
})();