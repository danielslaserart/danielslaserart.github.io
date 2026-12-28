import { categoryRate } from "./project-positions.js?v=7.2";
function materialPriceHint(m,item){
  const rate=categoryRate(inferMaterialCategory(m));
  if(rate==null||!(item.unitPrice>0))return "";
  const price=num(item.unitPrice);
  const display=price<.1?(price*(1+rate/100)).toLocaleString("de-DE",{minimumFractionDigits:2,maximumFractionDigits:5})+" €":euro(price+Math.round(price*rate+1e-8)/100);
  return `<small style="display:block;color:#f5d399">Mit ${rate.toLocaleString("de-DE")} %: ${display}/${esc(item.unit)} vor Gewinnaufschlag</small>`;
}
import { $, num, euro, uid, esc, MATERIAL_CATEGORIES, inferMaterialCategory, inferMaterialUseCategory, inferMaterialActivities, categoryOptions, compressProjectImage } from "./utils.js?v=7.3";
import { state, save } from "./storage.js?v=7.2";
import { calculate } from "./calculator.js?v=7.2";
import { appAlert, appConfirm, appForm } from "./dialogs.js?v=7.2";
import { renderMaterialProfileSections, renderMaterialProfileEditor, renderProcessingProfileManager } from "./processing-profiles.js?v=7.2";
const dialog=$("materialDialog");
$("newMaterialBtn").onclick=()=>openMaterial();
$("closeMaterialBtn").onclick=()=>dialog.close();
$("materialSearch").oninput=renderMaterials;
$("materialAreaFilter").onchange=()=>{renderMaterialCategoryFilter();renderMaterials()};
$("materialCategoryFilter").onchange=renderMaterials;
let materialListMode="all";
let allMaterialGroupsOpen=false;
$("showFavoritesBtn").onclick=()=>{materialListMode=materialListMode==="favorites"?"all":"favorites";updateMaterialModeButtons();renderMaterials()};
$("showRecentMaterialsBtn").onclick=()=>{materialListMode=materialListMode==="recent"?"all":"recent";updateMaterialModeButtons();renderMaterials()};
$("toggleMaterialGroupsBtn").onclick=()=>{
  allMaterialGroupsOpen=!allMaterialGroupsOpen;
  $("toggleMaterialGroupsBtn").textContent=allMaterialGroupsOpen?"Alle einklappen":"Alle ausklappen";
  document.querySelectorAll(".material-category").forEach(group=>group.open=allMaterialGroupsOpen);
};
export function updateMaterialModeButtons(){
  $("showFavoritesBtn").classList.toggle("active-filter",materialListMode==="favorites");
  $("showRecentMaterialsBtn").classList.toggle("active-filter",materialListMode==="recent");
}
export function renderMaterialCategoryFilter(){
  const area=$("materialAreaFilter").value,old=$("materialCategoryFilter").value;
  const cats=[...new Set(state.materials.filter(m=>!area||m.area===area).map(m=>inferMaterialCategory(m)))].sort((a,b)=>a.localeCompare(b,"de"));
  $("materialCategoryFilter").innerHTML='<option value="">Alle Kategorien</option>'+cats.map(c=>`<option>${esc(c)}</option>`).join("");
  if(cats.includes(old))$("materialCategoryFilter").value=old;
}
["materialPrice","materialQuantity"].forEach(id=>$(id).oninput=previewUnit);
$("materialUnit").oninput=()=>{previewUnit();toggleMaterialAreaBox();updateWorkshopUnitSentence()};
$("materialWorkshopUnit").oninput=updateWorkshopUnitSentence;
$("materialWorkshopUnitAmount").oninput=updateWorkshopUnitSentence;
$("materialConsumableRole").onchange=toggleConsumableFields;
$("materialArea").onchange=()=>{renderMaterialCategorySelect();toggleMaterialAreaBox()};
let materialImageData="";
$("materialImageInput").onchange=async e=>{const f=e.target.files?.[0];if(!f)return;materialImageData=await compressProjectImage(f);renderMaterialImagePreview()};
$("calculateMaterialAreaBtn").onclick=calculateMaterialPurchasedArea;
$("addMaterialVariantBtn").onclick=()=>{
  editingMaterialVariants.push(normalizeVariant({name:"",unit:$("materialUnit").value,quantity:1,trackStock:true,stock:0}));
  renderMaterialVariantRows();
  toggleMaterialFamilyMode();
};
["materialWidth","materialHeight","materialDimensionUnit","materialSheetCount"].forEach(id=>$(id).oninput=updateMaterialAreaHint);
function renderMaterialCategorySelect(selected=""){$("materialCategory").innerHTML=categoryOptions($("materialArea").value,selected)}
function toggleMaterialAreaBox(){$("materialAreaDimensions").classList.toggle("hidden",!["cm²","m²"].includes($("materialUnit").value))}
function renderMaterialImagePreview(){const box=$("materialImagePreview");box.classList.toggle("hidden",!materialImageData);box.innerHTML=materialImageData?`<img src="${materialImageData}" alt="Materialbild"><button id="removeMaterialImageBtn" type="button">×</button>`:"";if(materialImageData)$("removeMaterialImageBtn").onclick=()=>{materialImageData="";renderMaterialImagePreview()}}
function dimensionToCm(v,u){return num(v)*(u==="mm"?.1:u==="m"?100:1)}
function areaQuantityFromDimensions(item={},purchaseCount=1){
  const unit=String(item.unit||"").toLowerCase(),width=dimensionToCm(item.width,item.dimensionUnit||"cm"),height=dimensionToCm(item.height,item.dimensionUnit||"cm"),sheets=Math.max(1,num(item.sheetCount)||1),purchases=Math.max(1,num(purchaseCount)||1);
  if(!width||!height)return 0;
  if(unit==="cm²"||unit==="cm2")return width*height*sheets*purchases;
  if(unit==="m²"||unit==="m2")return width*height*sheets*purchases/10000;
  return 0;
}
function updateMaterialAreaHint(){const area=dimensionToCm($("materialWidth").value,$("materialDimensionUnit").value)*dimensionToCm($("materialHeight").value,$("materialDimensionUnit").value)*Math.max(1,num($("materialSheetCount").value));$("materialAreaHint").textContent=area?`Gesamtfläche: ${area.toLocaleString("de-DE",{maximumFractionDigits:2})} cm² = ${(area/10000).toLocaleString("de-DE",{maximumFractionDigits:4})} m²`:""}
function calculateMaterialPurchasedArea(){const area=dimensionToCm($("materialWidth").value,$("materialDimensionUnit").value)*dimensionToCm($("materialHeight").value,$("materialDimensionUnit").value)*Math.max(1,num($("materialSheetCount").value));if(!area){appAlert("Bitte Breite und Höhe eingeben.");return}$("materialUnit").value=$("materialUnit").value==="m²"?"m²":"cm²";$("materialQuantity").value=$("materialUnit").value==="m²"?Number((area/10000).toFixed(6)):Number(area.toFixed(2));previewUnit();updateMaterialAreaHint()}
function updateWorkshopUnitSentence(){
  const workshopName=$("materialWorkshopUnit")?.value.trim()||"Werkstatt-Einheit";
  const purchaseUnit=$("materialUnit")?.value||"Einheit";
  const amount=$("materialWorkshopUnitAmount")?.value||"1";
  const label=$("materialWorkshopAmountLabel");
  const suffix=$("materialWorkshopUnitSuffix");
  const example=$("materialWorkshopUnitExample");
  if(label) label.childNodes[0].nodeValue=`1 ${workshopName} entspricht `;
  if(suffix) suffix.textContent=purchaseUnit;
  if(example) example.textContent=`1 ${workshopName} = ${amount} ${purchaseUnit}`;
}
function toggleConsumableFields(){
  $("consumableSettings").classList.toggle("hidden",!$("materialConsumableRole").checked);
  updateWorkshopUnitSentence();
}
function toggleMaterialFamilyMode(){
  const hasVariants=editingMaterialVariants.length>0;
  $("materialBasePurchaseFields")?.classList.toggle("hidden",hasVariants);
  $("materialFamilyHint")?.classList.toggle("hidden",!hasVariants);
  if($("materialPrice"))$("materialPrice").required=!hasVariants;
  if($("materialQuantity"))$("materialQuantity").required=!hasVariants;
}


let editingMaterialVariants=[];
function normalizeVariant(v,m={}){
  const dimensions={...m,...v},quantity=Math.max(0.000001,num(v?.quantity)||1),areaQuantity=areaQuantityFromDimensions(dimensions,quantity),price=num(v?.price);
  const images=Array.isArray(v?.images)?v.images.filter(Boolean):(v?.image?[v.image]:[]);
  return {id:v?.id||uid(),name:v?.name||"",price,quantity,unit:v?.unit||m.unit||"Stück",unitPrice:price/(areaQuantity||quantity),width:num(v?.width),height:num(v?.height),dimensionUnit:v?.dimensionUnit||m.dimensionUnit||"cm",sheetCount:Math.max(1,num(v?.sheetCount)||1),trackStock:Boolean(v?.trackStock),stock:num(v?.stock),minStock:num(v?.minStock),favorite:Boolean(v?.favorite),images,image:images[0]||"",note:v?.note||"",location:v?.location||"",supplier:v?.supplier||"",properties:v?.properties||"",stockHistory:Array.isArray(v?.stockHistory)?v.stockHistory:[]};
}
function syncVariantTitleImage(v){
  v.images=Array.isArray(v.images)?v.images.filter(Boolean):[];
  v.image=v.images[0]||"";
}
function renderMaterialVariantRows(){
  const box=$("materialVariantRows");if(!box)return;
  box.innerHTML=editingMaterialVariants.length?editingMaterialVariants.map((v,i)=>{
    syncVariantTitleImage(v);
    const gallery=v.images.length?`<div class="variant-image-gallery">${v.images.map((img,j)=>`<div class="variant-gallery-item ${j===0?"is-title":""}"><img src="${img}" alt="Bild ${j+1} von ${esc(v.name||"Variante")}">${j===0?`<span class="title-image-badge">Titelbild</span>`:`<button class="ghost tiny set-variant-title" data-set-v-title="${i}:${j}" type="button">Als Titel</button>`}<button class="image-remove-mini" data-remove-v-gallery="${i}:${j}" type="button" aria-label="Bild entfernen">×</button></div>`).join("")}</div>`:`<div class="variant-edit-thumb variant-image-placeholder">🖼️</div>`;
    return `<div class="variant-row" data-variant-row="${i}" data-variant-id="${esc(v.id)}">
    <div class="variant-image-editor">
      ${gallery}
      <div class="variant-image-actions">
        <label class="secondary small file-button">📷 Foto aufnehmen<input data-v-camera="${i}" type="file" accept="image/*" capture="environment"></label>
        <label class="secondary small file-button">🖼️ Aus Galerie<input data-v-gallery="${i}" type="file" accept="image/*" multiple></label>
      </div>
      <small class="variant-image-help">Bis zu 6 Bilder. Das erste Bild ist das Titelbild.</small>
    </div>
    <label>Bezeichnung<input data-v-field="name" data-v-index="${i}" value="${esc(v.name)}" placeholder="z. B. 20×20 cm"></label>
    <label>Einkaufspreis (€)<input data-v-field="price" data-v-index="${i}" type="number" min="0" step="any" value="${num(v.price)}"></label>
    <label>Gekaufte Menge<input data-v-field="quantity" data-v-index="${i}" type="number" min="0.000001" step="any" value="${num(v.quantity)||1}"></label>
    <label>Einheit<select data-v-field="unit" data-v-index="${i}">${["Stück","g","kg","cm²","m²","cm","m","ml","l"].map(u=>`<option ${u===v.unit?"selected":""}>${u}</option>`).join("")}</select></label>
    <div class="field-grid variant-sheet-dimensions">
      <label>Plattenbreite<input data-v-field="width" data-v-index="${i}" type="number" min="0" step="any" value="${num(v.width)}" placeholder="z. B. 30"></label>
      <label>Plattenhöhe<input data-v-field="height" data-v-index="${i}" type="number" min="0" step="any" value="${num(v.height)}" placeholder="z. B. 60"></label>
      <label>Maßeinheit<select data-v-field="dimensionUnit" data-v-index="${i}">${["mm","cm","m"].map(u=>`<option ${u===v.dimensionUnit?"selected":""}>${u}</option>`).join("")}</select></label>
      <label>Platten je Kauf<input data-v-field="sheetCount" data-v-index="${i}" type="number" min="1" step="1" value="${Math.max(1,num(v.sheetCount)||1)}"></label>
    </div>
    <label>Lieferant der Variante<input data-v-field="supplier" data-v-index="${i}" value="${esc(v.supplier||"")}" placeholder="optional, sonst gilt der Lieferant oben"></label>
    <label>Lagerplatz<input data-v-field="location" data-v-index="${i}" value="${esc(v.location||"")}" placeholder="optional, z. B. Regal B3"></label>
    <label class="variant-note-field">Eigenschaften<input data-v-field="properties" data-v-index="${i}" value="${esc(v.properties||"")}" placeholder="z. B. Farbe: Schwarz · Stärke: 3 mm"></label>
    <label class="variant-note-field">Notiz<input data-v-field="note" data-v-index="${i}" value="${esc(v.note||"")}" placeholder="optional, z. B. matt / raue Kante"></label>
    <button class="danger remove-variant" data-remove-variant="${i}" type="button">Entfernen</button>
    <div class="variant-stock-box">
      <label class="check-row"><input data-v-field="trackStock" data-v-index="${i}" type="checkbox" ${v.trackStock?"checked":""}><span>Stückbestand verwalten</span></label>
      <label>Aktueller Bestand<input data-v-field="stock" data-v-index="${i}" type="number" step="1" value="${num(v.stock)}"></label>
      <label>Mindestbestand<input data-v-field="minStock" data-v-index="${i}" type="number" min="0" step="1" value="${num(v.minStock)}"></label>
    </div>
  </div>`}).join(""):'<div class="empty-state compact">Noch keine Varianten. Für Schiefergrößen einfach „+ Variante“ drücken.</div>';
  box.querySelectorAll("[data-v-field]").forEach(el=>el.oninput=()=>{const v=editingMaterialVariants[+el.dataset.vIndex];const f=el.dataset.vField;v[f]=el.type==="checkbox"?el.checked:(el.type==="number"?num(el.value):el.value);});
  async function addVariantImages(index,files){
    const v=editingMaterialVariants[index];v.images=Array.isArray(v.images)?v.images:[];
    const free=Math.max(0,6-v.images.length);
    for(const file of Array.from(files).slice(0,free))v.images.push(await compressProjectImage(file));
    syncVariantTitleImage(v);renderMaterialVariantRows();
  }
  box.querySelectorAll("[data-v-camera]").forEach(input=>input.onchange=async()=>{if(input.files?.length)await addVariantImages(+input.dataset.vCamera,input.files);});
  box.querySelectorAll("[data-v-gallery]").forEach(input=>input.onchange=async()=>{if(input.files?.length)await addVariantImages(+input.dataset.vGallery,input.files);});
  box.querySelectorAll("[data-set-v-title]").forEach(b=>b.onclick=()=>{const [i,j]=b.dataset.setVTitle.split(":").map(Number);const v=editingMaterialVariants[i];const [img]=v.images.splice(j,1);v.images.unshift(img);syncVariantTitleImage(v);renderMaterialVariantRows();});
  box.querySelectorAll("[data-remove-v-gallery]").forEach(b=>b.onclick=()=>{const [i,j]=b.dataset.removeVGallery.split(":").map(Number);const v=editingMaterialVariants[i];v.images.splice(j,1);syncVariantTitleImage(v);renderMaterialVariantRows();});
  box.querySelectorAll("[data-remove-variant]").forEach(b=>b.onclick=()=>{
    editingMaterialVariants.splice(+b.dataset.removeVariant,1);
    renderMaterialVariantRows();
    toggleMaterialFamilyMode();
  });
  toggleMaterialFamilyMode();
}
function selectionKey(materialId,variantId=""){return variantId?`${materialId}::${variantId}`:materialId;}
export function resolveMaterialSelection(value){
  if(!value)return null;const [materialId,variantId]=String(value).split("::");const material=state.materials.find(m=>m.id===materialId);if(!material)return null;
  const variant=variantId?(material.variants||[]).find(v=>v.id===variantId):null;
  if(!variant)return material;
  const resolved={...material,...variant,id:selectionKey(material.id,variant.id),materialId:material.id,variantId:variant.id,name:`${material.name} – ${variant.name}`,baseMaterial:material};
  const areaQuantity=areaQuantityFromDimensions(resolved,resolved.quantity);
  if(areaQuantity>0)resolved.unitPrice=num(resolved.price)/areaQuantity;
  return resolved;
}
export function materialSelections(area=null,role="main"){
  const out=[];state.materials.filter(m=>(!area||m.area===area)&&(role!=="main"||m.mainRole!==false)).forEach(m=>{
    if((m.variants||[]).length)m.variants.forEach(v=>out.push(resolveMaterialSelection(selectionKey(m.id,v.id))));else out.push(m);
  });return out.filter(Boolean).sort((a,b)=>(b.favorite-a.favorite)||(b.baseMaterial?.favorite-a.baseMaterial?.favorite)||a.name.localeCompare(b.name,"de"));
}
async function adjustStock(materialId,variantId=""){
  const m=state.materials.find(x=>x.id===materialId);if(!m)return;const target=variantId?(m.variants||[]).find(v=>v.id===variantId):m;if(!target)return;
  const entry=await appForm({title:"Bestand ändern",message:`${m.name}${variantId?" – "+target.name:""}`,fields:[{name:"change",label:"Änderung (positiv = Zugang, negativ = Abgang)",value:"-1",inputmode:"decimal"},{name:"reason",label:"Grund",value:"Ausschuss"}],cancelText:"Abbrechen",acceptText:"Übernehmen",validate:(v,parse)=>!parse(v.change)?"Bitte eine Änderung ungleich 0 eingeben.":""});if(!entry)return;const change=num(entry.change);if(!change)return;
  const reason=entry.reason||"Manuelle Korrektur";
  target.trackStock=true;target.stock=num(target.stock)+change;target.stockHistory=Array.isArray(target.stockHistory)?target.stockHistory:[];target.stockHistory.unshift({date:new Date().toISOString(),change,reason});save();renderMaterials();
}
function toggleFavorite(materialId,variantId=""){
  const m=state.materials.find(x=>x.id===materialId);if(!m)return;const target=variantId?(m.variants||[]).find(v=>v.id===variantId):m;if(!target)return;target.favorite=!target.favorite;save();renderMaterials();
}

function scrollToMaterialEditor(variantId=""){
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const target=variantId?dialog.querySelector(`[data-variant-id="${CSS.escape(variantId)}"]`):dialog.querySelector(".dialog-card");
    if(!target)return;
    target.scrollIntoView({behavior:"smooth",block:"start"});
    target.classList.add("material-editor-target");
    setTimeout(()=>target.classList.remove("material-editor-target"),1400);
  }));
}
function scrollToFamilyProfile(profileId=""){
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const section=$("materialEditorProfileHost")?.querySelector(".material-editor-profiles");
    if(!section)return;
    section.open=true;
    requestAnimationFrame(()=>{
      const target=section.querySelector(`[data-profile-card-id="${CSS.escape(profileId)}"]`);
      if(!target){
        appAlert("Das ausgewählte Familienprofil wurde nicht gefunden. Es wurde kein anderes Profil geöffnet.","Profil nicht gefunden");
        return;
      }
      target.scrollIntoView({behavior:"smooth",block:"start"});
      target.classList.add("material-editor-target");
      setTimeout(()=>target.classList.remove("material-editor-target"),1400);
    });
  }));
}
export function openMaterialEditor(materialId="",variantId=""){
  const material=materialId?state.materials.find(item=>item.id===materialId):null;
  if(materialId&&!material){appAlert("Das ausgewählte Material wurde nicht gefunden. Es wurden keine Daten geöffnet oder verändert.","Material nicht gefunden");return}
  const variant=variantId?(material?.variants||[]).find(item=>item.id===variantId):null;
  if(variantId&&!variant){appAlert("Die ausgewählte Variante wurde nicht gefunden. Es wurde keine andere Variante geöffnet.","Variante nicht gefunden");return}
  openMaterial(material,{variantId});
}
export function openFamilyProfileEditor(familyId="",profileId=""){
  const family=state.materials.find(material=>material.id===familyId);
  const profile=state.processingProfiles.find(item=>item.id===profileId&&item.scope==="family"&&item.familyId===familyId);
  if(!family){appAlert("Die zugehörige Materialfamilie wurde nicht gefunden. Es wurden keine Daten geöffnet oder verändert.","Materialfamilie nicht gefunden");return}
  if(!profile){appAlert("Das ausgewählte Familienprofil wurde nicht gefunden. Es wurde kein anderes Profil geöffnet.","Profil nicht gefunden");return}
  openMaterial(family);
  scrollToFamilyProfile(profileId);
}
document.addEventListener("dla:open-family-profile",event=>{
  const {familyId="",profileId=""}=event.detail||{};
  openFamilyProfileEditor(familyId,profileId);
});
function openMaterial(m=null,{variantId="",preset=null,addVariant=false}={}){
  const defaults=m||preset||{area:"3D-Druck",name:""};
  const variant=variantId?(m?.variants||[]).find(item=>item.id===variantId):null;
  $("materialDialogTitle").textContent=variant?`${m.name} – ${variant.name} bearbeiten`:m?`${m.name} bearbeiten`:"Material hinzufügen";
  $("materialId").value=m?.id||"";
  $("materialName").value=m?.name||"";
  $("materialArea").value=defaults.area||"3D-Druck";
  $("materialUseCategory").value=inferMaterialUseCategory(defaults);
  const suitableActivities=inferMaterialActivities(defaults);
  document.querySelectorAll("[data-material-activity]").forEach(cb=>cb.checked=suitableActivities.includes(cb.value));
  renderMaterialCategorySelect(defaults.category||inferMaterialCategory(defaults));
  $("materialSupplier").value=m?.supplier||"";
  $("materialManufacturer").value=m?.manufacturer||"";
  $("materialColor").value=m?.color||"";
  $("materialLocation").value=m?.location||"";
  materialImageData=m?.image||"";renderMaterialImagePreview();
  $("materialWidth").value=m?.width||"";$("materialHeight").value=m?.height||"";$("materialDimensionUnit").value=m?.dimensionUnit||"cm";$("materialSheetCount").value=m?.sheetCount||1;
  $("materialPrice").value=m?.price??"";
  $("materialQuantity").value=defaults.quantity??"";
  $("materialSalePrice").value=m?.salePrice??"";
  $("materialStock").value=m?.stock??"";
  $("materialMinStock").value=m?.minStock??"";
  $("materialQrCode").value=m?.qrCode||"";
  $("materialUnit").value=defaults.unit||"g";
  $("materialNote").value=m?.note||"";
  editingMaterialVariants=(m?.variants||[]).map(v=>normalizeVariant(v,m));renderMaterialVariantRows();toggleMaterialFamilyMode();
  if(variantId){
    const index=editingMaterialVariants.findIndex(item=>item.id===variantId);
    $("materialVariantRows").querySelector(`[data-variant-row="${index}"]`)?.setAttribute("data-variant-id",variantId);
  }
  $("materialMainRole").checked=m?m.mainRole!==false:true;
  $("materialConsumableRole").checked=m?Boolean(m.consumableRole):false;
  $("materialWorkshopUnit").value=m?.workshopUnit||m?.unit||"";
  $("materialWorkshopUnitAmount").value=m?.workshopUnitAmount??1;
  $("consumptionSmall").value=m?.consumptionLevels?.small??(m?.scaleWithSize?num(m?.defaultConsumption)*(num(m?.sizeFactors?.small)||0.5):m?.defaultConsumption??"");
  $("consumptionMedium").value=m?.consumptionLevels?.medium??m?.defaultConsumption??"";
  $("consumptionLarge").value=m?.consumptionLevels?.large??(m?.scaleWithSize?num(m?.defaultConsumption)*(num(m?.sizeFactors?.large)||2):m?.defaultConsumption??"");
  $("materialAutoAdd").checked=false;
  $("materialFavorite").checked=m?Boolean(m.favorite):false;
  $("materialConsumableCategory").value=m?.consumableCategory||"Sonstiges";
  const modules=m?.consumableModules||["3d","laser","vinyl","textil"];
  document.querySelectorAll("[data-consumable-module]").forEach(cb=>cb.checked=modules.includes(cb.value));
  toggleConsumableFields();toggleMaterialAreaBox();updateMaterialAreaHint();
  previewUnit();updateWorkshopUnitSentence();
  renderMaterialProfileEditor(variantId||m?.id||"");
  $("materialEditorDangerZone").classList.toggle("hidden",!m);
  $("deleteMaterialInEditorBtn").dataset.materialId=m?.id||"";
  if(addVariant){
    const row=normalizeVariant({quantity:1,unit:m.variants[0]?.unit||m.unit,trackStock:false});
    editingMaterialVariants.push(row);
    renderMaterialVariantRows();
    variantId=row.id;
    $("materialDialogTitle").textContent=m.name+" – Variante hinzufügen";
  }
  dialog.showModal();
  if(addVariant){
    const field=$("materialVariantRows").querySelector('[data-variant-row="'+(editingMaterialVariants.length-1)+'"] [data-v-field="name"]');
    field.required=true;
    field.focus({preventScroll:true});
  }
  if(preset)$("materialName").focus({preventScroll:true});
  scrollToMaterialEditor(variantId);
}
function previewUnit(){
  const q=num($("materialQuantity").value),p=num($("materialPrice").value);
  $("unitPreview").textContent=q>0?`${euro(p/q)} / ${$("materialUnit").value}`:"0,00 €";
}
$("materialForm").onsubmit=e=>{
  e.preventDefault();
  const name=$("materialName").value.trim(),price=num($("materialPrice").value),quantity=num($("materialQuantity").value);
  const hasVariants=editingMaterialVariants.some(v=>v.name.trim());
  if(!name){appAlert("Bitte einen Materialnamen eingeben.");return}
  if(!hasVariants&&quantity<=0){appAlert("Bitte eine gültige gekaufte Menge eingeben.");return}
  if(hasVariants){
    const invalid=editingMaterialVariants.filter(v=>v.name.trim()).some(v=>num(v.quantity)<=0);
    if(invalid){appAlert("Bitte bei jeder Variante eine gültige gekaufte Menge eingeben.");return}
  }
  const modules=[...document.querySelectorAll("[data-consumable-module]:checked")].map(cb=>cb.value);
  const suitableActivities=[...document.querySelectorAll("[data-material-activity]:checked")].map(cb=>cb.value);
  const item={
    id:$("materialId").value||uid(),name,area:$("materialArea").value,category:$("materialCategory").value||"Sonstiges",useCategory:$("materialUseCategory").value||inferMaterialUseCategory({area:$("materialArea").value,name}),suitableActivities,supplier:$("materialSupplier").value.trim(),manufacturer:$("materialManufacturer").value.trim(),color:$("materialColor").value.trim(),location:$("materialLocation").value.trim(),image:hasVariants?"":materialImageData,
    // Familien behalten ihre Plattenmaße. Frühere Versionen haben diese beim
    // Anlegen einer Variante versehentlich auf 0 gesetzt.
    width:num($("materialWidth").value),height:num($("materialHeight").value),dimensionUnit:$("materialDimensionUnit").value,sheetCount:Math.max(1,num($("materialSheetCount").value)),
    price:hasVariants?0:price,quantity:hasVariants?1:quantity,unit:$("materialUnit").value,salePrice:num($("materialSalePrice").value),stock:num($("materialStock").value),minStock:num($("materialMinStock").value),trackStock:num($("materialStock").value)>0||num($("materialMinStock").value)>0,qrCode:$("materialQrCode").value.trim(),
    note:$("materialNote").value.trim(),unitPrice:hasVariants?0:price/quantity,variants:editingMaterialVariants.filter(v=>v.name.trim()).map(v=>normalizeVariant(v,{unit:$("materialUnit").value})),stockHistory:state.materials.find(x=>x.id===$("materialId").value)?.stockHistory||[],mainRole:$("materialMainRole").checked,consumableRole:$("materialConsumableRole").checked,
    consumableCategory:$("materialConsumableCategory").value,defaultConsumption:num($("consumptionMedium").value),
    workshopUnit:$("materialWorkshopUnit").value.trim()||$("materialUnit").value,workshopUnitAmount:num($("materialWorkshopUnitAmount").value)||1,
    consumptionLevels:{small:num($("consumptionSmall").value),medium:num($("consumptionMedium").value),large:num($("consumptionLarge").value)},
    autoAdd:false,favorite:$("materialFavorite").checked,scaleWithSize:true,
    consumableModules:modules.length?modules:["3d","laser","vinyl","textil"],
    sizeFactors:{small:1,medium:1,large:1}
  };
  const i=state.materials.findIndex(x=>x.id===item.id); if(i>=0) state.materials[i]=item; else state.materials.push(item);
  save();dialog.close();renderMaterials();
  const savedGroup=[...$("materialList").querySelectorAll("[data-category]")].find(g=>g.dataset.category===inferMaterialCategory(item));
  if(savedGroup)savedGroup.open=true;
};
const electronicsPresets={
 filament:{name:"WIYETY LED-Filament 300 mm, 3 V, 2200 K",category:"LED & Beleuchtung",price:16.99,quantity:10,unit:"Stück",note:"Amazon; 10er-Pack. Preis aus früherer Produktauswahl, bitte aktuellen Einkaufspreis prüfen."},
 cob:{name:"Aclorol COB-LED-Band 5 V, 3000 K, 1 m",category:"LED & Beleuchtung",price:5.94,quantity:1,unit:"m",note:"Amazon; Preis aus früherer Produktauswahl, bitte tatsächliche Bestellvariante prüfen."},
 psu15:{name:"Steckernetzteil 15 V / 1 A, DC",category:"Netzteile & Stromversorgung",price:10.95,quantity:1,unit:"Stück",note:"Amazon; genauen Stecker und Polarität am gekauften Netzteil prüfen. Preis aus früherer Produktauswahl."},
 psu12:{name:"Steckernetzteil 12 V / 1 A, DC (vergleichbar)",category:"Netzteile & Stromversorgung",price:0,quantity:1,unit:"Stück",note:"Vergleichsartikel, noch kein konkreter Kaufpreis. Steckergröße, Polarität und Sicherheitskennzeichnung vor Kauf prüfen."},
 r47:{name:"Widerstand 47 Ω / 1 W",category:"Widerstände",price:3.99,quantity:10,unit:"Stück",note:"Amazon; 10er-Set als früheres Preisbeispiel. Belastbarkeit 1 W beachten."},
 r30:{name:"Widerstand 30 Ω",category:"Widerstände",price:0,quantity:1,unit:"Stück",note:"Amazon; Widerstandswert 30 Ohm, nicht 30 Stück. Preis und Belastbarkeit noch prüfen."},
 batterybox:{name:"Happyyami AA-Batteriebox transparent mit Schalter",category:"Batterien & Akkus",price:16.29,quantity:10,unit:"Stück",note:"Amazon; 10er-Pack, transparenter Batteriehalter mit Schalter. Anzahl AA-Zellen nicht angegeben."},
 cable2:{name:"Urcianow Kabel 2-adrig 0,2 mm² / 24 AWG schwarz, verzinnt",category:"Kabel & Steckverbinder",price:9.49,quantity:10,unit:"m",note:"Amazon; 10 m, schwarzes PVC, verzinntes Kupfer."}
};
// Einmaliger Import in den angemeldeten Datenbestand; vorhandene Materialien niemals überschreiben.
$("electronicsMaterialImportBtn")?.addEventListener("click",async()=>{
 const entries=Object.entries(electronicsPresets);
 const existing=new Set(state.materials.filter(m=>m.area==="Elektronik").map(m=>String(m.name||"").trim().toLocaleLowerCase("de")));
 const missing=entries.filter(([,p])=>!existing.has(p.name.toLocaleLowerCase("de")));
 if(!missing.length){appAlert("Alle Elektronikmaterialien sind bereits vorhanden.");return}
 if(!await appConfirm(missing.length+" Elektronikmaterialien als neue Einträge speichern? Unbekannter Lagerbestand wird mit 0 angesetzt; vorhandene Materialien bleiben unverändert.","Elektronikmaterialien importieren","Materialien speichern"))return;
 for(const [key,p] of missing){
  const perPiece=p.price>0?p.price/p.quantity:0;
  const length=p.unit==="m";
  state.materials.push({
   id:uid(),name:p.name,area:"Elektronik",category:p.category,
   useCategory:"accessory",suitableActivities:["assemble","material","other"],
   supplier:"Amazon",manufacturer:"",color:"",location:"",image:"",
   price:p.price,quantity:p.quantity,unit:p.unit,unitPrice:perPiece,
   workshopUnit:length?"cm":"Stück",workshopUnitAmount:length?0.01:1,
   mainRole:false,consumableRole:true,consumableCategory:p.category,
   defaultConsumption:1,consumptionLevels:{small:1,medium:1,large:1},
   consumableModules:["3d","laser","vinyl","textil"],
   stock:0,minStock:0,trackStock:false,stockHistory:[],
   salePrice:0,variants:[],favorite:false,autoAdd:false,scaleWithSize:false,
   note:p.note+" Materialverbrauch im Rechner als "+(length?"cm":"Stück")+" eingeben."
  });
 }
 save();renderMaterialCategoryFilter();renderMaterials();
 appAlert(missing.length+" Elektronikmaterialien gespeichert. Lagerbestand und Einkaufspreise bitte anhand deiner Bestellungen prüfen.");
});
$("electronicsMaterialPresetBtn")?.addEventListener("click",()=>{
 const preset=electronicsPresets[$("electronicsMaterialPreset")?.value];if(!preset)return;
 openMaterialEditor();
 $("materialName").value=preset.name;
 $("materialArea").value="Elektronik";
 $("materialArea").dispatchEvent(new Event("change"));
 $("materialCategory").value=preset.category;
 $("materialUseCategory").value="accessory";
 $("materialPrice").value=preset.price||"";
 $("materialQuantity").value=preset.quantity;
 if([...$("materialUnit").options].some(o=>o.value===preset.unit))$("materialUnit").value=preset.unit;
 $("materialNote").value=preset.note;
 $("materialSupplier").value="Amazon";
 $("materialMainRole").checked=false;
 $("materialConsumableRole").checked=true;
 $("materialWorkshopUnit").value=preset.unit==="m"?"cm":"Stück";
 $("materialWorkshopUnitAmount").value=preset.unit==="m"?0.01:1;
 const categorySelect=$("materialConsumableCategory");
 if(![...categorySelect.options].some(o=>o.value===preset.category))categorySelect.add(new Option(preset.category,preset.category));
 categorySelect.value=preset.category;
 document.querySelectorAll("[data-material-activity]").forEach(cb=>cb.checked=["assemble","material","other"].includes(cb.value));
 document.querySelectorAll("[data-consumable-module]").forEach(cb=>cb.checked=true);
 ["consumptionSmall","consumptionMedium","consumptionLarge"].forEach(id=>$(id).value="1");
 toggleConsumableFields();
 $("materialPrice").dispatchEvent(new Event("input"));
});
export function renderMaterials(){
  renderMaterialCategoryFilter();
  const term=$("materialSearch").value.toLowerCase().trim(),area=$("materialAreaFilter").value,category=$("materialCategoryFilter").value;
  let list=state.materials.filter(m=>{
    const variantText=(m.variants||[]).map(v=>`${v.name} ${v.note||""} ${v.location||""} ${v.supplier||""} ${v.properties||""}`).join(" ");
    const hay=`${m.name} ${m.note||""} ${m.supplier||""} ${m.manufacturer||""} ${m.color||""} ${m.location||""} ${m.qrCode||""} ${inferMaterialCategory(m)} ${variantText}`.toLowerCase();
    return (!term||hay.includes(term))&&(!area||m.area===area)&&(!category||inferMaterialCategory(m)===category);
  });
  if(materialListMode==="favorites")list=list.filter(m=>m.favorite||(m.variants||[]).some(v=>v.favorite));
  if(materialListMode==="recent")list=list.filter(m=>m.lastUsed).sort((a,b)=>new Date(b.lastUsed)-new Date(a.lastUsed));
  else list.sort((a,b)=>(b.favorite-a.favorite)||inferMaterialCategory(a).localeCompare(inferMaterialCategory(b),"de")||a.name.localeCompare(b.name,"de"));
  const groups=new Map();
  list.forEach(m=>{const c=inferMaterialCategory(m);if(!groups.has(c))groups.set(c,[]);groups.get(c).push(m)});
  $("materialList").innerHTML=list.length?[...groups.entries()].map(([cat,items],groupIndex)=>`
    <details class="material-category card" data-category="${esc(cat)}">
      <summary><span>${esc(cat)}</span><small>${items.length} ${items.length===1?"Material":"Materialien"}</small></summary>
      <div class="material-category-tools">${[...new Set(items.map(m=>m.area))].map(a=>`<button type="button" class="secondary small" data-add-category="${esc(cat)}" data-area="${esc(a)}">＋ Material hinzufügen${items.some(m=>m.area!==a)?" · "+esc(a):""}</button>`).join("")}</div>
      <div class="material-category-items">${items.map(m=>`
        <article class="material-item-compact ${(m.variants||[]).length?"material-family-item":""} ${(m.trackStock&&num(m.stock)<=num(m.minStock))||(m.variants||[]).some(v=>v.trackStock&&num(v.stock)<=num(v.minStock))?"low-stock":""}">
          ${(m.variants||[]).length?"":(m.image?`<img class="material-thumb" src="${m.image}" alt="">`:`<div class="material-thumb material-thumb-empty">${m.favorite?"★":"▦"}</div>`)}
          <div class="material-main"><div class="item-title">${m.favorite?"★ ":""}${esc(m.name)}</div><div class="item-meta">${esc(m.area)}${m.supplier?" · "+esc(m.supplier):""}${m.note?" · "+esc(m.note):""}</div><div class="material-role-tags">${(m.variants||[]).length?'<span>Materialfamilie</span>':''}${m.mainRole!==false?'<span>Hauptmaterial</span>':''}${m.consumableRole?'<span>Verbrauch</span>':''}${m.lastUsed?`<span>Zuletzt ${new Date(m.lastUsed).toLocaleDateString("de-DE")}</span>`:""}</div>
          ${(m.variants||[]).length?`<div class="variant-list">${m.variants.map(v=>`<div class="variant-card-mini">${v.image?`<img class="variant-mini-thumb" src="${v.image}" alt="">`:`<div class="variant-mini-thumb variant-image-placeholder">🖼️</div>`}<div><strong>${v.favorite?"★ ":""}${esc(v.name)}</strong><small>EK ${euro(v.unitPrice)}/${esc(v.unit)}${v.trackStock?` · ${num(v.stock)} Stk.${num(v.stock)<=num(v.minStock)?' ⚠️':''}`:""}${v.properties?` · ${esc(v.properties)}`:""}${v.location?` · ${esc(v.location)}`:""}</small>${materialPriceHint(m,v)}</div></div>`).join("")}</div>`:""}</div>
          <div class="material-price-block"><strong>${(m.variants||[]).length?`${m.variants.length} ${m.variants.length===1?"Variante":"Varianten"}`:euro(m.unitPrice)}</strong><small>${(m.variants||[]).length?"":`/${esc(m.unit)} EK`}</small>${m.variants?.length?"":materialPriceHint(m,m)}</div>
          ${!(m.variants||[]).length?`<div class="material-action-row"><button data-favorite-material="${m.id}" class="ghost small">${m.favorite?"★":"☆"} ${esc(m.name)}</button><button data-stock-material="${m.id}" class="ghost small" ${m.trackStock?"":'disabled title="Bestandsverwaltung ist für dieses Material nicht aktiv"'}>± Bestand (${num(m.stock)})</button><button data-edit="${m.id}" class="ghost small">Bearbeiten</button></div>`:""}
          ${(m.variants||[]).length?`<div class="material-variant-actions"><button type="button" class="ghost small material-add-variant" data-add-variant="${esc(m.id)}">＋ Variante hinzufügen</button>${m.variants.map(v=>`<div class="variant-action-group"><div class="variant-action-row"><button data-favorite-variant="${m.id}::${v.id}" class="ghost small">${v.favorite?"★":"☆"} ${esc(v.name)}</button><button data-stock-variant="${m.id}::${v.id}" class="ghost small" ${v.trackStock?"":'disabled title="Bestandsverwaltung ist für diese Variante nicht aktiv"'}>± Bestand (${num(v.stock)})</button><button data-edit-variant="${m.id}::${v.id}" class="ghost small">Bearbeiten</button></div><div class="material-processing-profiles variant-profile-section" data-material-profile-section="${v.id}"></div></div>`).join("")}</div>`:""}
          ${!(m.variants||[]).length?`<div class="material-processing-profiles" data-material-profile-section="${m.id}"></div>`:""}
        </article>`).join("")}</div>
    </details>`).join(""):`<div class="empty-state">Keine passenden Materialien gefunden.</div>`;
  $("materialList").querySelectorAll("[data-add-category]").forEach(b=>b.onclick=()=>{
    const {area,addCategory:category}=b.dataset;
    const units=new Set(state.materials.filter(m=>m.area===area&&inferMaterialCategory(m)===category).flatMap(m=>m.variants?.length?m.variants.map(v=>v.unit||m.unit):[m.unit]).filter(Boolean));
    const unit=units.size===1?[...units][0]:area==="3D-Druck"?"g":"Stück";
    openMaterial(null,{preset:{area,category,unit,quantity:unit==="Stück"?1:"",name:""}});
  });
  $("materialList").querySelectorAll("[data-add-variant]").forEach(b=>b.onclick=()=>{
    const family=state.materials.find(m=>m.id===b.dataset.addVariant);
    if(family?.variants?.length)openMaterial(family,{addVariant:true});
  });
  document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>openMaterialEditor(b.dataset.edit));
  document.querySelectorAll("[data-edit-variant]").forEach(b=>b.onclick=()=>{const [materialId,variantId]=b.dataset.editVariant.split("::");openMaterialEditor(materialId,variantId)});
  document.querySelectorAll("[data-favorite-material]").forEach(b=>b.onclick=()=>toggleFavorite(b.dataset.favoriteMaterial));
  document.querySelectorAll("[data-favorite-variant]").forEach(b=>b.onclick=()=>{const [m,v]=b.dataset.favoriteVariant.split("::");toggleFavorite(m,v)});
  document.querySelectorAll("[data-stock-material]").forEach(b=>b.onclick=()=>adjustStock(b.dataset.stockMaterial));
  document.querySelectorAll("[data-stock-variant]").forEach(b=>b.onclick=()=>{const [m,v]=b.dataset.stockVariant.split("::");adjustStock(m,v)});
  renderMaterialProfileSections($("materialList"));
  renderProcessingProfileManager();
  const categoryElements=[...document.querySelectorAll(".material-category")];
  categoryElements.forEach(group=>{
    group.open=allMaterialGroupsOpen;
    group.addEventListener("toggle",()=>{
      if(group.open&&!allMaterialGroupsOpen){
        categoryElements.forEach(other=>{if(other!==group)other.open=false;});
      }
    });
  });
  if($("toggleMaterialGroupsBtn")) $("toggleMaterialGroupsBtn").textContent=allMaterialGroupsOpen?"Alle einklappen":"Alle ausklappen";
}
$("deleteMaterialInEditorBtn").onclick=async()=>{
  const materialId=$("deleteMaterialInEditorBtn").dataset.materialId;
  if(!materialId||!await appConfirm("Material wirklich löschen?","Material löschen","Löschen"))return;
  state.materials=state.materials.filter(material=>material.id!==materialId);
  save();dialog.close();renderMaterials();
};
