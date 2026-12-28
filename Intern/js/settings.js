import { categoryRate } from "./project-positions.js?v=7.2";
import { $, num, esc, MATERIAL_CATEGORIES, inferMaterialCategory, inferMaterialUseCategory } from "./utils.js?v=7.2";
import { state, save, defaults, replaceState, normalizeProjectRecord, normalizeLearningRecord, normalizeProcessingProfiles, mergeSettings } from "./storage.js?v=7.2";
import { renderMachines } from "./machines.js?v=7.2";
import { renderMaterials } from "./materials.js?v=7.2";
import { renderProjects } from "./projects.js?v=7.2";
import { appAlert } from "./dialogs.js?v=7.2";
function fillMaterialRates(){
  const categories=[...new Set([...Object.values(MATERIAL_CATEGORIES).flat(),...state.materials.map(inferMaterialCategory),...Object.keys(state.settings.materialMarkups||{})])].filter(Boolean).sort((a,b)=>a.localeCompare(b,"de"));
  $("materialRates").innerHTML=categories.map(cat=>`<label>${esc(cat)}<input type="number" step="any" min="0" inputmode="decimal" data-rate-category="${esc(cat)}" value="${categoryRate(cat)??""}" placeholder="Allgemein"></label>`).join("");
}
export function fillSettings(){
  fillMaterialRates();
  renderMachines();
  $("setProfit").value=state.settings.profit;$("setHourly").value=state.settings.hourly;$("setPlotter").value=state.settings.plotter;
  $("setPresse").value=state.settings.presse;$("setReserve").value=state.settings.reserve;$("setPackaging").value=state.settings.packaging;$("setRounding").value=String(state.settings.rounding);
  $("setPaintBaseFee").value=num(state.settings.paintBaseFee??4);
  $("setSandFee").value=num(state.settings.sandFee??2);$("setSolderFee").value=num(state.settings.solderFee??5);
  const glue=state.settings.glueFees||defaults.settings.glueFees;$("setGlueSmall").value=num(glue.small);$("setGlueMedium").value=num(glue.medium);$("setGlueLarge").value=num(glue.large);
  $("setOverhead").value=num(state.settings.overhead);$("setElectricity").value=num(state.settings.electricity);
  $("setDefaultMachine").innerHTML='<option value="">Keine Vorgabe</option>'+state.machines.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join("");
  $("setDefaultMaterial").innerHTML='<option value="">Keine Vorgabe</option>'+state.materials.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join("");
  $("setDefaultMachine").value=state.settings.defaultMachine||"";$("setDefaultMaterial").value=state.settings.defaultMaterial||"";
  const customer=state.settings.customerObject||defaults.settings.customerObject,d=customer.difficulties,r=customer.risks;
  $("setCustomerBaseFee").value=num(customer.baseFee);$("setCustomerMinimum").value=num(customer.minimumPrice);$("setCustomerExpress").value=num(customer.expressFee);
  $("setDifficultyVeryEasy").value=num(d.veryEasy);$("setDifficultyEasy").value=num(d.easy);$("setDifficultyNormal").value=num(d.normal);$("setDifficultyHard").value=num(d.hard);$("setDifficultyVeryHard").value=num(d.veryHard);
  $("setRiskUnder50").value=num(r.under50);$("setRisk50To100").value=num(r.from50To100);$("setRisk100To250").value=num(r.from100To250);$("setRisk250To500").value=num(r.from250To500);$("setRiskOver500").value=num(r.over500);
  const design=state.settings.design||defaults.settings.design;
  $("setDesignHourly").value=num(design.hourlyRate);$("setDesignMinimum").value=num(design.minimumFee);
}
$("settingsForm").onsubmit=e=>{
  e.preventDefault();
  const materialMarkups=Object.fromEntries([...$("materialRates").querySelectorAll("[data-rate-category]")].map(el=>[el.dataset.rateCategory,el.value===""?null:num(el.value)]));
  state.settings={...state.settings,materialMarkups,profit:num($("setProfit").value),hourly:num($("setHourly").value),plotter:num($("setPlotter").value),presse:num($("setPresse").value),reserve:num($("setReserve").value),packaging:num($("setPackaging").value),paintBaseFee:num($("setPaintBaseFee").value),sandFee:num($("setSandFee").value),solderFee:num($("setSolderFee").value),glueFees:{small:num($("setGlueSmall").value),medium:num($("setGlueMedium").value),large:num($("setGlueLarge").value)},rounding:num($("setRounding").value),overhead:num($("setOverhead").value),electricity:num($("setElectricity").value),defaultMachine:$("setDefaultMachine").value,defaultMaterial:$("setDefaultMaterial").value,design:{hourlyRate:num($("setDesignHourly").value),minimumFee:num($("setDesignMinimum").value)},customerObject:{baseFee:num($("setCustomerBaseFee").value),minimumPrice:num($("setCustomerMinimum").value),expressFee:num($("setCustomerExpress").value),difficulties:{veryEasy:num($("setDifficultyVeryEasy").value),easy:num($("setDifficultyEasy").value),normal:num($("setDifficultyNormal").value),hard:num($("setDifficultyHard").value),veryHard:num($("setDifficultyVeryHard").value)},risks:{under50:num($("setRiskUnder50").value),from50To100:num($("setRisk50To100").value),from100To250:num($("setRisk100To250").value),from250To500:num($("setRisk250To500").value),over500:num($("setRiskOver500").value)}}};
  save();appAlert("Einstellungen gespeichert.");
};

$("exportBtn").onclick=()=>{
  const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=`DLA-Kalkulator-Backup-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(url);
};
$("importInput").onchange=async e=>{
  const f=e.target.files?.[0];if(!f)return;
  try{
    const d=JSON.parse(await f.text());
    if(!Array.isArray(d.materials)||!Array.isArray(d.projects))throw new Error();
    replaceState({...defaults,...d,settings:mergeSettings(d.settings)});
    state.processingProfiles=normalizeProcessingProfiles(state.processingProfiles);
    state.machines=Array.isArray(state.machines)&&state.machines.length?state.machines:structuredClone(defaults.machines);
    state.learningRecords=(Array.isArray(state.learningRecords)?state.learningRecords:[]).map(normalizeLearningRecord);
    state.projects=(Array.isArray(state.projects)?state.projects:[]).map(normalizeProjectRecord).filter(Boolean);
    state.materials=(state.materials||[]).map(m=>({...m,mainRole:m.mainRole!==false,consumableRole:Boolean(m.consumableRole||m.area==="Sonstiges"),consumableCategory:m.consumableCategory||"Sonstiges",defaultConsumption:num(m.defaultConsumption),autoAdd:false,favorite:Boolean(m.favorite),category:inferMaterialCategory(m),useCategory:inferMaterialUseCategory(m),supplier:m.supplier||"",image:m.image||"",lastUsed:m.lastUsed||null,width:num(m.width),height:num(m.height),dimensionUnit:m.dimensionUnit||"cm",sheetCount:num(m.sheetCount)||1,scaleWithSize:true,workshopUnit:m.workshopUnit||m.unit||"Einheit",workshopUnitAmount:num(m.workshopUnitAmount)||1,consumptionLevels:{small:num(m.consumptionLevels?.small)||(Boolean(m.scaleWithSize)?num(m.defaultConsumption)*(num(m.sizeFactors?.small)||0.5):num(m.defaultConsumption)),medium:num(m.consumptionLevels?.medium)||num(m.defaultConsumption),large:num(m.consumptionLevels?.large)||(Boolean(m.scaleWithSize)?num(m.defaultConsumption)*(num(m.sizeFactors?.large)||2):num(m.defaultConsumption))},consumableModules:Array.isArray(m.consumableModules)&&m.consumableModules.length?m.consumableModules:["3d","laser","vinyl","textil"],sizeFactors:{small:num(m.sizeFactors?.small)||0.5,medium:num(m.sizeFactors?.medium)||1,large:num(m.sizeFactors?.large)||2}}));save();renderMaterials();renderProjects();fillSettings();appAlert("Backup eingelesen.");
  }catch{appAlert("Ungültige Backup-Datei.");}
  e.target.value="";
};

let deferredPrompt=null;
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredPrompt=e;$("installBtn").classList.remove("hidden")});
$("installBtn").onclick=async()=>{if(!deferredPrompt)return;deferredPrompt.prompt();await deferredPrompt.userChoice;deferredPrompt=null;$("installBtn").classList.add("hidden")};
