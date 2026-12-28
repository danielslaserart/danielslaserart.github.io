import { $, num, euro, uid, esc } from "./utils.js?v=7.2";
import { state, save, flushCloudSave, defaults } from "./storage.js?v=7.2";
import { materialSelections, resolveMaterialSelection } from "./materials.js?v=7.5";
import { renderCalculatorProfiles } from "./processing-profiles.js?v=7.2";
import { renderProjects } from "./projects.js?v=7.2";
import { appConfirm, appAlert } from "./dialogs.js?v=7.2";
import { readAgreementForm, updateAgreementFormState, confirmUnderCostAgreement, normalizeAgreementFields } from "./customer-price-history.js?v=7.2";
import { getPriceLadderData, renderPriceLadder } from "./price-ladder.js?v=7.2";
import { renderProjectPositions, bindProjectPositions, projectPositions, normalizePosition, positionTotals, materialPlan, splitMarkup } from "./project-positions.js?v=7.2";
let editingProjectId=null;
let calculatorPositionProject={module:"3d",positions:[]};
export function getOrderType(){return document.querySelector('input[name="orderType"]:checked')?.value||"own";}
function getCustomerSettings(){
  const saved=state.settings.customerObject||{};
  return {...defaults.settings.customerObject,...saved,baseFee:num(saved.baseFee)>0?num(saved.baseFee):defaults.settings.customerObject.baseFee,
    difficulties:{...defaults.settings.customerObject.difficulties,...(saved.difficulties||{})},risks:{...defaults.settings.customerObject.risks,...(saved.risks||{})}};
}
export function suggestedRiskSurcharge(value,settings=getCustomerSettings()){
  const v=Math.max(0,num(value)),r=settings.risks||{};
  if(v<50)return num(r.under50);
  if(v<=100)return num(r.from50To100);
  if(v<=250)return num(r.from100To250);
  if(v<=500)return num(r.from250To500);
  return num(r.over500);
}
export function paintingSurcharge(coats=0,customFee=0,baseFee=state.settings?.paintBaseFee??4){
  if(String(coats)==="custom")return Math.max(0,num(customFee));
  const count=Math.max(0,Math.min(3,Math.floor(num(coats))));
  const base=Math.max(0,num(baseFee));
  return count>0?base*(1+(count-1)*.45):0;
}
export function individualizationSurcharge(level="none",fees=state.settings?.individualizationFees){
  const configured={...defaults.settings.individualizationFees,...(fees||{})};
  return Math.max(0,num(configured[level]??0));
}
export function glueSurcharge(enabled=false,size="medium",count=1,fees=state.settings?.glueFees){
  if(!enabled)return 0;
  const configured={...defaults.settings.glueFees,...(fees||{})};
  return Math.max(0,num(configured[size]??configured.medium))*Math.max(1,Math.floor(num(count)||1));
}
export function computePriceBreakdown(parts={}){
  const orderType=parts.orderType||"own";
  if(orderType==="customerObject"){
    const material=Math.max(0,num(parts.material));
    const baseFee=Math.max(0,num(parts.baseFee));
    const machine=Math.max(0,num(parts.machine));
    const work=Math.max(0,num(parts.work));
    const risk=Math.max(0,num(parts.risk));
    const express=Math.max(0,num(parts.express));
    const furtherSurcharges=Math.max(0,num(parts.furtherSurcharges));
    const paintFee=Math.max(0,num(parts.paintFee));
    const sandFee=Math.max(0,num(parts.sandFee));
    const glueFee=Math.max(0,num(parts.glueFee));
    const solderFee=Math.max(0,num(parts.solderFee));
    const difficultyPercent=Math.max(0,num(parts.difficultyPercent));
    const extra=Math.max(0,num(parts.extra));
    const difficulty=(baseFee+furtherSurcharges)*difficultyPercent/100;
    const cost=material+machine+work+extra;
    const calculatedWorkPrice=baseFee+furtherSurcharges+paintFee+sandFee+glueFee+solderFee+difficulty+risk+express;
    const subtotalBeforeMinimum=cost+calculatedWorkPrice;
    const minimum=Math.max(0,num(parts.minimumPrice));
    const minimumApplied=subtotalBeforeMinimum<minimum;
    const subtotal=Math.max(subtotalBeforeMinimum,minimum)+(parts.materialPlan?.markup||0);
    const profitPercent=Math.max(0,num(parts.profitPercent));
    const {profitMarkup,standardBase,standardMarkup}=splitMarkup(subtotal,profitPercent);
    const calculated=subtotal+profitMarkup;
    const recommended=parts.roundFn?parts.roundFn(calculated):calculated;
    return {material,consumables:0,baseFee,furtherSurcharges,paintFee,sandFee,glueFee,solderFee,machine,work,extra,reserve:0,difficulty,risk,express,
      cost,calculatedWorkPrice,subtotalBeforeMinimum,subtotal,priceBeforeProfit:subtotal,profitPercent,profitMarkup,standardBase,standardMarkup,materialPlan:parts.materialPlan,
      calculated,minimum,minimumApplied,sale:recommended,profit:Math.max(0,recommended-cost)};
  }
  const material=Math.max(0,num(parts.material)),consumables=Math.max(0,num(parts.consumables)),machine=Math.max(0,num(parts.machine)),work=Math.max(0,num(parts.work)),extra=Math.max(0,num(parts.extra)),paintFee=Math.max(0,num(parts.paintFee)),sandFee=Math.max(0,num(parts.sandFee)),glueFee=Math.max(0,num(parts.glueFee)),solderFee=Math.max(0,num(parts.solderFee)),express=Math.max(0,num(parts.express)),individualization=Math.max(0,num(parts.individualization));
  const direct=material+consumables+machine+work+extra;
  const overhead=direct*Math.max(0,num(parts.overheadPercent))/100;
  const base=direct+overhead;
  const reserve=base*Math.max(0,num(parts.reservePercent))/100;
  const cost=base+reserve;
  const subtotal=cost+(parts.materialPlan?.markup||0)+paintFee+sandFee+glueFee+solderFee+express;
  const profitPercent=Math.max(0,num(parts.profitPercent));
  const {profitMarkup,standardBase,standardMarkup}=splitMarkup(subtotal,profitPercent);
  const calculated=subtotal+profitMarkup+individualization;
  const sale=parts.roundFn?parts.roundFn(calculated):calculated;
  return {material,consumables,machine,work,extra,paintFee,sandFee,glueFee,solderFee,express,individualization,reserve,cost,calculatedWorkPrice:paintFee+sandFee+glueFee+solderFee+express,subtotal,
    priceBeforeProfit:subtotal,profitPercent,profitMarkup,standardBase,standardMarkup,materialPlan:parts.materialPlan,sale,profit:Math.max(0,sale-cost),
    baseFee:0,difficulty:0,risk:0,calculated,minimum:0,minimumApplied:false};
}
export function computePriceRecommendations(parts={}){
  const withWork=computePriceBreakdown(parts);
  const withoutWork=computePriceBreakdown({...parts,work:0});
  const tiers=breakdown=>({
    low:parts.roundFn?parts.roundFn(breakdown.sale*.8):breakdown.sale*.8,
    optimal:breakdown.sale,
    premium:parts.roundFn?parts.roundFn(breakdown.sale*1.2):breakdown.sale*1.2
  });
  const withWorkTiers=tiers(withWork);
  const laborCosts=Math.max(0,num(withWork.work));
  const withoutWorkTiers={low:Math.max(0,withWorkTiers.low-laborCosts),optimal:Math.max(0,withWorkTiers.optimal-laborCosts),premium:Math.max(0,withWorkTiers.premium-laborCosts)};
  withoutWork.sale=withoutWorkTiers.optimal;
  return {withWork,withoutWork,withWorkTiers,withoutWorkTiers};
}
export function getTimerSeconds(){
  const timer=state.timer||defaults.timer;
  const runningExtra=timer.running&&timer.startedAt?Math.max(0,Math.floor((Date.now()-new Date(timer.startedAt).getTime())/1000)):0;
  return Math.max(0,Math.floor(num(timer.elapsed)+runningExtra));
}
export function updateTimerDisplay(){
  const total=getTimerSeconds();
  const h=String(Math.floor(total/3600)).padStart(2,"0");
  const m=String(Math.floor((total%3600)/60)).padStart(2,"0");
  const sec=String(total%60).padStart(2,"0");
  if($("workTimerDisplay")) $("workTimerDisplay").textContent=`${h}:${m}:${sec}`;
  if($("timerToggleBtn")) $("timerToggleBtn").textContent=state.timer?.running?"⏸ Pause":"▶ Start";
}
export function setTimerSeconds(seconds=0){
  state.timer={running:false,startedAt:null,elapsed:Math.max(0,Math.floor(num(seconds)))};
  updateTimerDisplay();
}
export function toggleTimer(){
  state.timer={...defaults.timer,...(state.timer||{})};
  if(state.timer.running){
    state.timer.elapsed=getTimerSeconds();
    state.timer.running=false;
    state.timer.startedAt=null;
  }else{
    state.timer.running=true;
    state.timer.startedAt=new Date().toISOString();
  }
  updateTimerDisplay();
}
setInterval(()=>{if(state.timer?.running)updateTimerDisplay()},1000);
export function machineOptions(type,selected=""){
  selected=selected||state.settings.defaultMachine||"";
  const list=(state.machines||[]).filter(m=>m.type===type&&m.active!==false);
  return `<option value="">Keine Maschine ausgewählt</option>`+list.map(m=>`<option value="${m.id}" ${m.id===selected?"selected":""}>${esc(m.name)}</option>`).join("");
}
function plotterMachineOptions(selected=""){
  const list=(state.machines||[]).filter(m=>m.active!==false&&(/plot|vinyl|textil/i.test(String(m.type))||/silhouette\s+cameo\s*4/i.test(String(m.name))));
  const preferred=selected||list.find(m=>/silhouette\s+cameo\s*4/i.test(String(m.name)))?.id||"";
  return `<option value="">Keine Maschine ausgewählt</option>`+list.map(m=>`<option value="${m.id}" ${m.id===preferred?"selected":""}>${esc(m.name)}</option>`).join("");
}
function getMachine(){
  const id=$("machineSelect")?.value;
  return (state.machines||[]).find(m=>m.id===id)||null;
}
export function captureCalculatorFields(){
  const fields={};
  document.querySelectorAll("#calcForm input,#calcForm select,#calcForm textarea").forEach(el=>{if(el.id)fields[el.id]=el.type==="checkbox"?String(el.checked):el.value;});
  return fields;
}
function buildCalculationSnapshot({breakdown,sale,cost,machine,orderType,customerProcess,fields,positions}){
  const customerSettings=getCustomerSettings();
  return {
    version:1,
    calculatorType:orderType==="customerObject"?"customerObject":orderType==="service"?"service":"main",
    sourceModule:"calculator",
    module:state.activeModule,
    orderType,
    materialSource:orderType==="own"?"own":"customer",
    customerObjectProcess:customerProcess,
    machineId:machine?.id||"",
    materialId:$("matMain")?.value||"",
    fields:structuredClone(fields||captureCalculatorFields()),
    positions:structuredClone(positions||getCalculatorPositions()),
    consumables:structuredClone(consumableSelections),
    productSize,
    workSeconds:getTimerSeconds(),
    pricingSettings:{
      overhead:num(state.settings.overhead),
      rounding:num(state.settings.rounding),
      baseFee:num(customerSettings.baseFee),
      minimumPrice:num(customerSettings.minimumPrice),
      difficultyPercent:num(customerSettings.difficulties?.[$("difficulty")?.value||"normal"]),
      profitPercent:num((fields||{})?.profit??$("profit")?.value??state.settings.profit),
      reservePercent:num((fields||{})?.reserve??$("reserve")?.value??state.settings.reserve)
    },
    results:{
      materialCosts:num(breakdown.material),
      machineCosts:num(breakdown.machine),
      workCosts:num(breakdown.work),
      additionalCosts:num(breakdown.extra),
      individualization:num(breakdown.individualization),
      calculatedSelfCosts:cost,
      calculatedPrice:sale,
      profit:num(breakdown.profit)
    },
    createdAt:new Date().toISOString()
  };
}
export function applyCalculatorFields(fields={}){
  Object.entries(fields).forEach(([id,value])=>{const el=$(id);if(!el)return;if(el.type==="checkbox")el.checked=value===true||value==="true"||value==="on"||value===1;else el.value=value;});
  if($("riskSurcharge")&&fields.riskSurcharge!==""&&fields.riskSurcharge!=null)$("riskSurcharge").dataset.manual="true";
  calculate();
}
export const titles={ "3d":"3D-Druck","laser":"Laser","vinyl":"Vinylfolie","textil":"Textilfolie" };
function options(area){
  const items=materialSelections(area,"main");
  return `<option value="">Material auswählen</option>`+items.map(m=>`<option value="${m.id}" ${m.id===state.settings.defaultMaterial?"selected":""}>${m.favorite||m.baseMaterial?.favorite?"★ ":""}${esc(m.name)} – ${euro(m.unitPrice)}/${esc(m.unit)}</option>`).join("");
}
function infoRow(label,id,unit){
  return `<div class="info-line">${label}: <strong id="${id}">0,00 €</strong> ${unit||""}</div>`;
}


let consumableSelections=[];
let productSize="medium";
function moduleApplies(mat,type=state.activeModule){return (mat.consumableModules||["3d","laser","vinyl","textil"]).includes(type);}
function sizeFactor(mat,size=productSize){
  if(size==="custom")return 1;
  return num(mat.sizeFactors?.[size])||({small:0.5,medium:1,large:2}[size]||1);
}
function defaultQty(mat,size=productSize){
  if(size==="custom")return num(mat.consumptionLevels?.medium)||num(mat.defaultConsumption);
  return num(mat.consumptionLevels?.[size])||num(mat.defaultConsumption);
}
function updateOrderAssistantUI(){
  const orderType=getOrderType(),noMaterial=orderType!=="own";
  $("customerObjectIntro")?.classList.toggle("hidden",orderType!=="customerObject");
  document.querySelector(".product-size-section")?.classList.toggle("hidden",noMaterial);
  document.querySelector(".consumables-section")?.classList.toggle("hidden",noMaterial);
  document.querySelector(".tabs")?.classList.toggle("order-no-material",noMaterial);
}
const CUSTOMER_PROCESS_OPTIONS={
  "3d":[["print3d","3D-Teil für Kundenobjekt fertigen"],["assemble","3D-Teil montieren / anpassen"]],
  laser:[["engrave","Kundenobjekt gravieren"],["cut","Kundenobjekt schneiden"],["both","Kundenobjekt gravieren + schneiden"]],
  vinyl:[["plot","Vinyl plotten"],["assemble","Vinyl auf Kundenobjekt aufbringen"]],
  textil:[["plot","Textilfolie plotten und pressen"],["assemble","Textil veredeln / aufpressen"]]
};
function syncCustomerProcessOptions(module=state.activeModule){
  const select=$("customerObjectProcess");if(!select)return;
  const options=CUSTOMER_PROCESS_OPTIONS[module]||CUSTOMER_PROCESS_OPTIONS.laser;
  const previous=select.value;
  select.innerHTML=options.map(([value,label])=>`<option value="${value}">${label}</option>`).join("");
  select.value=options.some(([value])=>value===previous)?previous:options[0][0];
}
function customerPricingFields(){
  const settings=getCustomerSettings();
  return `<div class="group-title">KUNDENOBJEKT &amp; ZUSCHLÄGE</div>
    <div class="field-grid customer-object-fields">
      <label>Material des Kundenobjekts (nur Bezeichnung)<input id="objectMaterial" placeholder="z. B. Holz, Glas, Textil"></label>
      <label>Wert des Kundenobjekts (€)<input id="objectValue" type="number" min="0" step="any" inputmode="decimal" placeholder="z. B. 120"></label>
      <label class="calculator-toggle"><span>Grundpauschale (${euro(settings.baseFee)})</span><input id="customerBaseFeeEnabled" type="checkbox" checked><i aria-hidden="true"></i></label>
      <label>Schwierigkeitsgrad<select id="difficulty"><option value="veryEasy">Sehr einfach (${num(settings.difficulties.veryEasy)} %)</option><option value="easy">Einfach (${num(settings.difficulties.easy)} %)</option><option value="normal" selected>Normal (${num(settings.difficulties.normal)} %)</option><option value="hard">Schwer (${num(settings.difficulties.hard)} %)</option><option value="veryHard">Sehr schwer (${num(settings.difficulties.veryHard)} %)</option></select></label>
      <div class="risk-field-wrap"><label>Risikoaufschlag (€)<input id="riskSurcharge" type="number" min="0" step="any" inputmode="decimal" value="0"></label><button id="resetRiskSuggestion" class="ghost small" type="button">Automatisch</button></div>
      <label class="calculator-toggle"><span>Expresszuschlag (${euro(settings.expressFee)})</span><input id="customerExpressEnabled" type="checkbox"><i aria-hidden="true"></i></label>
    </div>`;
}
document.querySelectorAll('input[name="orderType"]').forEach(input=>input.addEventListener("change",()=>{
  if(!input.checked)return;
  const form=$("calcForm");
  const activeTab=document.querySelector("[data-tab].active")?.dataset.tab;
  const selectedModule=[activeTab,form?.dataset.ownModule,state.activeModule,state.lastOwnModule].find(module=>["3d","laser","vinyl","textil"].includes(module))||"3d";
  state.activeModule=selectedModule;
  state.lastOwnModule=selectedModule;
  if(form)form.dataset.ownModule=selectedModule;
  syncAutomaticFirstPosition(state.activeModule);
  renderCalculator(false);
}));
$("customerObjectProcess")?.addEventListener("change",()=>{const fields=captureCalculatorFields();syncAutomaticFirstPosition(state.activeModule);renderCalculator(false);applyCalculatorFields(fields)});
export function workshopUnit(mat){return mat?.workshopUnit||mat?.unit||"Einheit";}
function workshopCost(mat,quantity){return (mat?.unitPrice||0)*(num(mat?.workshopUnitAmount)||1)*num(quantity);}
function initializeConsumables(force=false){
  if(force)consumableSelections=[];
  consumableSelections=consumableSelections.filter(row=>row.materialId&&num(row.quantity)>0).map(row=>({...row,auto:false}));
}

function renderCalculatorProjectPositions(){
  const host=$("calculatorProjectPositions");if(!host)return;
  host.innerHTML=renderProjectPositions(calculatorPositionProject);
  const single=calculatorPositionProject.positions.length===1;
  host.querySelector(".project-positions")?.classList.toggle("single-position-mode",single);
  if(single)host.querySelector(".project-position-card")?.setAttribute("open","");
  const add=host.querySelector("[data-position-add]");if(add)add.textContent=single?"＋ Weiteres Material / Arbeitsschritt":"＋ Weitere Position hinzufügen";
  host.querySelectorAll("button").forEach(button=>button.type="button");
  bindProjectPositions(host,calculatorPositionProject,()=>{renderCalculatorProjectPositions();calculate()});
}
export function setCalculatorPositions(source=null){
  if(Array.isArray(source?.positions))calculatorPositionProject={module:source.module||state.activeModule,orderType:source.orderType,customerObjectProcess:source.customerObjectProcess,positions:source.positions.map((row,index)=>normalizePosition(row,index))};
  else if(source?.id)calculatorPositionProject={module:source.module||state.activeModule,orderType:source.orderType,customerObjectProcess:source.customerObjectProcess,positions:projectPositions(source,true).map((row,index)=>normalizePosition({...row,order:index},index))};
  else calculatorPositionProject={module:state.activeModule,orderType:getOrderType(),customerObjectProcess:$("customerObjectProcess")?.value,positions:[normalizePosition({id:uid(),label:"Neue Position",activity:activityForModule(state.activeModule),materialSource:"managed",quantity:1,unit:"Stück",autoGenerated:true},0)]};
  renderCalculatorProjectPositions();
}
function activityForModule(module){return module==="3d"?"print3d":module==="vinyl"||module==="textil"?"plot":"engrave";}
export function syncAutomaticFirstPosition(module=state.activeModule){
  calculatorPositionProject.module=module;
  calculatorPositionProject.orderType=getOrderType();
  calculatorPositionProject.customerObjectProcess=$("customerObjectProcess")?.value;
  const first=calculatorPositionProject.positions?.[0];
  if(!first?.autoGenerated)return;
  const customer=getOrderType()==="customerObject";
  const process=$("customerObjectProcess")?.value||"engrave";
  calculatorPositionProject.positions[0]=normalizePosition({...first,label:customer?"Kundenobjekt":"Neue Position",activity:customer?process:activityForModule(module),materialSource:customer?"customer":"managed",materialId:"",variantId:"",materialName:customer?($("objectMaterial")?.value||"Kundenobjekt"):"",machineId:"",machineName:"",profileId:"",profileName:"",materialCost:0,machineMinutes:0,machineCost:0,workMinutes:0,workCost:0,otherCost:0,printGrams:0},0);
  renderCalculatorProjectPositions();
}
export function getCalculatorPositions(){return calculatorPositionProject.positions.map((row,index)=>normalizePosition({...row,order:index},index));}
function consumableOptions(selectedId=""){
  const items=state.materials.filter(m=>m.consumableRole&&moduleApplies(m)).sort((a,b)=>(b.favorite-a.favorite)||a.name.localeCompare(b.name));
  return `<option value="">Verbrauchsmaterial auswählen</option>`+items.map(m=>`<option value="${m.id}" ${m.id===selectedId?"selected":""}>${m.favorite?"★ ":""}${esc(m.name)} – ${euro(m.unitPrice)}/${esc(m.unit)}</option>`).join("");
}
export function renderConsumables(){
  const box=$("consumableRows"); if(!box)return;
  if(!consumableSelections.length){box.innerHTML='<div class="consumable-empty">Noch kein Verbrauchsmaterial hinzugefügt.</div>';return;}
  box.innerHTML=consumableSelections.map((row,index)=>{
    const mat=state.materials.find(m=>m.id===row.materialId);
    return `<div class="consumable-row"><label>Material<select data-consumable-select="${index}">${consumableOptions(row.materialId)}</select>${mat?`<small>${esc(mat.consumableCategory||"Sonstiges")} · ${euro(workshopCost(mat,1))} je ${esc(workshopUnit(mat))}${row.auto?" · automatisch":""}</small>`:""}</label><label>${mat?esc(workshopUnit(mat)):"Menge"}<input data-consumable-qty="${index}" type="number" min="0" step="any" inputmode="decimal" value="${mat?.area==="Elektronik"&&mat.unit==="m"&&row.displayUnit==="mm"?num(row.quantity)*10:row.quantity}">${mat?.area==="Elektronik"&&mat.unit==="m"?`<select data-consumable-length-unit="${index}" aria-label="Längeneinheit"><option value="cm" ${row.displayUnit!=="mm"?"selected":""}>cm</option><option value="mm" ${row.displayUnit==="mm"?"selected":""}>mm</option></select>`:""}</label><button type="button" class="remove-consumable" data-consumable-remove="${index}">×</button></div>`;
  }).join("");
  document.querySelectorAll("[data-consumable-select]").forEach(el=>el.oninput=()=>{
    const row=consumableSelections[+el.dataset.consumableSelect];row.materialId=el.value;row.auto=false;
    const mat=state.materials.find(m=>m.id===el.value);if(mat&&num(row.quantity)<=0)row.quantity=defaultQty(mat);
    renderConsumables();calculate();
  });
  document.querySelectorAll("[data-consumable-qty]").forEach(el=>el.oninput=()=>{const row=consumableSelections[+el.dataset.consumableQty];const mat=state.materials.find(m=>m.id===row.materialId);row.quantity=mat?.area==="Elektronik"&&mat.unit==="m"&&row.displayUnit==="mm"?num(el.value)/10:num(el.value);row.auto=false;calculate();});
  document.querySelectorAll("[data-consumable-length-unit]").forEach(el=>el.onchange=()=>{const row=consumableSelections[+el.dataset.consumableLengthUnit];row.displayUnit=el.value;renderConsumables();calculate();});
  document.querySelectorAll("[data-consumable-remove]").forEach(btn=>btn.onclick=()=>{consumableSelections.splice(+btn.dataset.consumableRemove,1);renderConsumables();calculate();});
}
function consumablesCost(){return consumableSelections.reduce((sum,row)=>{const mat=state.materials.find(m=>m.id===row.materialId);return sum+workshopCost(mat,row.quantity);},0);}
$("addConsumableBtn").onclick=()=>{consumableSelections.push({materialId:"",quantity:0,auto:false});renderConsumables();};
if($("timerToggleBtn")) $("timerToggleBtn").onclick=toggleTimer;
if($("timerResetBtn")) $("timerResetBtn").onclick=async()=>{if(await appConfirm("Arbeitszeit wirklich zurücksetzen?"))setTimerSeconds(0);};
function setProductSize(size){
  const previous=productSize;productSize=size;
  document.querySelectorAll("[data-product-size]").forEach(b=>b.classList.toggle("active",b.dataset.productSize===size));
  if(size!=="custom")consumableSelections.forEach(row=>{
    const mat=state.materials.find(m=>m.id===row.materialId);
    if(mat&&row.auto)row.quantity=defaultQty(mat,size);
  });
  renderConsumables();calculate();
}
document.querySelectorAll("[data-product-size]").forEach(b=>b.onclick=()=>setProductSize(b.dataset.productSize));
export function renderCalculator(clear=false){
  const type=state.activeModule||"3d";
  if(clear){
    delete $("calcForm").dataset.enforcedProfit;delete $("calcForm").dataset.enforcedReserve;
    consumableSelections=[];productSize="medium";
    const own=document.querySelector('input[name="orderType"][value="own"]');if(own)own.checked=true;
    if($("customerObjectProcess"))$("customerObjectProcess").value="engrave";
  }
  const orderType=getOrderType();
  syncCustomerProcessOptions(type);
  initializeConsumables(clear);
  $("calcTitle").textContent=titles[type];
  document.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===type));
  document.querySelectorAll("[data-product-size]").forEach(b=>b.classList.toggle("active",b.dataset.productSize===productSize));
  $("projectName").value=clear?"":$("projectName").value;
  $("customerName").value=clear?"":$("customerName").value;
  if(clear){
    setEditingProjectId(null);
    if($("projectNotes")) $("projectNotes").value="";
    if($("projectStatus")) $("projectStatus").value="offer";
    if($("projectTags")) $("projectTags").value="";
    setTimerSeconds(0);
    if($("workMinutes"))$("workMinutes").value="";
    if($("paintCoats"))$("paintCoats").value="0";if($("paintCustomFee"))$("paintCustomFee").value="0";if($("individualizationLevel"))$("individualizationLevel").value="none";if($("expressEnabled"))$("expressEnabled").checked=false;
    ["sandEnabled","glueEnabled","solderEnabled"].forEach(id=>{if($(id))$(id).checked=false});if($("glueSize"))$("glueSize").value="medium";if($("glueCount"))$("glueCount").value="1";
  }

  let html="";
  if(type==="3d") html=`
    <div class="group-title">MATERIAL & MASCHINE</div>
    <label>Drucker auswählen<select id="machineSelect">${machineOptions("3d")}</select></label>
    <label>Material auswählen<select id="matMain">${options("3D-Druck")}</select></label><div id="selectedMaterialPreview" class="selected-material-preview hidden"></div>
    ${infoRow("Preis aus Datenbank","priceMain")}
    <div class="field-grid">
      <label>Filamentverbrauch (g)<input id="usageMain" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Druckdauer (Minuten)<input id="printMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <div class="machine-rate-display">Maschinenkosten: <strong id="machineRateDisplay">0,00 € / Std.</strong></div>
      <label>Verpackung (€)<input id="packaging" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.packaging}"></label>
      <label>Sonstige Kosten (€)<input id="otherCosts" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      ${orderType==="own"?`<label>Fehlerreserve (%)<input id="reserve" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.reserve}"></label>
      <label>Gewinnaufschlag (%)<input id="profit" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.profit}"></label>`:""}
    </div>`;

  if(type==="laser"&&orderType==="own") html=`
    <div class="group-title">MATERIAL & MASCHINE</div>
    <label>Laser auswählen<select id="machineSelect">${machineOptions("laser")}</select></label>
    <label>Material auswählen<select id="matMain">${options("Laser")}</select></label><div id="selectedMaterialPreview" class="selected-material-preview hidden"></div>
    ${infoRow("Preis aus Datenbank","priceMain")}
    <div class="field-grid">
      <label>Verbrauchte Fläche / Menge<input id="usageMain" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Gravurdauer (Minuten)<input id="engraveMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Schnittdauer (Minuten)<input id="cutMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <div class="machine-rate-display">Gravur: <strong id="engraveRateDisplay">0,00 € / Min.</strong></div>
      <div class="machine-rate-display">Schnitt: <strong id="cutRateDisplay">0,00 € / Min.</strong></div>
      <label>Verpackung (€)<input id="packaging" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.packaging}"></label>
      <label>Sonstige Kosten (€)<input id="otherCosts" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      ${orderType==="own"?`<label>Fehlerreserve (%)<input id="reserve" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.reserve}"></label>
      <label>Gewinnaufschlag (%)<input id="profit" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.profit}"></label>`:""}
    </div>
    <section class="processing-profile-recommendations">
      <div class="group-title">TECHNISCHE EINSTELLUNGEN</div>
      <div class="profile-context-grid">
        <label>Laserquelle / Werkzeug<select id="calculatorProfileSource"><option value="">Alle Quellen</option><option value="diode">Diode</option><option value="ir">IR</option><option value="blue">Blau</option><option value="co2">CO₂</option></select></label>
        <label>Bearbeitungsart<select id="profileProcessType"><option value="">Alle Bearbeitungsarten</option><option value="vectorEngraving">Vektorgravur</option><option value="imageEngraving">Bildgravur</option><option value="marking">Markieren</option><option value="cutting">Schneiden</option></select></label>
      </div>
      <div id="calculatorProcessingProfiles"></div>
      <small class="profile-information-note">Nur als technische Erinnerung. Preise, Laufzeiten und Kosten werden nicht verändert.</small>
    </section>`;

  if(type==="laser"&&orderType!=="own"){
    const customer=orderType==="customerObject",settings=getCustomerSettings(),process=$("customerObjectProcess")?.value||"engrave";
    html=`
      <label>Laser auswählen<select id="machineSelect">${machineOptions("laser")}</select></label>
      <div class="field-grid customer-object-fields">
        ${customer?`<label>Material des Kundenobjekts (nur Bezeichnung)<input id="objectMaterial" placeholder="z. B. versilbert, Edelstahl, Holz"></label>
        <label>Wert des Kundenobjekts (€)<input id="objectValue" type="number" min="0" step="any" inputmode="decimal" placeholder="z. B. 120"></label>
        <label class="calculator-toggle"><span>Grundpauschale (${euro(settings.baseFee)})</span><input id="customerBaseFeeEnabled" type="checkbox" checked><i aria-hidden="true"></i></label>
        <label>Schwierigkeitsgrad<select id="difficulty"><option value="veryEasy">Sehr einfach (${num(settings.difficulties.veryEasy)} %)</option><option value="easy">Einfach (${num(settings.difficulties.easy)} %)</option><option value="normal" selected>Normal (${num(settings.difficulties.normal)} %)</option><option value="hard">Schwer (${num(settings.difficulties.hard)} %)</option><option value="veryHard">Sehr schwer (${num(settings.difficulties.veryHard)} %)</option></select></label>
        <div class="risk-field-wrap"><label>Risikoaufschlag (€)<input id="riskSurcharge" type="number" min="0" step="any" inputmode="decimal" value="0"></label><button id="resetRiskSuggestion" class="ghost small" type="button">Automatisch</button></div>`:""}
        ${customer?`<label class="calculator-toggle"><span>Expresszuschlag (${euro(settings.expressFee)})</span><input id="customerExpressEnabled" type="checkbox"><i aria-hidden="true"></i></label><label>Gewinnaufschlag (%)<input id="profit" type="number" min="0" step="any" inputmode="decimal" value="${num(state.settings.profit)}"></label>`:""}
        ${customer?`<label>Beratung (€)<input id="consultationFee" type="number" min="0" step="any" inputmode="decimal" value="0"></label><label>Einrichtung (€)<input id="setupFee" type="number" min="0" step="any" inputmode="decimal" value="0"></label><label>Positionierung (€)<input id="positioningFee" type="number" min="0" step="any" inputmode="decimal" value="0"></label><label>Fokus (€)<input id="focusFee" type="number" min="0" step="any" inputmode="decimal" value="0"></label><label>Probelauf (€)<input id="testRunFee" type="number" min="0" step="any" inputmode="decimal" value="0"></label><label>Nachkontrolle (€)<input id="inspectionFee" type="number" min="0" step="any" inputmode="decimal" value="0"></label><label>Reinigung (€)<input id="cleaningFee" type="number" min="0" step="any" inputmode="decimal" value="0"></label><label>Verpackung (€)<input id="packaging" type="number" min="0" step="any" inputmode="decimal" value="${num(state.settings.packaging)}"></label><label>Sonstiger Zuschlag (€)<input id="otherCosts" type="number" min="0" step="any" inputmode="decimal" value="0"></label>`:""}
        <label class="${customer&&process==="cut"?"hidden":""}">Gravurdauer (Minuten)<input id="engraveMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
        <label class="${customer&&process==="engrave"?"hidden":""}">Schnittdauer (Minuten)<input id="cutMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
        <div class="machine-rate-display">Gravur: <strong id="engraveRateDisplay">0,00 € / Min.</strong></div>
        <div class="machine-rate-display">Schnitt: <strong id="cutRateDisplay">0,00 € / Min.</strong></div>
        ${customer?"":`<label>Sonstige Kosten (€)<input id="otherCosts" type="number" min="0" step="any" inputmode="decimal" value=""></label><label>Fehlerreserve (%)<input id="reserve" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.reserve}"></label><label>Gewinnaufschlag (%)<input id="profit" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.profit}"></label>`}
      </div>
      ${customer?`<div class="price-explanation">Das Kundenobjekt selbst bleibt kundeneigen und kostet 0 €. Eigene Materialien und weitere Arbeiten können unten als zusätzliche Positionen ergänzt werden.</div>`:""}`;
  }

  if(type==="vinyl") html=`
    <div class="group-title">VINYL & ÜBERTRAGUNGSFOLIE</div>
    <label>Plotter auswählen<select id="machineSelect">${plotterMachineOptions()}</select></label>
    <label>Vinyl auswählen<select id="matMain">${options("Vinylfolie")}</select></label><div id="selectedMaterialPreview" class="selected-material-preview hidden"></div>
    ${infoRow("Vinylpreis","priceMain")}
    <div class="field-grid">
      <label>Vinylfläche / Verbrauch<input id="usageMain" type="number" min="0" step="any" inputmode="decimal" value=""></label>
    </div>
    <label>Übertragungsfolie auswählen<select id="matTransfer">${options("Übertragungsfolie")}</select></label>
    ${infoRow("Preis Übertragungsfolie","priceTransfer")}
    <div class="field-grid">
      <label>Fläche Übertragungsfolie<input id="usageTransfer" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Plottdauer (Minuten)<input id="plotMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Plotterkosten (€/Minute)<input id="plotRate" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.plotter}"></label>
      <label>Entgitterzeit (Minuten)<input id="weedMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Montage-/Klebezeit (Minuten)<input id="mountMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Verpackung (€)<input id="packaging" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.packaging}"></label>
      <label>Sonstige Kosten (€)<input id="otherCosts" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      ${orderType==="own"?`<label>Fehlerreserve (%)<input id="reserve" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.reserve}"></label>
      <label>Gewinnaufschlag (%)<input id="profit" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.profit}"></label>`:""}
      <label>Stückzahl<input id="quantity" type="number" min="1" step="1" inputmode="numeric" value="1"></label>
    </div>`;

  if(type==="textil") html=`
    <div class="group-title">TEXTIL & FOLIE</div>
    <label>Plotter auswählen<select id="machineSelect">${plotterMachineOptions()}</select></label>
    <div class="field-grid">
      <label>Textilpreis pro Stück (€)<input id="textilePrice" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Stückzahl<input id="quantity" type="number" min="1" step="1" inputmode="numeric" value="1"></label>
    </div>
    <label>Textilfolie auswählen<select id="matMain">${options("Textilfolie")}</select></label><div id="selectedMaterialPreview" class="selected-material-preview hidden"></div>
    ${infoRow("Folienpreis","priceMain")}
    <div class="field-grid">
      <label>Folienfläche je Farbe/Stück<input id="usageMain" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Anzahl Farben<input id="colors" type="number" min="1" step="1" inputmode="numeric" value="1"></label>
      <label>Plottdauer je Stück (Minuten)<input id="plotMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Plotterkosten (€/Minute)<input id="plotRate" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.plotter}"></label>
      <label>Entgitterzeit je Stück (Minuten)<input id="weedMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Presszeit je Stück (Minuten)<input id="pressMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Pressenkosten (€/Minute)<input id="pressRate" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.presse}"></label>
      <label>Vor-/Nachbereitung je Stück (Minuten)<input id="prepMinutes" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      <label>Verpackung gesamt (€)<input id="packaging" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.packaging}"></label>
      <label>Sonstige Kosten (€)<input id="otherCosts" type="number" min="0" step="any" inputmode="decimal" value=""></label>
      ${orderType==="own"?`<label>Fehlerreserve (%)<input id="reserve" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.reserve}"></label>
      <label>Gewinnaufschlag (%)<input id="profit" type="number" min="0" step="any" inputmode="decimal" value="${state.settings.profit}"></label>`:""}
    </div>`;

  if(orderType==="customerObject"){
    html=`${customerPricingFields()}<div class="price-explanation">Das Kundenobjekt selbst bleibt kundeneigen und kostet 0 €. Material, Maschinenzeit und Arbeitszeit werden ausschließlich unten über die Projektpositionen erfasst.</div>`;
  }

  const showCustomerObjectFields=orderType==="customerObject";
  const customerSection=$("customerObjectSurcharges");
  const customerFields=$("customerObjectFields");
  const keepOpen=showCustomerObjectFields&&!customerSection.classList.contains("hidden")&&customerSection.open;
  customerFields.innerHTML=showCustomerObjectFields?html:"";
  customerSection.classList.toggle("hidden",!showCustomerObjectFields);
  customerSection.open=Boolean(keepOpen);
  // Alte Modulfelder bleiben ausgeblendet. Die Kundenobjekt-Kalkulation besitzt
  // bewusst einen eigenen Platz in der Hauptkalkulation vor den Positionen.
  $("moduleFields").innerHTML="";
  renderCalculatorProjectPositions();
  updateOrderAssistantUI();
  renderConsumables();
  document.querySelectorAll("#calcForm input:not(.agreement-field),#calcForm select:not(.agreement-field)").forEach(el=>{
    const recalculate=()=>{if(el.id==="profit"||el.id==="reserve")el.dataset.userEdited="true";calculate()};
    el.oninput=recalculate;
    el.onchange=recalculate;
  });
  $("agreementPrice")?.addEventListener("input",()=>{updateAgreementFormState();calculate()});
  ["machineSelect","matMain","calculatorProfileSource","profileProcessType"].forEach(id=>$(id)?.addEventListener("change",renderCalculatorProfiles));
  if($("objectValue"))$("objectValue").oninput=()=>{
    const risk=$("riskSurcharge");if(risk?.dataset.manual!=="true")risk.value=String(suggestedRiskSurcharge($("objectValue").value));
    calculate();
  };
  if($("riskSurcharge"))$("riskSurcharge").oninput=()=>{$("riskSurcharge").dataset.manual="true";calculate()};
  if($("resetRiskSuggestion"))$("resetRiskSuggestion").onclick=()=>{const risk=$("riskSurcharge");risk.dataset.manual="false";risk.value=String(suggestedRiskSurcharge($("objectValue")?.value));calculate()};
  calculate();renderCalculatorProfiles();
}
$("resetCalcBtn").onclick=async()=>{if(await appConfirm("Neue Kalkulation starten?\nAlle nicht gespeicherten Eingaben werden gelöscht.","Neue Kalkulation","Neue Kalkulation"))document.dispatchEvent(new CustomEvent("dla:new-order",{detail:{module:state.activeModule}}))};

function getMat(id){
  const el=$(id); if(!el) return null;
  return resolveMaterialSelection(el.value);
}
export function rounded(v){
  const step=num(state.settings.rounding)||0.01;
  return Math.ceil((v-1e-9)/step)*step;
}
function signedEuro(value){
  const clean=Math.abs(value)<.005?0:value;
  return `${clean>0?"+":""}${euro(clean)}`;
}
function updateSelectedMaterialPreview(){
  const box=$("selectedMaterialPreview"),mat=getMat("matMain");if(!box)return;
  if(!mat){box.classList.add("hidden");box.innerHTML="";return;}
  const image=mat.image||mat.baseMaterial?.image||"";
  const stockText=mat.variantId&&mat.trackStock?`<span class="stock-badge ${num(mat.stock)<=num(mat.minStock)?"low":""}">Bestand: ${num(mat.stock)} Stück</span>`:"";
  box.innerHTML=`${image?`<img src="${image}" alt="${esc(mat.name)}">`:`<div class="selected-material-placeholder">🖼️</div>`}<div><strong>${esc(mat.name)}</strong><small>${euro(mat.unitPrice)} / ${esc(mat.unit)}</small><div class="variant-badges">${stockText}${mat.location?`<span class="stock-badge">📍 ${esc(mat.location)}</span>`:""}</div>${mat.note?`<p>${esc(mat.note)}</p>`:""}</div>`;
  box.classList.remove("hidden");
}
export function calculate(){
  updateSelectedMaterialPreview();
  const type=state.activeModule,orderType=getOrderType();
  const main=getMat("matMain"),transfer=getMat("matTransfer");
  const unitMain=main?.unitPrice||0,unitTransfer=transfer?.unitPrice||0;
  if($("priceMain")) $("priceMain").textContent=main?`${euro(unitMain)} / ${main.unit}`:"0,00 €";
  if($("priceTransfer")) $("priceTransfer").textContent=transfer?`${euro(unitTransfer)} / ${transfer.unit}`:"0,00 €";

  let material=0,machine=0,work=0,extra=0,qty=1;
  const consumables=consumablesCost();

  if(type==="3d"){
    const selectedMachine=getMachine();
    const rate=num(selectedMachine?.hourlyRate)||num(selectedMachine?.minuteRate)*60;
    if($("machineRateDisplay")) $("machineRateDisplay").textContent=`${euro(rate)} / Std.`;
    material=unitMain*num($("usageMain")?.value);
    machine=(num($("printMinutes")?.value)/60)*rate;
    work=(num($("workMinutes")?.value)/60)*num($("hourlyRate")?.value);
    extra=num($("packaging")?.value)+num($("otherCosts")?.value);
  }
  if(type==="laser"){
    const selectedMachine=getMachine();
    const engraveRate=num(selectedMachine?.engraveRate),cutRate=num(selectedMachine?.cutRate);
    if($("engraveRateDisplay")) $("engraveRateDisplay").textContent=`${euro(engraveRate)} / Min.`;
    if($("cutRateDisplay")) $("cutRateDisplay").textContent=`${euro(cutRate)} / Min.`;
    material=orderType==="own"?unitMain*num($("usageMain")?.value):0;
    const process=$("customerObjectProcess")?.value||"both";
    const engravingMinutes=orderType==="customerObject"&&process==="cut"?0:num($("engraveMinutes")?.value);
    const cuttingMinutes=orderType==="customerObject"&&process==="engrave"?0:num($("cutMinutes")?.value);
    machine=engravingMinutes*engraveRate+cuttingMinutes*cutRate;
    work=(num($("workMinutes")?.value)/60)*num($("hourlyRate")?.value);
    extra=num($("packaging")?.value)+num($("otherCosts")?.value);
  }
  if(type==="vinyl"){
    qty=Math.max(1,num($("quantity")?.value));
    const plotter=getMachine(),plotterRate=num(plotter?.minuteRate)||num(plotter?.hourlyRate)/60||num($("plotRate")?.value)||num(state.settings.plotter);
    if($("plotRate")&&plotter)$("plotRate").value=String(plotterRate);
    material=unitMain*num($("usageMain")?.value)+unitTransfer*num($("usageTransfer")?.value);
    machine=num($("plotMinutes")?.value)*plotterRate;
    work=((num($("workMinutes")?.value)+num($("weedMinutes")?.value)+num($("mountMinutes")?.value))/60)*num($("hourlyRate")?.value);
    extra=num($("packaging")?.value)+num($("otherCosts")?.value);
  }
  if(type==="textil"){
    qty=Math.max(1,num($("quantity")?.value));
    const colors=Math.max(1,num($("colors")?.value));
    const plotter=getMachine(),plotterRate=num(plotter?.minuteRate)||num(plotter?.hourlyRate)/60||num($("plotRate")?.value)||num(state.settings.plotter);
    if($("plotRate")&&plotter)$("plotRate").value=String(plotterRate);
    material=(unitMain*num($("usageMain")?.value)*colors*qty)+(num($("textilePrice")?.value)*qty);
    machine=(num($("plotMinutes")?.value)*plotterRate*qty)+(num($("pressMinutes")?.value)*num($("pressRate")?.value)*qty);
    work=(((num($("weedMinutes")?.value)+num($("prepMinutes")?.value))*qty+num($("workMinutes")?.value))/60)*num($("hourlyRate")?.value);
    extra=num($("packaging")?.value)+num($("otherCosts")?.value);
  }

  const totals=positionTotals(calculatorPositionProject);
  material=totals.material;
  machine=totals.machine;
  work=totals.work+(num($("workMinutes")?.value)/60)*num(state.settings.hourly);
  extra=totals.other;

  const settings=getCustomerSettings(),difficultyKey=$("difficulty")?.value||"normal";
  const enforcedProfit=$("calcForm")?.dataset.enforcedProfit;
  const enforcedReserve=$("calcForm")?.dataset.enforcedReserve;
  const estimatorPosition=calculatorPositionProject.positions?.find(position=>position.calculationSource==="estimator");
  const profitPercent=$("profit")?.dataset.userEdited==="true"?num($("profit")?.value):estimatorPosition?.profitPercent!==undefined?num(estimatorPosition.profitPercent):enforcedProfit!==undefined?num(enforcedProfit):num(state.settings.profit);
  const reservePercent=$("reserve")?.dataset.userEdited==="true"?num($("reserve")?.value):estimatorPosition?.reservePercent!==undefined?num(estimatorPosition.reservePercent):enforcedReserve!==undefined?num(enforcedReserve):num(state.settings.reserve);
  const expressFee=orderType==="customerObject"?($("customerExpressEnabled")?.checked?num(settings.expressFee):0):($("expressEnabled")?.checked?num(settings.expressFee):0);
  const extraRows=orderType==="own"?consumableSelections.map(row=>({id:row.materialId,cost:workshopCost(state.materials.find(m=>m.id===row.materialId),row.quantity)})):[];
  const priceParts={
    materialPlan:materialPlan(calculatorPositionProject.positions,extraRows),
    orderType,material,consumables:orderType==="own"?consumables:0,machine,work,extra,individualization:orderType==="own"?individualizationSurcharge($("individualizationLevel")?.value):0,express:expressFee,paintFee:paintingSurcharge($("paintCoats")?.value,$("paintCustomFee")?.value),sandFee:$("sandEnabled")?.checked?num(state.settings.sandFee??2):0,glueFee:glueSurcharge($("glueEnabled")?.checked,$("glueSize")?.value,$("glueCount")?.value),solderFee:$("solderEnabled")?.checked?num(state.settings.solderFee??5):0,
    overheadPercent:state.settings.overhead,reservePercent,profitPercent,roundFn:rounded,
    baseFee:orderType==="customerObject"&&$("customerBaseFeeEnabled")?.checked?num(settings.baseFee):0,
    furtherSurcharges:0,
    minimumPrice:settings.minimumPrice,difficultyPercent:settings.difficulties?.[difficultyKey],risk:num($("riskSurcharge")?.value)
  };
  const recommendations=computePriceRecommendations(priceParts);
  const customerObject=orderType==="customerObject";
  const breakdown={...recommendations.withWork,overheadPercent:customerObject?0:num(state.settings.overhead),reservePercent:customerObject?0:reservePercent,saleWithoutWork:recommendations.withoutWork.sale,costWithoutWork:recommendations.withoutWork.cost};
  ["resRoundingHeading","resActualProfitHeading","resCustomerMaterialRow","resOtherActualCostsRow","resRoundingRow","resActualProfitRow","resMarginRow","resSaleHeading"].forEach(id=>$(id)?.classList.add("hidden"));
  $("resCostHeading")?.classList.toggle("hidden",!customerObject);$("resPricePartsHeading")?.classList.toggle("hidden",!customerObject);
  $("resMaterialRow").classList.toggle("hidden",breakdown.material<=0);$("resConsumablesRow").classList.toggle("hidden",customerObject||breakdown.consumables<=0);
  $("resBaseFeeRow").classList.toggle("hidden",!customerObject||breakdown.baseFee<=0);$("resDifficultyRow").classList.toggle("hidden",!customerObject||breakdown.difficulty<=0);$("resRiskRow").classList.toggle("hidden",!customerObject||breakdown.risk<=0);$("resExpressRow").classList.toggle("hidden",!customerObject||breakdown.express<=0);$("resCalculatedRow").classList.add("hidden");$("resMinimumRow").classList.toggle("hidden",!customerObject||!breakdown.minimumApplied);
  $("resIndividualizationRow")?.classList.toggle("hidden",breakdown.individualization<=0);
  $("resPaintFeeRow")?.classList.toggle("hidden",breakdown.paintFee<=0);
  $("resSandFeeRow")?.classList.toggle("hidden",breakdown.sandFee<=0);$("resGlueFeeRow")?.classList.toggle("hidden",breakdown.glueFee<=0);$("resSolderFeeRow")?.classList.toggle("hidden",breakdown.solderFee<=0);
  $("resFurtherSurchargesRow").classList.toggle("hidden",!customerObject||breakdown.furtherSurcharges<=0);
  $("resExtraRow").classList.toggle("hidden",breakdown.extra<=0);$("resReserveRow").classList.toggle("hidden",customerObject||breakdown.reserve<=0);
  $("resMachine").parentElement.classList.toggle("hidden",breakdown.machine<=0);
  $("resWork").parentElement.classList.toggle("hidden",breakdown.work<=0);
  $("resCostRow").classList.toggle("hidden",breakdown.cost<=0);
  $("resProfitRow").classList.toggle("hidden",customerObject);
  $("resSale")?.parentElement.classList.toggle("hidden",customerObject);
  $("resMaterial").textContent=euro(breakdown.material);$("resConsumables").textContent=euro(breakdown.consumables);$("resBaseFee").textContent=euro(breakdown.baseFee);
  $("resMachine").textContent=euro(breakdown.machine);$("resWork").textContent=euro(breakdown.work);$("resExtra").textContent=euro(breakdown.extra);$("resReserve").textContent=euro(breakdown.reserve);
  $("resDifficulty").textContent=euro(breakdown.difficulty);$("resRisk").textContent=euro(breakdown.risk);$("resExpress").textContent=euro(breakdown.express);$("resCalculated").textContent=euro(breakdown.calculated);$("resMinimum").textContent=euro(breakdown.minimum);
  if($("resIndividualization"))$("resIndividualization").textContent=euro(breakdown.individualization);
  if($("resPaintFee"))$("resPaintFee").textContent=euro(breakdown.paintFee);
  if($("resSandFee"))$("resSandFee").textContent=euro(breakdown.sandFee);if($("resGlueFee"))$("resGlueFee").textContent=euro(breakdown.glueFee);if($("resSolderFee"))$("resSolderFee").textContent=euro(breakdown.solderFee);
  if($("paintFeePreview")){const selection=$("paintCoats")?.value||"0",custom=selection==="custom",coats=Math.max(0,num(selection)),fee=paintingSurcharge(selection,$("paintCustomFee")?.value);$("paintCustomFeeField")?.classList.toggle("hidden",!custom);$("paintFeePreview").textContent=custom?`Sonderaufwand: ${euro(fee)} Pauschale vor Gewinnaufschlag.`:coats?`${coats} Schicht${coats===1?"":"en"}: ${euro(fee)} Pauschale vor Gewinnaufschlag.`:"Keine Lackierpauschale.";}
  $("glueOptions")?.classList.toggle("hidden",!$("glueEnabled")?.checked);
  if($("finishingFeePreview")){const rows=[];if(breakdown.sandFee>0)rows.push(`Schleifen ${euro(breakdown.sandFee)}`);if(breakdown.glueFee>0)rows.push(`Kleben ${euro(breakdown.glueFee)}`);if(breakdown.solderFee>0)rows.push(`Löten ${euro(breakdown.solderFee)}`);$("finishingFeePreview").textContent=rows.length?`${rows.join(" · ")} – vor Gewinnaufschlag.`:"Keine weitere Pauschale.";}
  if($("resFurtherSurcharges"))$("resFurtherSurcharges").textContent=euro(breakdown.furtherSurcharges);
  if($("customerObjectCompactSummary")&&customerObject){
    const difficultyLabels={veryEasy:"Sehr einfach",easy:"Einfach",normal:"Normal",hard:"Schwer",veryHard:"Sehr schwer"};
    const surchargeTotal=num(breakdown.baseFee)+num(breakdown.furtherSurcharges)+num(breakdown.paintFee)+num(breakdown.sandFee)+num(breakdown.glueFee)+num(breakdown.solderFee)+num(breakdown.difficulty)+num(breakdown.risk)+num(breakdown.express);
    $("customerObjectCompactSummary").textContent=`Wert: ${euro($("objectValue")?.value)} · ${difficultyLabels[difficultyKey]||"Normal"} · Risiko: ${euro(breakdown.risk)} · Grundpauschale: ${euro(breakdown.baseFee)} · Zuschläge: ${euro(surchargeTotal)}`;
  }
  const roundingDifference=breakdown.sale-breakdown.calculated;
  const actualProfit=breakdown.sale-breakdown.cost;
  const margin=breakdown.sale>0?actualProfit/breakdown.sale*100:0;
  const lowPrice=recommendations.withWorkTiers.low;
  const premiumPrice=recommendations.withWorkTiers.premium;
  $("resCost").textContent=euro(breakdown.cost);$("resProfit").textContent=euro(breakdown.profit);$("resSale").textContent=euro(breakdown.sale);$("resSaleLabel").textContent=customerObject?"Empfohlener Verkaufspreis":"Verkaufspreis";
  $("resCostCoveringMinimum").textContent=euro(breakdown.cost);
  const agreementText=$("agreementPrice")?.value?.trim()??"";
  const liveAgreementPrice=agreementText===""?null:Number(agreementText.replace(",","."));
  if($("calculatorPriceLadder"))$("calculatorPriceLadder").innerHTML=renderPriceLadder(getPriceLadderData({
    ...breakdown,orderType,recommendedSalePriceWithoutWork:recommendations.withoutWork.sale,
    agreementPrice:Number.isFinite(liveAgreementPrice)?liveAgreementPrice:null
  }),{heading:true,details:true});
  $("resProfitRow").classList.toggle("hidden",customerObject);$("resProfitLabel").textContent=customerObject?"Tatsächlicher Gewinn":"Gewinn";$("resProfitExplanation").textContent="";
  $("resPriceLowWithoutWork").textContent=euro(recommendations.withoutWorkTiers.low);$("resPriceLow").textContent=euro(lowPrice);
  $("resPriceOptimalWithoutWork").textContent=euro(recommendations.withoutWorkTiers.optimal);$("resPriceOptimal").textContent=euro(breakdown.sale);
  $("resPricePremiumWithoutWork").textContent=euro(recommendations.withoutWorkTiers.premium);$("resPricePremium").textContent=euro(premiumPrice);
  $("resRounding").textContent=signedEuro(roundingDifference);$("resActualProfit").textContent=euro(actualProfit);$("resActualProfitExplanation").textContent=`${euro(breakdown.sale)} − ${euro(breakdown.cost)}`;$("resMargin").textContent=`${margin.toLocaleString("de-DE",{maximumFractionDigits:1})} %`;
  $("resPerPiece").textContent=qty>1?`${euro(breakdown.sale/qty)} je Stück`:"";
  $("calcForm").dataset.sale=breakdown.sale;
  $("calcForm").dataset.cost=breakdown.cost;
  $("calcForm").dataset.breakdown=JSON.stringify(breakdown);
  $("calcForm").dataset.qty=qty;
}
$("calcForm").onsubmit=async e=>{
  e.preventDefault();
  const form=$("calcForm"),submit=form.querySelector('button[type="submit"]');
  if(form.dataset.saving)return;
  form.dataset.saving="1";
  if(submit)submit.disabled=true;
  try{
  calculate();
  const title=$("projectName").value.trim()||`${titles[state.activeModule]} ${new Date().toLocaleDateString("de-DE")}`;
  const machine=getMachine();
  const orderType=getOrderType(),customerObject=orderType==="customerObject";
  const customerProcess=$("customerObjectProcess")?.value||null;
  const customerSettings=getCustomerSettings();
  const difficulty=$("difficulty")?.value||null;
  const breakdown=JSON.parse($("calcForm").dataset.breakdown||"{}");
  const existingProject=(editingProjectId||$("calcForm")?.dataset.editingProjectId)?state.projects.find(p=>p.id===(editingProjectId||$("calcForm").dataset.editingProjectId)):null;
  if($("calcForm")?.dataset.editingProjectId&&!existingProject){await appAlert("Das zu bearbeitende Projekt wurde nicht gefunden. Es wurde kein neues Projekt angelegt.");return;}
  if(existingProject)editingProjectId=existingProject.id;
  const saleNow=num($("calcForm").dataset.sale),costNow=num($("calcForm").dataset.cost);const history=[...(existingProject?.priceHistory||[])];if(!existingProject||num(existingProject.sale)!==saleNow||num(existingProject.cost)!==costNow)history.unshift({date:new Date().toISOString(),sale:saleNow,cost:costNow});
  const estimatedCutTime=customerObject&&customerProcess==="engrave"?0:num($("cutMinutes")?.value);
  const estimatedEngravingTime=customerObject&&customerProcess==="cut"?0:num($("engraveMinutes")?.value);
  const estimatorData=customerObject?{
    orderType,process:customerProcess,materialId:"",materialName:$("objectMaterial")?.value.trim()||"Kundenobjekt",machineId:machine?.id||"",machineName:machine?.name||"",
    estimatedCutTime,estimatedEngravingTime,estimatedTotalTime:estimatedCutTime+estimatedEngravingTime,
    actualCutTime:null,actualEngravingTime:null,actualTotalTime:null,estimatedPrice:saleNow,actualPrice:saleNow,materialCost:0,cost:costNow,
    objectValue:num($("objectValue")?.value),riskSurcharge:num($("riskSurcharge")?.value),expressSurcharge:num(breakdown.express),difficulty,difficultyPercent:num(customerSettings.difficulties?.[difficulty])
  }:(existingProject?.estimatorData||null);
  const savedFields=captureCalculatorFields();
  const draftPositions=getCalculatorPositions();
  // Schutz vor Datenverlust: Wenn beim Wiederöffnen der Positioneneditor leer
  // zurückkommt, dürfen gespeicherte Projektpositionen nicht überschrieben werden.
  const savedPositions=draftPositions.length?draftPositions:(Array.isArray(existingProject?.positions)?existingProject.positions.map((p,i)=>normalizePosition(p,i)):[]);
  if(existingProject?.positions?.length&&savedPositions.length<existingProject.positions.length){await appAlert("Die Positionenliste enthält weniger Einträge als das gespeicherte Projekt. Speichern wurde vorsichtshalber abgebrochen. Bitte prüfe die Projektpositionen.");return;}
  if(existingProject?.positions?.length&&!savedPositions.length){await appAlert("Die vorhandenen Projektpositionen konnten nicht geladen werden. Speichern wurde abgebrochen, um Datenverlust zu verhindern.");return;}
  const calculationSnapshot=buildCalculationSnapshot({breakdown,sale:saleNow,cost:costNow,machine,orderType,customerProcess,fields:savedFields,positions:savedPositions});
  let agreementFields;try{agreementFields=readAgreementForm(existingProject||{})}catch(error){await appConfirm(error.message,"Preisvereinbarung prüfen","OK");return}
  if(!await confirmUnderCostAgreement({agreementPrice:agreementFields.agreementPrice,selfCosts:costNow,previousAgreementPrice:existingProject?normalizeAgreementFields(existingProject).agreementPrice:null}))return;
  const selectedCustomerId=$("projectCustomerId")?.value||"";
  const projectStatus=$("projectStatus")?.value||"offer",closed=["done","doneNoInvoice","gifted","billed"].includes(projectStatus);
  const actualSale=projectStatus==="gifted"?0:closed?(agreementFields.agreementPrice??existingProject?.actualPrice??existingProject?.sale??saleNow):saleNow;
  const customerProcessLabel=(CUSTOMER_PROCESS_OPTIONS[state.activeModule]||[]).find(([value])=>value===customerProcess)?.[1]||"Kundenobjekt bearbeiten";
  const manualWorkMinutes=num($("workMinutes")?.value),manualHourlyRate=num(state.settings.hourly),manualWorkCost=manualWorkMinutes/60*manualHourlyRate;
  const project={id:editingProjectId||uid(),recordType:"project",isReference:false,...agreementFields,calculationSource:"calculator",calculationSnapshot,orderType,customerObjectProcess:customerProcess,objectMaterial:$("objectMaterial")?.value.trim()||"",objectValue:customerObject?num($("objectValue")?.value):null,riskSurcharge:customerObject?num($("riskSurcharge")?.value):null,expressSurcharge:customerObject?num(breakdown.express):null,difficulty,difficultyPercent:customerObject?num(customerSettings.difficulties?.[difficulty]):null,pricingBreakdown:breakdown,title,customerId:selectedCustomerId&&selectedCustomerId!=="__new__"?selectedCustomerId:null,customer:"",type:customerObject?customerProcessLabel:orderType==="service"?"Dienstleistung ohne Material":titles[state.activeModule],module:state.activeModule,machineId:machine?.id||"",machineName:machine?.name||"",notes:$("projectNotes")?.value.trim()||"",status:projectStatus,tags:($("projectTags")?.value||"").split(",").map(x=>x.trim()).filter(Boolean),images:existingProject?.images||[],image:null,reference:false,estimatedPrice:customerObject?saleNow:(existingProject?.estimatedPrice??saleNow),recommendedSalePrice:saleNow,recommendedPrice:saleNow,actualPrice:actualSale,estimatedCutTime:customerObject?estimatedCutTime:null,actualCutTime:existingProject?.actualCutTime??null,estimatedEngravingTime:customerObject?estimatedEngravingTime:null,actualEngravingTime:existingProject?.actualEngravingTime??null,estimatedTotalTime:customerObject?estimatedCutTime+estimatedEngravingTime:null,actualTotalTime:existingProject?.actualTotalTime??null,materialCost:customerObject?0:null,estimatorData,priceHistory:history,workSeconds:getTimerSeconds(),manualWorkMinutes,manualHourlyRate,manualWorkCost,sale:actualSale,cost:costNow,qty:num($("calcForm").dataset.qty)||1,productSize,consumables:orderType==="own"?consumableSelections.filter(r=>r.materialId&&num(r.quantity)>0).map(r=>({materialId:r.materialId,quantity:num(r.quantity)})):[],fields:savedFields,created:editingProjectId?(state.projects.find(p=>p.id===editingProjectId)?.created||new Date().toISOString()):new Date().toISOString(),updated:new Date().toISOString()};
  // Neue Projekte speichern keine Adresskopie. Altprojekt-Anschriften bleiben unverändert als historischer Rückfall erhalten.
  if(existingProject?.customerAddress)project.customerAddress=existingProject.customerAddress;else delete project.customerAddress;
  if(existingProject?.fields?.customerAddress)project.fields.customerAddress=existingProject.fields.customerAddress;
  // Die automatisch angelegte erste Position bildet bei Kundenobjekten immer das kundeneigene Objekt mit 0 € ab.
  // Beim Speichern den Positionseditor nicht erneut synchronisieren: dies kann
  // eine bearbeitete erste Position unbeabsichtigt zurücksetzen.
  // Projektpositionen gehören zur Projektakte und bleiben beim erneuten Kalkulieren vollständig erhalten.
  project.positions=savedPositions;
  if(existingProject?.graphicsTimeBookings) project.graphicsTimeBookings=existingProject.graphicsTimeBookings;
  const idx=state.projects.findIndex(p=>p.id===project.id);
  if(idx>=0)state.projects[idx]=project;else state.projects.unshift(project);
  const usedKeys=[project.fields?.matMain,project.fields?.matTransfer,...project.consumables.map(r=>r.materialId)].filter(Boolean);
  usedKeys.forEach(key=>{const sel=resolveMaterialSelection(key);const base=sel?.baseMaterial||sel;if(base)base.lastUsed=new Date().toISOString();});
  if(idx<0){
    const mainSel=resolveMaterialSelection(project.fields?.matMain);const used=num(project.fields?.usageMain);
    const stockTarget=mainSel?.variantId?mainSel.baseMaterial.variants.find(v=>v.id===mainSel.variantId):mainSel;
    if(stockTarget?.trackStock&&used>0){stockTarget.stock=num(stockTarget.stock)-used;stockTarget.stockHistory=Array.isArray(stockTarget.stockHistory)?stockTarget.stockHistory:[];stockTarget.stockHistory.unshift({date:new Date().toISOString(),change:-used,reason:`Projekt: ${title}`});}
  }
  state.lastPrice=project.sale;
  setEditingProjectId(project.id);
  try{
    if(!save()||!await flushCloudSave())throw Error("Gesperrt");
  }catch(error){
    await appAlert("Die Cloud hat den Auftrag nicht bestätigt. Bitte diesen Tab offen lassen und denselben Auftrag erneut speichern. Unter System → Daten & Sicherung kannst du zusätzlich ein Backup herunterladen.","Speicherung nicht bestätigt");
    return;
  }
  renderProjects();
  if(editingProjectId!==project.id)return;
  if(await appConfirm(`${idx>=0?"Projekt aktualisiert.":"Projekt gespeichert."}\nMöchtest du eine neue Kalkulation starten?`,"Gespeichert","Ja"))document.dispatchEvent(new CustomEvent("dla:new-order",{detail:{module:state.activeModule}}));
  }finally{delete form.dataset.saving;if(submit)submit.disabled=false;}
};



export function resetCalculatorState(){
  setEditingProjectId(null);
  consumableSelections=[];
  calculatorPositionProject={module:state.activeModule,orderType:getOrderType(),positions:[]};
  productSize="medium";
}
export function setEditingProjectId(id){ editingProjectId=id||null;if($("calcForm")){if(id)$("calcForm").dataset.editingProjectId=id;else delete $("calcForm").dataset.editingProjectId;} }
export function setCalculatorProductSize(size){ productSize=size||"medium"; }
export function setCalculatorConsumables(rows){ consumableSelections=rows||[]; }
export function getCalculatorProductSize(){ return productSize; }
export function getCalculatorConsumables(){ return consumableSelections; }
