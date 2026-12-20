import {refreshExtra,watchManualSources} from './refresh-extra.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
export const source='https://www.metroserviciosturisticos.com/horarios';
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const clean=s=>s.replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&uacute;/gi,'ú').replace(/&oacute;/gi,'ó').replace(/&aacute;/gi,'á').replace(/&iacute;/gi,'í').replace(/&eacute;/gi,'é').replace(/\s+/g,' ').trim();
export function parseMetro(html){
const fares=new Map(), schedules=new Map();let day=null;
for(const m of html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>|<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
if(m[1]){const h=norm(clean(m[1]));day=h.includes('lunes a sabado')?0:h.includes('domingos y dias feriados')?1:null;continue}
const cells=[...m[2].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(x=>clean(x[1]));if(cells.length!==3)continue;
const [a,b,c]=cells;const price=c.match(/^RD\$\s*(\d+(?:\.\d{2})?)$/i);
if(price){const key=norm(a)+'|'+norm(b);if(fares.has(key)||Number(price[1])<=0)throw Error('Invalid fare row');fares.set(key,{from:a,to:b,fare:Number(price[1])});continue}
const t=a.match(/^(\d{1,2}):(\d{2})\s*([ap])\s*\.?\s*m\.?$/i);if(!t||day===null)continue;
if(+t[1]<1||+t[1]>12||+t[2]>59)throw Error('Invalid time');
const time=String(+t[1]%12+(t[3].toLowerCase()==='p'?12:0)).padStart(2,'0')+':'+t[2];
const origin=b.replace(/\s*\([^)]*\)\s*$/,'');const restriction=b.match(/\(([^)]*)\)/)?.[1];
for(const dest of c.split('/').map(x=>x.trim()).filter(Boolean)){const key=norm(origin)+'|'+norm(dest);if(!schedules.has(key))schedules.set(key,{days:[[],[]],restricted:[]});const s=schedules.get(key);if(restriction)s.restricted.push(time+' ('+restriction+')');else s.days[day].push(time)}
}
if(fares.size<10||schedules.size<10)throw Error('Incomplete Metro source');
return [...fares].map(([key,r])=>{const s=schedules.get(key);if(!s||s.days.some(x=>!x.length))throw Error('Missing timetable: '+key);return {...r,operator:'Metro',source,schedule:s.days.map(x=>[...new Set(x)].sort().join(' ')),extra:[...new Set(s.restricted)].join('; ')||null}});
}
export function mergeMetro(old,fresh,date){const key=r=>norm(r.from)+'|'+norm(r.to);const next=new Map(fresh.map(r=>[key(r),r]));for(const r of old.filter(r=>r.operator==='Metro'))if(!next.has(key(r)))throw Error('Previously known route missing; review required: '+key(r));const previous=new Map(old.filter(r=>r.operator==='Metro').map(r=>[key(r),r]));return [...fresh.map(r=>({...r,...(previous.get(key(r))?.note?{note:previous.get(key(r)).note}:{}),checked:date})),...old.filter(r=>r.operator!=='Metro')]}
if(process.argv[1]?.endsWith('/refresh-metro.mjs')){
 const file='public/routes-data.js',date=new Date().toISOString().slice(0,10);
 let records=JSON.parse(readFileSync(file,'utf8').replace(/^window.routeData = /,'').replace(/;\s*$/,''));
 const warnings=[];
 try{const response=await fetch(source,{signal:AbortSignal.timeout(25000)});if(!response.ok)throw Error('HTTP '+response.status);records=mergeMetro(records,parseMetro(await response.text()),date)}catch(e){records=records.map(r=>r.operator==='Metro'?{...r,refreshState:'failed'}:r);warnings.push('Metro: '+e.message)}
 const extra=await refreshExtra(records,date);records=extra.records;warnings.push(...extra.warnings);
 if(process.env.GITHUB_EVENT_NAME!=='pull_request'){
 const manual=await watchManualSources(records,date);records=manual.records;warnings.push(...manual.warnings);
 }
 for(const warning of warnings)console.warn('::warning::'+warning.replace(/[\r\n]/g,' '));
 writeFileSync(file,'window.routeData = '+JSON.stringify(records,null,2)+';\n');
 console.log('Transport sources checked; '+records.length+' routes, '+warnings.length+' warnings.');
}
