import {state,save,flushCloudSave,getPapierkramImportClient} from "./storage.js?v=7.2";
import {uid} from "./utils.js?v=7.2";
import {renderCustomers} from "./customers.js?v=7.4";

let source=[],comparison=null,loading=false;
const el=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const txt=v=>String(v??"").trim();
const key=v=>txt(v).toLocaleLowerCase("de-DE").replace(/\s+/g," ").replace(/[.,]/g,"");
const nonempty=v=>v!==null&&v!==undefined&&txt(v)!=="";
const isPaymentProvider=c=>/^(?:c24(?:\s|\b)|paypal(?:\s|\b|\())/i.test(txt(c.companyName));
const ignore=c=>isPaymentProvider(c)||["lieferant","kein_kunde"].includes(c.classification);
const fieldNames={companyName:"Kundenname",contactPerson:"Ansprechpartner",street:"Straße",postalCode:"PLZ",city:"Ort",email:"E-Mail",phone:"Telefon",papierkramCustomerNumber:"Papierkram-Kundennummer"};
const fields=["contactPerson","street","postalCode","city","email","phone","papierkramCustomerNumber"];
const invoiceNumber=c=>Number.isSafeInteger(c?.invoiceCount)&&c.invoiceCount>=0?c.invoiceCount:null;
const invoiceText=c=>invoiceNumber(c)===null?"nicht ermittelbar":invoiceNumber(c)+" Rechnung"+(invoiceNumber(c)===1?"":"en");

const getPersons=c=>Array.isArray(c?.contactPersons)?c.contactPersons.filter(p=>p&&nonempty(p.name)).map(p=>({name:txt(p.name),position:txt(p.position),phone:txt(p.phone),mobile:txt(p.mobile),email:txt(p.email)})):[];
const personKey=p=>key(p.name);
const missingPersons=(remote,existing)=>getPersons(remote).filter(p=>!(existing.contactPersons||[]).some(e=>personKey(e)===personKey(p)));

// Confirmed by the owner from Papierkram screenshots. Restricted by exact display name AND customer number.
const confirmedAliases=[
 {local:"dhs gmbh",remote:"dhs gmbh · dachdeckerei",number:"K-00022",rename:false},
 {local:"spranger gmbh",remote:"autohaus spranger gmbh",number:"K-00016",rename:true},
 {local:"katja kempf",remote:"katja balcar",number:"K-00029",rename:true},
 {local:"arnold marek",remote:"marek arnold",number:"K-00025",rename:true}
];
const confirmedAlias=(remote,local)=>confirmedAliases.find(a=>key(a.local)===key(local.companyName)&&key(a.remote)===key(remote.companyName)&&key(a.number)===key(remote.customerNumber));
const status=(message,error=false)=>{const box=el("papierkramImportStatus");if(box){box.textContent=message;box.style.color=error?"#ff9999":"";}};

// Match confidently by persistent ID, otherwise by unique name and compatible address.
// A shared email alone can be a family/company mailbox: always require manual review.
function compareOne(remote,local){
 if(nonempty(local.papierkramId)&&txt(local.papierkramId)===txt(remote.papierkramId))return "exact";
 const sameName=key(remote.companyName)&&key(remote.companyName)===key(local.companyName);
 const knownAlias=confirmedAlias(remote,local);
 if(nonempty(local.papierkramId)&&txt(local.papierkramId)!==txt(remote.papierkramId))return "none";
 const zipConflict=nonempty(remote.postalCode)&&nonempty(local.postalCode)&&key(remote.postalCode)!==key(local.postalCode);
 const streetConflict=nonempty(remote.street)&&nonempty(local.street)&&key(remote.street)!==key(local.street);
 if(sameName||knownAlias)return zipConflict||streetConflict?"possible":"exact";
 if(nonempty(remote.email)&&nonempty(local.email)&&key(remote.email)===key(local.email))return "possible";
 return "none";
}
function reconcile(){
 const local=state.customers||[];
 const taken=new Map(),rows=[];
 for(const remote of source){
  const strict=local.filter(c=>compareOne(remote,c)==="exact");
  const possible=local.filter(c=>compareOne(remote,c)==="possible");
  if(ignore(remote)){
   rows.push({...remote,kind:isPaymentProvider(remote)?"payment":"supplier",localId:null,changes:[]});continue;
  }
  if(strict.length===1 && !taken.has(String(strict[0].id))){
   const existing=strict[0];
   taken.set(String(existing.id),remote.papierkramId);
   const changes=fields.filter(f=>!nonempty(existing[f])&&nonempty(f==="papierkramCustomerNumber"?remote.customerNumber:remote[f]))
     .map(f=>({field:f,value:txt(f==="papierkramCustomerNumber"?remote.customerNumber:remote[f])}));
   if(!nonempty(existing.papierkramId))changes.unshift({field:"papierkramId",value:txt(remote.papierkramId)});
   if(nonempty(existing.papierkramId)&&txt(existing.papierkramId)===txt(remote.papierkramId)){
    for(const field of ["street","postalCode","city"]){
     if(nonempty(existing[field])&&nonempty(remote[field])&&txt(existing[field])!==txt(remote[field]))
      changes.push({field,oldValue:txt(existing[field]),value:txt(remote[field]),addressCorrection:true});
    }
   }
   const additions=missingPersons(remote,existing);
   if(additions.length)changes.push({field:"contactPersons",value:additions});
   const invoiceTotal=invoiceNumber(remote);
   if(invoiceTotal!==null&&existing.papierkramInvoiceCount!==invoiceTotal){changes.push({field:"papierkramInvoiceCount",value:invoiceTotal});if(remote.invoiceCountCheckedAt)changes.push({field:"papierkramInvoiceCheckedAt",value:remote.invoiceCountCheckedAt});}


   const alias=confirmedAlias(remote,existing);
   if(alias?.rename&&key(existing.companyName)!==key(remote.companyName))changes.push({field:"companyName",oldValue:txt(existing.companyName),value:txt(remote.companyName),confirmedAlias:true});
   rows.push({...remote,kind:changes.length?"update":"same",localId:String(existing.id),changes});continue;
  }
  if(strict.length||possible.length){
   rows.push({...remote,kind:"review",localId:null,changes:[],suggestions:[...strict,...possible].map(c=>c.companyName)});
   continue;
  }
  if(remote.classification==="unbekannt"){
   rows.push({...remote,kind:"review",localId:null,changes:[],suggestions:[]});continue;
  }
  rows.push({...remote,kind:"new",localId:null,changes:[]});
 }
 const unmatched=local.filter(c=>!taken.has(String(c.id))&&!isPaymentProvider(c)&&!["lieferant","kein_kunde"].includes(String(c.classification||"").toLowerCase())).map(c=>{
  const ambiguous=rows.some(r=>r.kind==="review"&&local.some(x=>String(x.id)===String(c.id)&&compareOne(r,x)!=="none"));
  return {...c,matchState:ambiguous?"unbestätigte Zuordnung":"nur im Kalkulator"};
 });
 return {rows,unmatched};
}
function address(c){return [c.street,[c.postalCode,c.city].filter(Boolean).join(" "),c.email,c.phone].filter(nonempty).join(" · ")||"Keine weiteren Angaben";}
const labels={new:"Neu",update:"Aktualisieren",same:"Aktuell",review:"Zuordnen / prüfen",supplier:"Lieferant",payment:"Zahlungsdienstleister"};
function render(){
 comparison=reconcile();
 const {rows,unmatched}=comparison;
 const count=kind=>rows.filter(r=>r.kind===kind).length;
 status(count("new")+" neue · "+count("update")+" zu aktualisieren · "+count("same")+" aktuell · "+count("review")+" prüfen · "+unmatched.length+" nur im Kalkulator/ungeklärt");
 const box=el("papierkramImportPreview");
 const groups=[["update","Änderungen und Ergänzungen"],["new","Neue Kunden übernehmen"],["review","Unklare Zuordnung – manuell prüfen"],["same","Bereits vollständig / unverändert"]];
 let html='<div class="pk-toolbar"><button type="button" class="secondary small" id="pkSelectSuggested">Neue und Ergänzungen auswählen</button><button type="button" class="secondary small" id="pkSelectNone">Alle abwählen</button></div>';
 for(const [kind,title] of groups){
  const items=rows.filter(r=>r.kind===kind);
  if(!items.length)continue;
  html+='<details class="pk-group" '+(["new","update","review"].includes(kind)?"open":"")+'><summary>'+esc(title)+' <b>'+items.length+'</b></summary><div class="pk-list">';
  for(const c of items){
   const canSelect=["new","update"].includes(kind);
   const correction=c.changes?.some(x=>x.addressCorrection);
   const explanation=correction?"Postanschrift prüfen":kind==="update"?"Ergänzung: "+c.changes.map(x=>x.field==="contactPersons"?"Ansprechpartner ("+x.value.length+")":x.field==="papierkramInvoiceCount"?"Rechnungsanzahl":x.field==="papierkramInvoiceCheckedAt"?"Abgleichzeitpunkt":fieldNames[x.field]||"Papierkram-ID").join(", "):kind==="review"?(c.suggestions?.length?"Mögliche bestehende Akte: "+c.suggestions.join(", "):"Papierkram-Typ nicht eindeutig: bitte prüfen"):"";
   html+='<div class="pk-row"><input type="checkbox" class="pkChoice" value="'+esc(c.papierkramId)+'" aria-label="'+esc(c.companyName)+' auswählen" '+(!canSelect?"disabled":correction?'data-manual="true"':"checked")+'><div class="pk-identity"><div class="pk-name">'+esc(c.companyName)+'</div><div class="pk-address">'+esc(address(c))+'</div>'+(explanation?'<div class="pk-explain">'+esc(explanation)+'</div>':"")+(kind==="update"?'<div class="pk-changes">'+c.changes.map(x=>'<span>'+esc(x.field==="contactPersons"?"Weitere Ansprechpartner":x.field==="papierkramInvoiceCount"?"Rechnungsanzahl":x.field==="papierkramInvoiceCheckedAt"?"Zuletzt geprüft":fieldNames[x.field]||"Papierkram-ID")+': <b>'+(x.addressCorrection?esc(x.oldValue)+' → ':'')+esc(x.field==="contactPersons"?x.value.map(p=>[p.name,p.position].filter(Boolean).join(" · ")).join(", "):x.value)+'</b></span>').join("")+'</div>':"")+'</div><span class="pk-status pk-status-'+esc(kind)+'">'+esc(correction?"Adresse prüfen":labels[kind])+'</span></div>';
  }
  html+='</div></details>';
 }
 html+='<details class="pk-group" open><summary>Im Kalkulator vorhanden, in Papierkram nicht eindeutig gefunden <b>'+unmatched.length+'</b></summary>';
 html+='<p class="pk-help">Diese Kunden werden nicht gelöscht. Bei ähnlichen Einträgen bitte die Zuordnung manuell prüfen.</p><div class="pk-list">';
 for(const c of unmatched)html+='<div class="pk-row"><span class="pk-blank">•</span><div class="pk-identity"><div class="pk-name">'+esc(c.companyName)+'</div><div class="pk-address">'+esc(address(c))+'</div></div><span class="pk-status pk-status-review">'+esc(c.matchState)+'</span></div>';
 html+=unmatched.length?"":"<p class='pk-help'>Alle vorhandenen Kunden konnten eindeutig zugeordnet werden.</p>";
 html+='</div></details>';
 html+='<p class="pk-help">Abweichende Postanschriften bitte einzeln auswählen. Projekte, Warnungen und interne Einstellungen bleiben erhalten. Die ausdrücklich bestätigten Namenskorrekturen (Spranger, Katja und Arnold) werden vor dem Speichern angezeigt und erst nach Bestätigung übernommen. Unklare Zuordnungen bleiben unberührt.</p>';
 html+='<button type="button" class="primary" id="pkConfirm">Ausgewählte Änderungen übernehmen</button>';
 box.innerHTML=html;
 el("pkSelectSuggested").onclick=()=>box.querySelectorAll(".pkChoice:not(:disabled):not([data-manual])").forEach(x=>x.checked=true);
 el("pkSelectNone").onclick=()=>box.querySelectorAll(".pkChoice").forEach(x=>x.checked=false);
 el("pkConfirm").onclick=importSelected;
}
async function importSelected(){
 const selected=new Set([...document.querySelectorAll("#papierkramImportPreview .pkChoice:checked")].map(x=>x.value));
 const chosen=comparison.rows.filter(r=>selected.has(String(r.papierkramId))&&["new","update"].includes(r.kind));
 if(!chosen.length){status("Keine Änderungen ausgewählt.",true);return;}
 const adds=chosen.filter(x=>x.kind==="new").length,updates=chosen.filter(x=>x.kind==="update").length;
 const renamed=chosen.flatMap(x=>x.changes||[]).filter(c=>c.field==="companyName"&&c.confirmedAlias);
 const corrections=chosen.flatMap(r=>r.changes.filter(x=>x.addressCorrection).map(x=>r.companyName+" · "+fieldNames[x.field]+" von "+x.oldValue+" auf "+x.value));
 if(!confirm(adds+" neue Kunden anlegen und bei "+updates+" bestehenden Kunden Angaben aktualisieren?"+(corrections.length?"\nPostanschrift ändern?\n"+corrections.join("\n"):"")+(renamed.length?"\nDavon "+renamed.length+" bestätigte Namenskorrekturen: "+renamed.map(c=>c.oldValue+" → "+c.value).join("; "):"")))return;
 const button=el("pkConfirm");button.disabled=true;
 const previous=structuredClone(state.customers||[]);
 try{
  // Fail closed on state changes since the preview instead of updating an uncertain match.
  const current=reconcile();
  if(chosen.some(x=>{
   const recent=current.rows.find(y=>y.papierkramId===x.papierkramId);
   return !recent||recent.kind!==x.kind||recent.localId!==x.localId||JSON.stringify(recent.changes)!==JSON.stringify(x.changes);
  }))throw Error("Der Kundenbestand hat sich geändert. Bitte neu abgleichen.");
  for(const x of chosen){
   if(ignore(x))throw Error("Lieferanten oder Zahlungsdienstleister sind nicht importierbar.");
   if(x.kind==="new"){
    state.customers.push({
     id:uid(),companyName:x.companyName,contactPerson:x.contactPerson||"",street:x.street||"",postalCode:x.postalCode||"",city:x.city||"",phone:x.phone||"",email:x.email||"",
     papierkramId:x.papierkramId,papierkramCustomerNumber:x.customerNumber||"",papierkramInvoiceCount:invoiceNumber(x),papierkramInvoiceCheckedAt:x.invoiceCountCheckedAt||null,contactPersons:getPersons(x),source:"papierkram",rating:0,
     regular:false,vip:false,blocked:false,standardDiscount:{type:"percent",value:0},minimumFee:null,priceReason:"other",priceReasonText:"",
     warnings:[],notes:[],timeline:[],payment:{status:"unknown",notes:""},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),
     extensions:{attachments:[],images:[],phoneNotes:[],emails:[],reminders:[]}
    });
   }else{
    const c=state.customers.find(z=>String(z.id)===x.localId);
    if(!c)throw Error("Bestehende Kundenakte nicht mehr vorhanden.");
    for(const change of x.changes){
     if(change.field==="papierkramInvoiceCount"){
      if(Number.isSafeInteger(change.value)&&change.value>=0)c.papierkramInvoiceCount=change.value;
     }else if(change.field==="papierkramInvoiceCheckedAt"){
      c.papierkramInvoiceCheckedAt=change.value;
     }else if(change.field==="contactPersons") {
      const currentPeople=Array.isArray(c.contactPersons)?c.contactPersons:[];
      const added=change.value.filter(p=>!currentPeople.some(q=>personKey(q)===personKey(p)));
      c.contactPersons=[...currentPeople,...added];
     }else if(change.field==="companyName"&&change.confirmedAlias){
      const verified=confirmedAlias(x,c);
      if(!verified?.rename||key(c.companyName)!==key(change.oldValue)||key(x.companyName)!==key(change.value))throw Error("Namenskorrektur nicht eindeutig. Bitte den Abgleich erneut starten.");
      c.companyName=change.value;
     }else if(change.addressCorrection&&["street","postalCode","city"].includes(change.field)){
      c[change.field]=change.value;
     }else if(!nonempty(c[change.field]))c[change.field]=change.value;
    }
    c.updatedAt=new Date().toISOString();
    if(!Array.isArray(c.timeline))c.timeline=[];
    c.timeline.unshift({id:uid(),type:"system",title:"Kundendaten mit Papierkram abgeglichen",description:x.changes.map(y=>y.field==="contactPersons"?"Ansprechpartner":y.field==="papierkramInvoiceCount"?"Rechnungsanzahl":y.field==="papierkramInvoiceCheckedAt"?"Rechnungsabgleich":fieldNames[y.field]||"Papierkram-ID").join(", "),createdAt:new Date().toISOString()});
   }
  }
  const saved=await flushCloudSave();
  if(!saved)throw Error("Cloud-Speichern nicht bestätigt.");
  save();renderCustomers();render();
  status(adds+" neue Kunden und "+updates+" Kundenakten erfolgreich synchronisiert.");
 }catch(error){state.customers=previous;status("Übernahme fehlgeschlagen: "+error.message,true);}
 finally{button.disabled=false;}
}
export function initializePapierkramImport(){
 const btn=el("papierkramImportStart");if(!btn||btn.dataset.ready)return;
 btn.dataset.ready="1";
 btn.onclick=async()=>{
  if(loading)return;loading=true;btn.disabled=true;source=[];comparison=null;el("papierkramImportPreview").innerHTML="";
  status("Papierkram-Kundendaten werden gelesen …");
  try{
   const client=await getPapierkramImportClient();
   const {data,error}=await client.functions.invoke("papierkram-customers",{body:{}});
   if(error){let detail=error.message||String(error);try{const body=await error.context?.json?.();if(body?.error)detail=body.error;}catch{}throw Error(detail);}
   if(data?.error)throw Error(data.error);
   if(!Array.isArray(data?.customers))throw Error("Ungültiges API-Antwortformat");
   source=data.customers.filter(c=>c?.papierkramId&&c?.companyName);
   render();
  }catch(error){status("Abruf fehlgeschlagen: "+error.message,true);}
  finally{loading=false;btn.disabled=false;}
 };
 document.addEventListener("dla:security-reset",()=>{source=[];comparison=null;el("papierkramImportPreview").innerHTML="";status("");});
}