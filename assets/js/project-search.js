(() => {
  "use strict";
  const categories = [
    { url: "besondere-projekte.html", name: "Besondere Projekte", special: true },
    { url: "lasergravur-holz.html", name: "Lasergravuren" },
    { url: "personalisierte-geschenke.html", name: "Personalisierte Geschenke" },
    { url: "kreative-einzelstuecke.html", name: "Schwibbögen & Lichtkunst" },
    { url: "wandbilder-dekoration.html", name: "Wandbilder & Dekoration" },
    { url: "lederlabels.html", name: "Lederlabels & Kunstleder" },
    { url: "folien-textildesign.html", name: "Beschriftungen & Plotterdesign" },
    { url: "firmen-vereine.html", name: "Firmen & Vereine", business: true }
  ];
  const clean = s => String(s || "").replace(/\s+/g," ").trim();
  const normalize = s => clean(s).toLowerCase().replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue").replace(/ß/g,"ss").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
  const compact = s => normalize(s).replace(/ /g,"");
  const terms = s => normalize(s).split(" ").filter(Boolean);
  function imagePath(raw) {
    // All indexed images must be local site assets, not arbitrary URLs.
    const path = clean(raw).replace(/^\.\//,"").replace(/^\//,"");
    return /^assets\/images\/[a-zA-Z0-9_./%\-]+\.(?:webp|png|jpe?g|gif|avif)$/i.test(path) && !path.includes("..") ? path : "";
  }
  function generatedAnchor(image, title) {
    const key = image || title;
    let h = 2166136261;
    for (let i=0;i<key.length;i++) h = Math.imul(h ^ key.charCodeAt(i),16777619) >>> 0;
    const slug = normalize(key.split("/").pop().replace(/\.[^.]+$/,"")).replace(/ /g,"-").slice(0,45);
    return "projekt-" + (slug || "ansicht") + "-" + h.toString(36);
  }
  function cardId(card) {
    return card.id || generatedAnchor(imagePath(card.querySelector("img")?.getAttribute("src")),clean(card.querySelector("h3,h2")?.textContent));
  }
  function primaryImage(project, special) {
    const imgs = [...project.querySelectorAll("img")];
    if (!special) return imgs[0];
    const after = imgs.find(img => /nachher/i.test(img.getAttribute("alt") || ""));
    return after || imgs[0];
  }
  function extract(doc, category) {
    const selector = category.business ? "a.reference-tile[data-reference]" : category.special ? "section.project-detail" : "article[data-gallery-card]";
    return [...doc.querySelectorAll(selector)].map(project => {
      if (category.special && project.id === "deine-idee") return null;
      const title = clean(project.querySelector(category.special ? "h2" : "h3,h2")?.textContent);
      const img = primaryImage(project,category.special);
      const image = imagePath(img?.getAttribute("src"));
      if (!title || !image) return null;
      let href;
      if (category.business) {
        const raw = project.getAttribute("href") || "";
        // Only point to the existing public gallery pages and fragments.
        if (!/^[a-z0-9-]+\.html(?:#[a-zA-Z0-9_-]+)?$/.test(raw) || !categories.some(c=>!c.business && raw.split("#")[0]===c.url)) return null;
        href = raw;
      } else {
        const id = category.special ? project.id : cardId(project);
        if (!id) return null;
        href = category.url + "#" + encodeURIComponent(id);
      }
      const paragraphs = [...project.querySelectorAll("p")].map(x=>clean(x.textContent)).filter(Boolean);
      const altWords = [...project.querySelectorAll("img")].map(x=>clean(x.getAttribute("alt"))).join(" ");
      const group = category.business ? clean(project.closest("details")?.querySelector(".group-title")?.textContent) : "";
      return { title, image, alt:clean(img.getAttribute("alt"))||title, description:paragraphs[0]||"", words:clean([title,paragraphs.join(" "),altWords,category.name,group].join(" ")), category:category.name, date:project.dataset.projectDate || "", href, business:!!category.business };
    }).filter(Boolean);
  }
  function consolidate(rows) {
    const byImage = new Map(), byHref = new Map(), items = [];
    for (const row of rows) {
      // The same photo or exact destination marks the same reference.
      const current = byImage.get(row.image) || byHref.get(row.href);
      if (current) {
        if (!current.categories.includes(row.category)) current.categories.push(row.category);
        current.words += " " + row.words;
        current.titles.push(row.title);
        if (row.date > current.date) current.date = row.date;
        byImage.set(row.image,current); byHref.set(row.href,current);
        continue;
      }
      const item = {...row, categories:[row.category], titles:[row.title]};
      items.push(item); byImage.set(row.image,item); byHref.set(row.href,item);
    }
    return items;
  }
  // German accent/umlaut tolerant search, with a second folded variant for
  // users typing without umlauts. Match all words; rank exact title first.
  const simple = s => normalize(s).replace(/ae/g,"a").replace(/oe/g,"o").replace(/ue/g,"u");
  function find(items, query) {
    const q = terms(query);
    if (!q.length) return [];
    return items.map(item=>{
      const title = normalize(item.titles.join(" "));
      const desc = normalize(item.words);
      const tSimple = simple(title), dSimple = simple(desc);
      const matches = q.every(word=>desc.includes(word)||dSimple.includes(simple(word)));
      if (!matches) return null;
      let score = 0;
      for (const word of q) {
        if (title.includes(word)||tSimple.includes(simple(word))) score += 12;
        else score += 2;
      }
      if (compact(title).includes(compact(query))) score += 8;
      if (title===normalize(query)) score += 12;
      return {item,score};
    }).filter(Boolean).sort((a,b)=>b.score-a.score || b.item.date.localeCompare(a.item.date) || a.item.title.localeCompare(b.item.title,"de")).map(x=>x.item);
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {categories,clean,normalize,imagePath,generatedAnchor,cardId,primaryImage,extract,consolidate,find};
    return;
  }
  // Add stable fallback anchors only where the existing gallery has no ID.
  const currentPage = location.pathname.split("/").pop();
  const category = categories.find(c=>c.url===currentPage && !c.special && !c.business);
  if (category) {
    for (const card of document.querySelectorAll("article[data-gallery-card]")) {
      if (!card.id && card.querySelector("img")) card.id = cardId(card);
    }
  }
  function scrollTarget() {
    if (!location.hash) return;
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
    const target = document.getElementById(id);
    if (!target || (!target.matches("article[data-gallery-card]") && !target.matches(".project-detail"))) return;
    target.style.scrollMarginTop = ((document.querySelector(".site-header")?.getBoundingClientRect().height||70)+12)+"px";
    requestAnimationFrame(()=>target.scrollIntoView({block:"start"}));
  }
  if (category || currentPage==="besondere-projekte.html") {
    scrollTarget();
    window.addEventListener("hashchange",scrollTarget);
  }

  const trigger = document.querySelector("[data-project-search-open]");
  const dialog = document.querySelector("#project-search-dialog");
  if (!trigger || !dialog || typeof dialog.showModal !== "function") return;
  const input = dialog.querySelector("#project-search-input");
  const list = dialog.querySelector("[data-project-search-list]");
  const state = dialog.querySelector("[data-project-search-status]");
  const more = dialog.querySelector("[data-project-search-more]");
  const close = dialog.querySelector("[data-project-search-close]");
  let data = null, loading = null, failed = [], limit = 6;
  function showMessage(message) { state.textContent = message; }
  async function load() {
    if (data || loading) return loading;
    showMessage("Projekte werden geladen …");
    loading = Promise.allSettled(categories.map(async c=>{
      const response=await fetch(c.url,{cache:"no-cache",credentials:"same-origin"});
      if (!response.ok) throw Error(c.url);
      const doc = new DOMParser().parseFromString(await response.text(),"text/html");
      return extract(doc,c);
    })).then(results=>{
      failed=results.flatMap((r,i)=>r.status==="rejected"?[categories[i].name]:[]);
      data=consolidate(results.flatMap(r=>r.status==="fulfilled"?r.value:[]));
      loading=null; render();
    });
    return loading;
  }
  function element(tag,cls,text) {
    const el = document.createElement(tag); if (cls) el.className=cls;
    if (text) el.textContent=text; return el;
  }
  function render() {
    list.replaceChildren(); more.hidden=true;
    const query=clean(input.value);
    if (!data) { showMessage("Projekte werden geladen …");return; }
    const incomplete = failed.length ? " Einige Kategorien sind gerade nicht erreichbar." : "";
    if (query.length<2) {showMessage("Suche z. B. nach Schiefer, Becher oder Schwibbogen."+incomplete);return;}
    const results=find(data,query);
    showMessage(results.length ? results.length+(results.length===1?" Projekt gefunden":" Projekte gefunden")+incomplete : "Keine passenden Projekte gefunden. Versuche einen anderen Suchbegriff."+incomplete);
    for (const item of results.slice(0,limit)) {
      const row=element("li","project-search-result");
      const link=element("a","project-search-result-link"); link.href=item.href;
      const img=element("img","project-search-thumb"); img.src=item.image;img.alt="";img.loading="lazy";img.decoding="async";
      const copy=element("span","project-search-copy");
      copy.append(element("strong","",item.title),element("small","",item.categories.join(" · ")));
      link.append(img,copy,element("span","project-search-arrow","›"));
      row.append(link);list.append(row);
    }
    more.hidden=results.length<=limit;
    if(!more.hidden) more.textContent="Weitere Treffer anzeigen ("+(results.length-limit)+")";
  }
  trigger.hidden=false;
  trigger.addEventListener("click",()=>{
    if (failed.length) data=null; // retry on next open if incomplete
    dialog.showModal(); input.focus(); load(); render();
  });
  input.addEventListener("input",()=>{limit=6;render();});
  dialog.querySelector("form").addEventListener("submit",e=>{e.preventDefault();render();});
  more.addEventListener("click",()=>{limit+=6;render();});
  close.addEventListener("click",()=>dialog.close());
  dialog.addEventListener("close",()=>trigger.focus());
  dialog.addEventListener("click",e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
})();
