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
// Space requests so the existing 4 requests/sec GoatCounter API limit is respected.
let requestGate=Promise.resolve(), lastRequest=0;
async function gc(path, params) {
  const turn=requestGate.then(async()=>{const wait=Math.max(0,320-(Date.now()-lastRequest));if(wait)await new Promise(r=>setTimeout(r,wait));lastRequest=Date.now();});
  requestGate=turn.catch(()=>{});await turn;
  const token=Deno.env.get("GOATCOUNTER_API_TOKEN");
  if (!token) throw Error("missing provider token");
  const url = new URL("https://danielslaserart.goatcounter.com/api/v0/"+(path==="paths"?"paths":"stats/"+path));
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
function visits(d){const t=number(d.total), e=number(d.total_events??0);if(e>t)throw Error("events exceed total");return t-e;}
async function summary(day){
  const weekday=(new Date(day+"T12:00:00Z").getUTCDay()+6)%7;
  const starts=[midnight(day),midnight(shift(day,-weekday)),midnight(day.slice(0,8)+"01"),"2020-01-01T00:00:00.000Z"];
  const values=await Promise.all(starts.map(async start=>visits(await gc("total",{start}))));
  return {today:values[0],week:values[1],month:values[2],total:values[3],updatedAt:new Date().toISOString()};
}
function statsList(data, key, kind){
  const rows=data[key]===null?[]:data[key];
  if (!Array.isArray(rows)) throw Error("missing list");
  return rows.filter(x=>kind!=="pages"||!x.event).slice(0,10).map(x=>{
    const raw=kind==="pages"?x.path:x.name;
    return {name:typeof raw==="string"&&raw?raw.slice(0,200):"(keine Angabe)",count:number(x.count)};
  });
}
async function paths(){
  const rows=[];let after=0;
  for(let i=0;i<8;i++){
    const data=await gc("paths",{limit:200,after});
    if(!Array.isArray(data.paths)||!data.paths.length) {
      if(!data.more && !rows.length)return [];
      if(!data.more) return rows;
      throw Error("path list incomplete");
    }
    for(const row of data.paths) {
      if(!Number.isSafeInteger(row.id)||row.id<=0||typeof row.path!=="string")throw Error("invalid path");
      rows.push(row);
    }
    if(!data.more)return rows;
    const next=data.paths[data.paths.length-1].id;
    if(next<=after)throw Error("path cursor");
    after=next;
  }
  throw Error("path list too large");
}
const eventPattern=/^dla-(?:contact-(?:whatsapp|email|instagram|facebook)|project-[a-z0-9]{1,8}-(?:open|zoom))$/;
async function eventRows(ids,start,end){
  if(!ids.length)return [];
  const all=[];let exclude=[];
  for(let i=0;i<8;i++){
    const filters={start,end,limit:100,include_paths:ids.join(",")};
    if(exclude.length)filters.exclude_paths=exclude.join(",");
    const d=await gc("hits",filters);
    if(!Array.isArray(d.hits===null?[]:d.hits))throw Error("event list");
    for(const x of d.hits||[]){
      if(!x.event||!eventPattern.test(x.path)||!Number.isSafeInteger(x.path_id)||exclude.includes(x.path_id))continue;
      all.push(x);exclude.push(x.path_id);
    }
    if(!d.more)return all;
    if(!(d.hits||[]).length||!exclude.length)throw Error("event cursor");
  }
  throw Error("too many event rows");
}
function engagement(rows) {
  const contacts={whatsapp:0,email:0,instagram:0,facebook:0};
  const projects=new Map();
  for(const x of rows) {
    const n=number(x.count);
    let m=x.path.match(/^dla-contact-(whatsapp|email|instagram|facebook)$/);
    if(m){contacts[m[1]]+=n;continue;}
    m=x.path.match(/^dla-project-([a-z0-9]{1,8})-(open|zoom)$/);
    if(!m)continue;
    const v=projects.get(m[1])||{key:m[1],open:0,zoom:0};
    v[m[2]]+=n;
    projects.set(m[1],v);
  }
  return {contacts,projects:[...projects.values()].sort((a,b)=>(b.open+b.zoom)-(a.open+a.zoom)).slice(0,20)};
}
async function details(day, days){
  const start=midnight(shift(day,-days)), end=midnight(day), prior=midnight(shift(day,-2*days));
  const recentDay=shift(day,1-days), recentStart=midnight(recentDay), recentEnd=midnight(shift(day,1));
  const records=await remember("paths",30000,paths);
  const nonEvents=records.filter(x=>!x.event).map(x=>x.id);
  const eventIds=records.filter(x=>x.event&&eventPattern.test(x.path)).map(x=>x.id);
  if(!nonEvents.length)throw Error("no known page paths");
  const include_paths=nonEvents.join(",");
  const result=await Promise.allSettled([
    gc("total",{start:prior,end,include_paths}),
    gc("hits",{start,end,limit:10,include_paths}),
    gc("toprefs",{start,end,limit:10,include_paths}),
    gc("sizes",{start,end,limit:10,include_paths}),
    gc("campaigns",{start:recentStart,end:recentEnd,limit:20,include_paths}),
    eventRows(eventIds,recentStart,recentEnd)
  ]);
  let chart=null, current=null, previous=null;
  try {
    if(result[0].status!=="fulfilled")throw Error("chart");
    const d=result[0].value;
    if(!Array.isArray(d.stats)||number(d.total_events??0)!==0)throw Error("chart");
    const daysMap=new Map(d.stats.map(x=>[String(x.day).slice(0,10),number(x.daily)]));
    chart=Array.from({length:days},(_,i)=>{const date=shift(day,i-days);return {date,count:daysMap.get(date)||0};});
    current=chart.reduce((s,x)=>s+x.count,0);
    previous=Array.from({length:days},(_,i)=>daysMap.get(shift(day,i-2*days))||0).reduce((s,x)=>s+x,0);
    if(current+previous!==visits(d)){chart=null;current=null;previous=null;}
  } catch { chart=null; current=null; previous=null; }
  const get=(i,key,kind)=>{try{return result[i].status==="fulfilled"?statsList(result[i].value,key,kind):null;}catch{return null;}};
  let clicks=null;
  try{if(result[5].status==="fulfilled")clicks=engagement(result[5].value);}catch{}
  return {chart,current,previous,pages:get(1,"hits","pages"),refs:get(2,"stats","refs"),devices:get(3,"stats","devices"),campaigns:get(4,"stats","campaigns"),clicks,recentDay,updatedAt:new Date().toISOString()};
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