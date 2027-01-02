// Only the confirmed business-account owner can retrieve the private statistics.
const allowedOrigins = ["https://danielslaserart.de", "https://www.danielslaserart.de"];
const owner = "daniels.laser.art@gmail.com";
const MAX_AGE = 60_000;
const cache = new Map();
const inFlight = new Map();
const ymd = (date) => new Intl.DateTimeFormat("en-CA", {timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
const shift = (day, offset) => {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0,10);
};
const midnight = (day) => {
  const t = Date.parse(day + "T00:00:00Z");
  const parts = new Intl.DateTimeFormat("en-US",{timeZone:"Europe/Berlin",timeZoneName:"longOffset"}).formatToParts(new Date(t));
  const m = parts.find(p=>p.type==="timeZoneName").value.match(/GMT([+-])(\d\d):(\d\d)/);
  if (!m) throw Error("timezone");
  return new Date(t - (m[1]==="+"?1:-1) * (Number(m[2])*60+Number(m[3]))*60000).toISOString();
};
const number = (n) => {if (typeof n!=="number" || !Number.isSafeInteger(n) || n<0) throw Error("invalid count"); return n;};
async function gc(path, params) {
  const token=Deno.env.get("GOATCOUNTER_API_TOKEN");
  if (!token) throw Error("missing provider token");
  const url = new URL("https://danielslaserart.goatcounter.com/api/v0/stats/"+path);
  for (const [k,v] of Object.entries(params)) url.searchParams.set(k,String(v));
  const r=await fetch(url, {headers:{authorization:"Bearer "+token,accept:"application/json","content-type":"application/json"},signal:AbortSignal.timeout(12000)});
  if (!r.ok) throw Error("provider "+r.status);
  return await r.json();
}
async function remember(key, age, fn) {
  const hit=cache.get(key);
  if (hit && Date.now()-hit.time<age) return hit.value;
  if(inFlight.has(key)) return await inFlight.get(key);
  const p=fn().then(value=>{if(cache.size>=24)cache.clear();cache.set(key,{time:Date.now(),value});return value;}).finally(()=>inFlight.delete(key));
  inFlight.set(key,p);
  return await p;
}
async function summary(day){
  const weekday=(new Date(day+"T12:00:00Z").getUTCDay()+6)%7;
  const starts=[midnight(day),midnight(shift(day,-weekday)),midnight(day.slice(0,8)+"01"),"2020-01-01T00:00:00.000Z"];
  const values=await Promise.all(starts.map(async start=>number((await gc("total",{start})).total)));
  return {today:values[0],week:values[1],month:values[2],total:values[3],updatedAt:new Date().toISOString()};
}
function statsList(data, key, kind){
  if (!Array.isArray(data[key])) throw Error("missing list");
  return data[key].filter(x=>kind!=="pages"||!x.event).slice(0,10).map(x=>{
    const raw=kind==="pages"?x.path:x.name;
    return {name:typeof raw==="string"&&raw?raw.slice(0,200):"(keine Angabe)",count:number(x.count)};
  });
}
async function details(day, days){
  const start=midnight(shift(day,-days)), end=midnight(day), prior=midnight(shift(day,-2*days));
  const result=await Promise.allSettled([
    gc("total",{start:prior,end}),
    gc("hits",{start,end,limit:10}),
    gc("toprefs",{start,end,limit:10}),
    gc("sizes",{start,end,limit:10})
  ]);
  let chart=null, current=null, previous=null;
  try {
    if(result[0].status!=="fulfilled")throw Error("chart");
    const d=result[0].value;
    if(!Array.isArray(d.stats))throw Error("chart");
    const daysMap=new Map(d.stats.map(x=>[String(x.day).slice(0,10),number(x.daily)]));
    chart=Array.from({length:days},(_,i)=>{const date=shift(day,i-days);return {date,count:daysMap.get(date)||0};});
    current=chart.reduce((s,x)=>s+x.count,0);
    previous=Array.from({length:days},(_,i)=>daysMap.get(shift(day,i-2*days))||0).reduce((s,x)=>s+x,0);
    if(current+previous!==number(d.total)){chart=null;current=null;previous=null;}
  } catch { chart=null; current=null; previous=null; }
  const get=(i,key,kind)=>{try{return result[i].status==="fulfilled"?statsList(result[i].value,key,kind):null;}catch{return null;}};
  return {chart,current,previous,pages:get(1,"hits","pages"),refs:get(2,"stats","refs"),devices:get(3,"stats","devices"),updatedAt:new Date().toISOString()};
}
Deno.serve(async (request)=>{
  const origin=request.headers.get("origin")||"";
  const headers={"content-type":"application/json; charset=utf-8","cache-control":"private, no-store","vary":"Origin","access-control-allow-origin":allowedOrigins.includes(origin)?origin:"","access-control-allow-methods":"GET, OPTIONS","access-control-allow-headers":"authorization, apikey, content-type"};
  const respond=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
  if(!allowedOrigins.includes(origin)) return respond({error:"not_allowed"},403);
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(request.method!=="GET")return respond({error:"not_allowed"},405);
  const authorization=request.headers.get("authorization")||"";
  if(!/^Bearer [A-Za-z0-9._-]+$/.test(authorization))return respond({error:"login_required"},401);
  try{
    const auth=await fetch(Deno.env.get("SUPABASE_URL")+"/auth/v1/user",{headers:{apikey:Deno.env.get("SUPABASE_ANON_KEY"),authorization},signal:AbortSignal.timeout(8000)});
    if(!auth.ok)return respond({error:"login_required"},401);
    const user=await auth.json();
    if(!user.id||user.email?.toLowerCase()!==owner||!user.email_confirmed_at)return respond({error:"not_allowed"},403);
    const url=new URL(request.url), mode=url.searchParams.get("mode")||"summary";
    const day=ymd(new Date());
    if(mode==="summary")return respond(await remember("summary:"+day,MAX_AGE,()=>summary(day)));
    if(mode!=="details")return respond({error:"invalid_mode"},400);
    const days=Number(url.searchParams.get("days")||30);
    if(![7,30,90].includes(days))return respond({error:"invalid_days"},400);
    return respond(await remember("details:"+day+":"+days,60000,()=>details(day,days)));
  }catch{return respond({error:"statistics_unavailable"},503);}
});