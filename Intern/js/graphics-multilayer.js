import {imageFrom,pixelsFrom,traceContours} from "./graphics-raster.js?v=8.1-logo";
const ns="http://www.w3.org/2000/svg";
const panel=document.createElement("details");
panel.innerHTML=`<summary>Multilayer-Editor · Holzschichten (Beta)</summary><div class="gw-row"><label>Vorlage PNG/JPG/SVG <input type="file" id="ml-file" accept="image/png,image/jpeg,image/svg+xml"></label><label>Breite mm <input id="ml-width" type="number" min="1" max="2000" value="400"></label><label>Schwarzschwelle <input id="ml-threshold" type="number" min="1" max="255" value="145"></label><label>Modus <select id="ml-mode"><option value="relief">Relief</option><option value="mandala">Mandala</option><option value="light" selected>Lichtbild</option><option value="depth">Graustufen-Tiefe</option></select></label><label>Variante <select id="ml-variant"><option value="1.7">Einfach</option><option value="1" selected>Ausgewogen</option><option value=".55">Detailreich</option></select></label><label>Holz mm <input id="ml-thick" type="number" min="1" max="30" value="3"></label><label>Abstand mm <input id="ml-gap" type="number" min="0" max="30" value="2"></label><label>Layeranzahl <input id="ml-count" type="number" min="2" max="8" value="4"></label><label>Formvereinfachung (mm) <input id="ml-detail" type="number" min="1" max="30" value="5"></label><button id="ml-auto">Layer automatisch erzeugen</button><button id="ml-trace">Nur vektorisieren (manuell)</button><button id="ml-add">Layer hinzufügen</button><button id="ml-save">Projektdatei speichern</button><label>Projekt öffnen <input id="ml-load" type="file" accept=".json"></label></div><div class="gw-row"><label>Aktiver Layer <select id="ml-active"></select></label><label>Ansicht <select id="ml-view"><option value="source">Flächen auswählen</option><option value="single">Einzelner Layer</option><option value="stack">Zusammengebaut</option><option value="explode">Explosion</option></select></label><button id="ml-all">Alle Flächen zuweisen</button><button id="ml-base">Außenkonturen zuweisen</button><button id="ml-export">Aktiven Layer als SVG</button><button id="ml-exportall">Alle Layer als SVG-Gruppen</button></div><div id="ml-layers"></div><p id="ml-status" role="status">Vorlage laden. In der Flächenauswahl klicken, um Konturen dem aktiven Layer zuzuweisen oder zu entfernen. SVG-Vorlagen werden gerastert und neu vektorisiert.</p><svg id="ml-board" style="width:100%;height:420px;background:#fff;border:1px solid #aaa" aria-label="Layer Vorschau"></svg><p>Konturen sind keine automatisch konstruierten Steckverbindungen. Überlappungen, lose Inseln und Mindeststegbreiten vor dem Schnitt prüfen.</p>`;
document.getElementById("workshop").prepend(panel);
const $=id=>panel.querySelector("#ml-"+id);
let shapes=[],w=1,h=1,active=0,source=null;
let layers=[{name:"Grundkörper",thickness:6,gap:0,color:"#b78d59",items:[]},{name:"LED-Abstand",thickness:6,gap:0,color:"#d9ad65",items:[]},{name:"Kontrast",thickness:3,gap:0,color:"#343434",items:[]},{name:"Front",thickness:3,gap:0,color:"#eed1a3",items:[]}];
const path=(parts)=>parts.map(p=>"M"+p.map(q=>q.join(",")).join("L")+"Z").join(" ");
function svg(tag,attrs){const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e}
function width(){return Math.max(1,Math.min(2000,Number($("width").value)||400))}
function render(){
 $("active").replaceChildren(...layers.map((l,i)=>new Option(l.name,i)));$("active").value=active;
 const list=$("layers");list.replaceChildren();
 layers.forEach((l,i)=>{const row=document.createElement("div");row.className="gw-row";
 for(const [key,label,type] of [["name","Name","text"],["thickness","Holz mm","number"],["gap","Abstand mm","number"],["color","Farbe","color"]]){const lab=document.createElement("label");lab.textContent=label+" ";const inp=document.createElement("input");inp.type=type;inp.value=l[key];if(type==="number"){inp.min=0;inp.max=100;inp.step=.5}inp.onchange=()=>{l[key]=type==="number"?Math.max(0,Math.min(100,Number(inp.value)||0)):inp.value;render()};lab.append(inp);row.append(lab)}
 const b=document.createElement("button");b.textContent="Leeren";b.onclick=()=>{l.items=[];render()};row.append(b);
 const del=document.createElement("button");del.textContent="Layer löschen";del.disabled=layers.length===1;del.onclick=()=>{layers.splice(i,1);active=Math.min(active,layers.length-1);render()};row.append(del);list.append(row)});
 $("status").dataset.depth=layers.reduce((a,l,i)=>a+l.thickness+(i?l.gap:0),0);
 draw();
}
function draw(){const board=$("board"),mode=$("view").value;board.replaceChildren();let offset=0;const offsets=layers.map(l=>{const o=offset;offset+=(l.thickness+l.gap+12)*w/width();return o});const extra=mode==="explode"?offsets.at(-1):0;board.setAttribute("viewBox",`-32 -32 ${w+extra+64} ${h+extra+64}`);
 function add(parts,fill,dx=0,dy=0,click){const p=svg("path",{d:path(parts),fill,"fill-rule":"evenodd",stroke:"#555","stroke-width":w/width()*.15,transform:`translate(${dx} ${dy})`});if(click){p.style.cursor="pointer";p.onclick=click}board.append(p)}
 if(mode==="source"){shapes.forEach((s,i)=>add(s,layers[active].items.includes(i)?layers[active].color:"#222",0,0,()=>{const a=layers[active].items;layers[active].items=a.includes(i)?a.filter(x=>x!==i):[...a,i];draw()}));return}
 layers.forEach((l,i)=>{if(mode==="single"&&i!==active)return;const d=mode==="explode"?offsets[i]:0;l.items.forEach(j=>{if(shapes[j])add(shapes[j],l.color,d,extra-d)})});
}
function download(name,data,type){const u=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function exportSvg(all){const root=svg("svg",{xmlns:ns,width:width()*(w+64)/w+"mm",height:width()*(h+64)/w+"mm",viewBox:`-32 -32 ${w+64} ${h+64}`});layers.forEach((l,i)=>{if(!all&&i!==active)return;const g=svg("g",{id:"layer-"+(i+1),"data-name":l.name});l.items.forEach(j=>{if(shapes[j])g.append(svg("path",{d:path(shapes[j]),fill:"none",stroke:"#000","stroke-width":w/width()*.1,"fill-rule":"evenodd"}))});root.append(g)});download(all?"holzlayer.svg":"layer-"+(active+1)+".svg",new XMLSerializer().serializeToString(root),"image/svg+xml")}
$("file").onchange=()=>{source=$("file").files[0]||null};
$("trace").onclick=async()=>{if(!source)return;$("trace").disabled=true;const url=URL.createObjectURL(source);try{const image=await imageFrom(url);const {pixels}=pixelsFrom(image,1600);const next=traceContours(pixels.data,pixels.width,pixels.height,Math.max(1,Math.min(255,+$("threshold").value||145)),1.25,true);if(!next.length)throw Error("Keine Konturen erkannt.");if(layers.some(l=>l.items.length)&&!confirm("Bisherige Zuweisungen ersetzen?"))return;shapes=next;w=pixels.width;h=pixels.height;layers.forEach(l=>l.items=[]);$("view").value="source";$("status").textContent=shapes.length+" zusammenhängende Flächen erkannt.";render()}catch(e){$("status").textContent=e.message}finally{URL.revokeObjectURL(url);$("trace").disabled=false}};
$("active").onchange=()=>{active=+$("active").value;draw()};$("view").onchange=draw;$("width").onchange=draw;
$("add").onclick=()=>{layers.push({name:"Layer "+(layers.length+1),thickness:3,gap:0,color:"#d8b580",items:[]});active=layers.length-1;render()};
$("all").onclick=()=>{layers[active].items=shapes.map((_,i)=>i);draw()};
$("base").onclick=()=>{if(!shapes.length)return;const area=p=>Math.abs(p.reduce((a,q,i)=>{const r=p[(i+1)%p.length];return a+q[0]*r[1]-q[1]*r[0]},0));const original=shapes.slice();const ids=original.map(s=>{const outer=s.reduce((a,b)=>area(a)>area(b)?a:b);shapes.push([outer]);return shapes.length-1});layers[active].items=ids;$("status").textContent="Außenkonturen ohne Innenlöcher ergänzt. Überlappungen manuell prüfen."; $("view").value="single";draw()};
$("export").onclick=()=>exportSvg(false);$("exportall").onclick=()=>exportSvg(true);
$("save").onclick=()=>download("multilayer.json",JSON.stringify({version:1,w,h,width:width(),shapes,layers}),"application/json");
$("load").onchange=async()=>{try{const p=JSON.parse(await $("load").files[0].text());if(p.version!==1||!Number.isFinite(p.w)||p.w<=0||!Number.isFinite(p.h)||p.h<=0||!Array.isArray(p.shapes)||!p.shapes.every(s=>Array.isArray(s)&&s.every(c=>Array.isArray(c)&&c.length>=3&&c.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite))))||!Array.isArray(p.layers)||!p.layers.length||!p.layers.every(l=>typeof l.name==="string"&&/^#[0-9a-f]{6}$/i.test(l.color)&&Number.isFinite(l.thickness)&&Number.isFinite(l.gap)&&Array.isArray(l.items)&&l.items.every(i=>Number.isInteger(i)&&i>=0&&i<p.shapes.length)))throw Error("Ungültige Projektdatei");({w,h,shapes,layers}=p);$("width").value=p.width;active=0;render()}catch(e){$("status").textContent=e.message}};
render();
function morph(mask,w,h,r,dilate){
 if(!r)return mask.slice();
 const tmp=new Uint8Array(mask.length),out=new Uint8Array(mask.length);
 for(let y=0;y<h;y++){let sum=0;for(let x=0;x<=Math.min(r,w-1);x++)sum+=mask[y*w+x];for(let x=0;x<w;x++){tmp[y*w+x]=dilate?+(sum>0):+(sum===Math.min(w-1,x+r)-Math.max(0,x-r)+1);if(x-r>=0)sum-=mask[y*w+x-r];if(x+r+1<w)sum+=mask[y*w+x+r+1]}}
 for(let x=0;x<w;x++){let sum=0;for(let y=0;y<=Math.min(r,h-1);y++)sum+=tmp[y*w+x];for(let y=0;y<h;y++){out[y*w+x]=dilate?+(sum>0):+(sum===Math.min(h-1,y+r)-Math.max(0,y-r)+1);if(y-r>=0)sum-=tmp[(y-r)*w+x];if(y+r+1<h)sum+=tmp[(y+r+1)*w+x]}}
 return out;
}
function fillHoles(mask,w,h){const seen=new Uint8Array(mask.length),q=new Int32Array(mask.length);let n=0;function add(i){if(!mask[i]&&!seen[i]){seen[i]=1;q[n++]=i}}for(let x=0;x<w;x++){add(x);add((h-1)*w+x)}for(let y=0;y<h;y++){add(y*w);add(y*w+w-1)}for(let k=0;k<n;k++){const i=q[k],x=i%w;if(x)add(i-1);if(x<w-1)add(i+1);if(i>=w)add(i-w);if(i<mask.length-w)add(i+w)}return Uint8Array.from(seen,v=>1-v)}
$("auto").onclick=async()=>{
 if(!source){$("status").textContent="Bitte zuerst eine Zeichnung laden.";return}
 if(layers.some(l=>l.items.length)&&!confirm("Vorhandene Layer ersetzen?"))return;
 const btn=$("auto");btn.disabled=true;const url=URL.createObjectURL(source);
 try{const im=await imageFrom(url);const {pixels}=pixelsFrom(im,1200);const iw=pixels.width,ih=pixels.height,pad=32,nw=iw+2*pad,nh=ih+2*pad;
 const mask=new Uint8Array(nw*nh),tones=new Uint8Array(nw*nh).fill(255),threshold=Math.max(1,Math.min(255,+$("threshold").value||145));
 for(let y=0;y<ih;y++)for(let x=0;x<iw;x++){const i=(y*iw+x)*4;const k=(y+pad)*nw+x+pad;tones[k]=Math.round(.2126*pixels.data[i]+.7152*pixels.data[i+1]+.0722*pixels.data[i+2]);mask[k]=+(tones[k]<threshold)}
 if(!mask.some(Boolean))throw Error("Keine dunklen Konturen erkannt.");
 const count=Math.max(2,Math.min(8,Math.round(+$("count").value||4))),radius=Math.max(1,Math.min(28,Math.round((+$("detail").value||5)*Number($("variant").value)*iw/width())));
 const nextShapes=[],nextLayers=[],colors=["#b78d59","#d8b580","#9b744c","#eed1a3"];
 const mode=$("mode").value,thick=Math.max(1,Math.min(30,+$("thick").value||3)),gap=Math.max(0,Math.min(30,+$("gap").value||0));
 const silhouette=fillHoles(morph(morph(mask,nw,nh,radius,true),nw,nh,radius,false),nw,nh);
 let previous=null;const warnings=[];
 for(let j=count-1;j>=0;j--){const rr=Math.round(radius*(count-1-j)/(count-1));let m=rr?morph(morph(mask,nw,nh,rr,true),nw,nh,rr,false):mask.slice();
 if(mode==="depth"){const t=Math.round(245-(245-threshold)*j/(count-1));m=Uint8Array.from(tones,v=>+(v<t));}
 if(mode==="mandala"){m=morph(mask,nw,nh,rr,true);}
 if(mode==="light"){if(j===0)m=silhouette.slice();else if(j<count-1){const inner=morph(silhouette,nw,nh,Math.max(1,rr),false);m=Uint8Array.from(silhouette,(v,i)=>+(v&&!inner[i]||mask[i]));}}
 if(j===0&&mode!=="depth")m=fillHoles(m,nw,nh);
 if(previous&&mode!=="light")for(let i=0;i<m.length;i++)m[i]|=previous[i];previous=m;
 const core=morph(m,nw,nh,Math.max(1,Math.round(iw/width())),false);
 if(m.some(Boolean)&&!core.some(Boolean))warnings.push("Ebene "+(j+1)+": sehr dünne Konturen");
 const rgba=new Uint8ClampedArray(m.length*4);for(let i=0;i<m.length;i++){rgba.fill(m[i]?0:255,i*4,i*4+3);rgba[i*4+3]=255}
 const contours=traceContours(rgba,nw,nh,128,2,true);
 if(contours.length>1)warnings.push("Ebene "+(j+1)+": "+contours.length+" getrennte Teile");if(!contours.length)warnings.push("Ebene "+(j+1)+": leer");const items=[];for(const c of contours){items.push(nextShapes.length);nextShapes.push(c)}
 nextLayers.unshift({name:j===0?"Grundsilhouette":j===count-1?"Feindetails":"Formebene "+j,thickness:thick,gap:j?gap:0,color:colors[j%colors.length],items});
 }
 shapes=nextShapes.map(s=>s.map(c=>c.map(([x,y])=>[x-pad,y-pad])));layers=nextLayers;w=iw;h=ih;active=0;$("view").value="explode";render();
 $("status").textContent=count+" Layer · Bautiefe "+(count*thick+(count-1)*gap)+" mm. "+(warnings.length?warnings.join(" | "):"Keine getrennten Teile erkannt.")+" Vor dem Schnitt Konturen und Stege prüfen.";
 }catch(e){$("status").textContent=e.message}finally{URL.revokeObjectURL(url);btn.disabled=false}
};
