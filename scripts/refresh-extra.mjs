import {createHash} from 'node:crypto';
export const SAM='https://transporteensamana.com/listado/asotrapusa/';
export const CT='https://caribetours.com.do/reserva-viaje/';
export const API='https://apicaribe.sirux.us/api/public';
export const PAIRS=[[8,9],[8,10],[8,21],[8,44],[8,25],[8,11],[8,15],[8,28],[8,29],[8,17],[8,16],[8,12],[9,8],[10,8],[21,8],[44,8],[25,8],[11,8],[15,8],[28,8]];
const city={8:'Santo Domingo',9:'Santiago',10:'Puerto Plata',21:'Sosúa',44:'Constanza',25:'Samaná',11:'La Vega',15:'Jarabacoa',28:'Barahona',29:'San Juan de la Maguana',17:'Dajabón',16:'Nagua',12:'San Francisco de Macorís'};
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const decode=s=>s.replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n)=>String.fromCodePoint(n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):+n)).replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&ndash;|&mdash;/gi,'–').replace(/&[aeiou]acute;/gi,m=>({a:'á',e:'é',i:'í',o:'ó',u:'ú'}[m[1].toLowerCase()])).replace(/&ntilde;/gi,'ñ');
const clean=s=>decode(s.replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
const key=(a,b)=>norm(a)+'|'+norm(b);
const samCities=['Las Terrenas','Santo Domingo','Nagua','Santiago','San Francisco de Macorís','Puerto Plata'];
const aliases={'las terrenas':'Las Terrenas','santo domingo':'Santo Domingo','nagua':'Nagua','santiago':'Santiago','san francisco macori':'San Francisco de Macorís','san francisco de macoris':'San Francisco de Macorís','puerto plata':'Puerto Plata'};
function canonical(s){return aliases[norm(s.replace(/\s*\([^)]*\)/g,'').replace(/:.*$/,'').trim())]}
export function parseSam(html){
 if(!/horarios son fijos durante todos los d[ií]as del a[nñ]o/i.test(clean(html)))throw Error('Daily timetable condition missing');
 const paragraphs=[...html.matchAll(/<(p|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m=>clean(m[2]));
 const records=[];let current=null;
 function finish(){if(!current)return;if(!current.fare||!current.times.length)throw Error('Incomplete ASOTRAPUSA '+key(current.from,current.to));const times=[...new Set(current.times)].sort().join(' ');if(current.times.length!==new Set(current.times).size)throw Error('Duplicate departure');records.push({from:current.from,to:current.to,fare:current.fare,schedule:[times,times]});current=null;}
 for(const p of paragraphs){
  const m=p.match(/^(.+?)\s*[–—-]\s*(.+?)(?::\s*(?:\(\s*(\d+)\s*RD\$\s*\))?)?$/i);
  if(m){const a=canonical(m[1]),b=canonical(m[2]);if(a&&b&&a!==b&&(a==='Las Terrenas'||b==='Las Terrenas')){finish();current={from:a,to:b,fare:m[3]?+m[3]:null,times:[]};continue}}
  if(!current)continue;
  const price=p.match(/^\(\s*(\d+)\s*RD\$\s*\)$/i);if(price&&!current.fare){current.fare=+price[1];continue}
  if(/^(horario de salida|salida y horario)/i.test(p)){
   for(const t of p.matchAll(/\b(\d{1,3})[.:](\d{2})\s*([ap])\s*\.?\s*m\.?\b/gi)){const h=+t[1],min=+t[2];if(h<1||h>12||min>59)throw Error('Invalid departure');current.times.push(String(h%12+(t[3].toLowerCase()==='p'?12:0)).padStart(2,'0')+':'+t[2])}
  }
  if(/^Santo Domingo\s*[–—-]\s*Pen[ií]nsula/i.test(p)){finish();break}
 }
 finish();const expected=samCities.slice(1).flatMap(c=>[key('Las Terrenas',c),key(c,'Las Terrenas')]);if(records.length!==10||expected.some(k=>!records.some(r=>key(r.from,r.to)===k)))throw Error('Incomplete ASOTRAPUSA route set');
 return records;
}
export function mergeSam(old,fresh,date){
 const updates=new Map(fresh.map(r=>[key(r.from,r.to),r]));
 const oldRelevant=old.filter(r=>r.operator==='ASOTRAPUSA'&&r.schedule);
 if(oldRelevant.length!==10||oldRelevant.some(r=>!updates.has(key(r.from,r.to))))throw Error('ASOTRAPUSA merge would lose routes');
 return old.map(r=>{const f=r.operator==='ASOTRAPUSA'&&updates.get(key(r.from,r.to));if(!f)return r; if(f.fare<r.fare*0.5||f.fare>r.fare*2)throw Error('Fare change needs review');return {...r, fare:f.fare,schedule:f.schedule,checked:date};});
}
export function parseCaribe(payload,date){
 const rows=payload?.data;if(!Array.isArray(rows)||!rows.length||rows.length>100)throw Error('No dated schedules');
 const times=[],prices=[],byFare=new Map();
 for(const r of rows){const t=String(r.hora_salida??'');const p=Number(r.precio);if(!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(t)||r.moneda!=='RD$'||!Number.isFinite(p)||p<=0||p>10000)throw Error('Invalid schedule or non-DOP fare');times.push(t.slice(0,5));prices.push(p);if(!byFare.has(p))byFare.set(p,new Set());byFare.get(p).add(t.slice(0,5))}
 return {date,times:[...new Set(times)].sort().join(' '),min:Math.min(...prices),max:Math.max(...prices),...(byFare.size>1?{byFare:[...byFare].sort((a,b)=>a[0]-b[0]).map(([fare,t])=>({fare,times:[...t].sort().join(' ')}))}:{})};
}
export function caribeRecords(graph, results, date){
 if(!Array.isArray(graph)||graph.length<20)throw Error('Incomplete Caribe graph');
 const out=[];
 for(const [a,b] of PAIRS){const g=graph.find(g=>g.origenId===a),d=g?.destinos?.find(d=>d.ext_id===b);if(!g||!d)continue;const data=results.get(a+'|'+b);if(!data)continue;const dated=parseCaribe(data,date);out.push({from:city[a],to:city[b],operator:'Caribe Tours',source:CT,fare:null,dated,terminalFrom:g.origenNombre,terminalTo:d.nombre,checked:date,caribePair:[a,b]})}
 return out;
}
export function mergeCaribe(old,records){const previous=new Map(old.filter(r=>r.operator==='Caribe Tours').map(r=>[key(r.from,r.to),r]));const map=new Map(records.map(r=>[key(r.from,r.to),r]));const merged=records.map(r=>{const p=previous.get(key(r.from,r.to));const prevDate=new Date(r.dated.date+'T12:00:00Z');prevDate.setUTCDate(prevDate.getUTCDate()-1);const wanted=prevDate.toISOString().slice(0,10);const prior=[p?.dated,p?.datedPrevious].find(x=>x?.date===wanted);return prior?{...r,datedPrevious:prior}:r});return [...old.filter(r=>!(r.operator==='Caribe Tours'&&map.has(key(r.from,r.to)))),...merged]}
export function tomorrowDR(now=new Date()){const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10)}
async function get(url,kind='text'){const r=await fetch(url,{signal:AbortSignal.timeout(18000),headers:{Accept:kind==='json'?'application/json':'text/html,application/pdf;q=0.9,*/*;q=0.5'}});if(!r.ok)throw Error('HTTP '+r.status);return kind==='json'?r.json():r.text()}
export async function refreshExtra(old,date,{fetcher=get,travelDate=tomorrowDR()}={}){
 let next=old;const warnings=[];
 try{next=mergeSam(next,parseSam(await fetcher(SAM)),date).map(r=>{if(r.operator==='ASOTRAPUSA'&&r.schedule){const {refreshState,...rest}=r;return rest}return r})}catch(e){next=next.map(r=>r.operator==='ASOTRAPUSA'&&r.schedule?{...r,refreshState:'failed'}:r);warnings.push('ASOTRAPUSA: '+e.message)}
 try{const graph=await fetcher(API+'/rutas-grafo','json');if(!Array.isArray(graph)||graph.length<20)throw Error('Incomplete graph');const results=new Map();
  for(let i=0;i<PAIRS.length;i+=3){await Promise.all(PAIRS.slice(i,i+3).map(async([a,b])=>{if(!graph.some(g=>g.origenId===a&&g.destinos?.some(d=>d.ext_id===b)))return;try{const p=await fetcher(API+'/horarios?origen='+a+'&destino='+b+'&fecha='+travelDate,'json');parseCaribe(p,travelDate);results.set(a+'|'+b,p)}catch(e){warnings.push('Caribe '+a+'→'+b+': '+e.message)}}))}
  const records=caribeRecords(graph,results,travelDate).map(r=>({...r,checked:date}));next=mergeCaribe(next,records);const refreshed=new Set(records.map(r=>key(r.from,r.to)));next=next.map(r=>r.operator==='Caribe Tours'&&r.caribePair&&!refreshed.has(key(r.from,r.to))?{...r,refreshState:'failed'}:r);
 }catch(e){next=next.map(r=>r.operator==='Caribe Tours'&&r.caribePair?{...r,refreshState:'failed'}:r);warnings.push('Caribe Tours: '+e.message)}
 return {records:next,warnings};
}
const AUTO=new Set([SAM,CT,'https://www.metroserviciosturisticos.com/horarios']);
const fingerprintText=t=>createHash('sha256').update(t).digest('hex');
async function snapshot(url){
 const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw Error('Unexpected URL');
 // Municipal plans are static PDFs; use response validators rather than downloading them repeatedly.
 if(/\.pdf$/i.test(parsed.pathname)){
  const r=await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('HTTP '+r.status);
  const marker=[r.headers.get('etag'),r.headers.get('last-modified'),r.headers.get('content-length')].filter(Boolean).join('|');if(!marker)throw Error('No PDF validator');return fingerprintText(marker);
 }
 const r=await fetch(url,{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('HTTP '+r.status);
 const reader=r.body?.getReader();if(!reader)throw Error('No response body');let n=0;const chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>1500000){await reader.cancel();throw Error('Source too large')}chunks.push(value)}
 const html=Buffer.concat(chunks).toString('utf8');const meaningful=clean(html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,''));
 if(meaningful.length<50||/just a moment|access denied|verify you are human/i.test(meaningful.slice(0,200)))throw Error('No usable public text');return fingerprintText(meaningful);
}
export async function watchManualSources(records,date,{checker=snapshot}={}){
 const byUrl=new Map();for(const r of records)for(const field of ['source','priceSource']){const u=r[field];if(!u||AUTO.has(u))continue;const prev=r.sourceChecks?.[field];if(!byUrl.has(u)||(!byUrl.get(u)&&prev))byUrl.set(u,prev)}
 const due=[...byUrl].filter(([,p])=>!p||Date.parse(date)-Date.parse(p.date)>=7*86400000);
 const updates=new Map(),warnings=[];
 for(const [url,prev] of due.slice(0,8)){try{const hash=await checker(url);const state=prev?.needsReview||prev?.state==='changed'||(prev?.hash&&prev.hash!==hash)?'changed':'reachable';updates.set(url,{date,hash,state,needsReview:state==='changed'});if(state==='changed')warnings.push('Manual source changed; review: '+url)}catch(e){updates.set(url,{date,hash:prev?.hash??null,state:'unavailable',needsReview:Boolean(prev?.needsReview||prev?.state==='changed')});warnings.push('Manual source unavailable: '+url+' ('+e.message+')')}}
 return {records:records.map(r=>{const checks={...r.sourceChecks};let touched=false;for(const field of ['source','priceSource']){const update=updates.get(r[field]);if(update){checks[field]=update;touched=true}}return touched?{...r,sourceChecks:checks}:r}),warnings};
}
