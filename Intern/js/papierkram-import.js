import {state,save,flushCloudSave,getPapierkramImportClient} from "./storage.js?v=7.2";
import {uid} from "./utils.js?v=7.2";
import {renderCustomers} from "./customers.js?v=7.2";
let candidates=[];
const el=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const key=v=>String(v??"").trim().toLocaleLowerCase("de-DE").replace(/\s+/g," ");
const status=(msg,err=false)=>{el("papierkramImportStatus").textContent=msg;el("papierkramImportStatus").style.color=err?"#ff9999":""};
const relation=(a,b)=>{
 if(b.papierkramId&&String(a.papierkramId)===String(b.papierkramId))return "duplicate";
 if(a.email&&b.email&&key(a.email)===key(b.email))return "review";
 if(key(a.companyName)===key(b.companyName))return (!a.postalCode||!b.postalCode||key(a.postalCode)===key(b.postalCode))?"duplicate":"review";
 return "new";
};
function preview(){
 const box=el("papierkramImportPreview"),existing=state.customers||[];
 candidates=candidates.map(c=>{
  const result=existing.map(e=>relation(c,e));
  return {...c,status:result.includes("duplicate")?"duplicate":result.includes("review")?"review":["lieferant","kein_kunde"].includes(c.classification)?"supplier":c.classification==="kunde"||c.classification==="beides"?"new":"review"};
 });
 const count=s=>candidates.filter(c=>c.status===s).length;
 status(count("new")+" neue · "+count("duplicate")+" vorhanden · "+count("review")+" prüfen · "+count("supplier")+" Lieferanten");
 box.innerHTML='<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px"><button type="button" class="secondary small" id="pkAll">Neue auswählen</button><button type="button" class="secondary small" id="pkNone">Alle abwählen</button></div><div style="max-height:420px;overflow:auto;display:grid;gap:7px">'+candidates.map(c=>
 '<label style="display:flex;gap:10px;padding:10px;border:1px solid #405060;border-radius:10px;align-items:flex-start"><input type="checkbox" class="pkChoice" value="'+esc(c.papierkramId)+'" '+(c.status==="new"?"checked":"")+' '+(["supplier","duplicate"].includes(c.status)?"disabled":"")+'><span style="flex:1;min-width:0"><b>'+esc(c.companyName)+'</b><small style="display:block;opacity:.8">'+esc([c.street,c.postalCode,c.city,c.email].filter(Boolean).join(" · "))+'</small></span><small>'+esc(({new:"NEU",duplicate:"VORHANDEN",review:"PRÜFEN",supplier:"LIEFERANT"})[c.status])+'</small></label>'
 ).join("")+'</div><p class="tool-intro">„Prüfen“ ist nicht vorausgewählt. Bestehende Datensätze werden niemals überschrieben.</p><button class="primary" type="button" id="pkConfirm">Ausgewählte Kunden übernehmen</button>';
 el("pkAll").onclick=()=>box.querySelectorAll(".pkChoice").forEach(x=>x.checked=candidates.some(c=>c.papierkramId===x.value&&c.status==="new"));
 el("pkNone").onclick=()=>box.querySelectorAll(".pkChoice").forEach(x=>x.checked=false);
 el("pkConfirm").onclick=async()=>{
  const selected=new Set([...box.querySelectorAll(".pkChoice:checked")].map(x=>x.value));
  const rows=candidates.filter(c=>selected.has(c.papierkramId));
  if(!rows.length){status("Keine Kunden ausgewählt.",true);return}
  if(rows.some(c=>c.status==="review")&&!confirm("Mögliche Dubletten ausgewählt. Sind diese Kunden wirklich neu?"))return;
  if(!confirm(rows.length+" neue Kundenakten aus Papierkram übernehmen?"))return;
  const btn=el("pkConfirm");btn.disabled=true;
  const old=structuredClone(state.customers||[]);
  try{
   if(rows.some(c=>old.some(e=>relation(c,e)!=="new")))throw Error("Kundenbestand hat sich geändert. Bitte neu abgleichen.");
   const imported=rows.map(c=>({id:uid(),companyName:c.companyName,contactPerson:c.contactPerson||"",street:c.street||"",postalCode:c.postalCode||"",city:c.city||"",phone:c.phone||"",email:c.email||"",papierkramId:c.papierkramId,papierkramCustomerNumber:c.customerNumber||"",source:"papierkram",rating:0,regular:false,vip:false,blocked:false,standardDiscount:{type:"percent",value:0},minimumFee:null,priceReason:"other",priceReasonText:"",warnings:[],notes:[],timeline:[],payment:{status:"unknown",notes:""},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),extensions:{attachments:[],images:[],phoneNotes:[],emails:[],reminders:[]}}));
   state.customers=[...old,...imported];
   const stored=await flushCloudSave();
   if(!stored)throw Error("Cloud-Speichern nicht möglich");
   save();
   candidates=[];box.innerHTML="";renderCustomers();
   status(imported.length+" Kunden erfolgreich in Supabase gespeichert.");
  }catch(e){state.customers=old;status("Übernahme fehlgeschlagen: "+e.message,true)}
  finally{btn.disabled=false}
 };
}
export function initializePapierkramImport(){
 const btn=el("papierkramImportStart");if(!btn||btn.dataset.ready)return;
 btn.dataset.ready="1";
 btn.onclick=async()=>{
  btn.disabled=true;candidates=[];el("papierkramImportPreview").innerHTML="";
  status("Papierkram wird gelesen …");
  try{
   const client=await getPapierkramImportClient();
   const {data,error}=await client.functions.invoke("papierkram-customers",{body:{}});
   if(error){let detail=error.message||String(error);try{const body=await error.context?.json?.();if(body?.error)detail=body.error;}catch{}throw Error(detail);}
   if(data?.error)throw Error(data.error);
   if(!Array.isArray(data?.customers))throw Error("Ungültiges API-Antwortformat");
   candidates=data.customers.filter(c=>c?.papierkramId&&c?.companyName);
   preview();
  }catch(e){status("Abruf fehlgeschlagen: "+e.message,true)}
  finally{btn.disabled=false}
 };
 document.addEventListener("dla:security-reset",()=>{candidates=[];el("papierkramImportPreview").innerHTML="";status("")});
}