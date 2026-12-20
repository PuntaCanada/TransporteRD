import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMetro,mergeMetro} from './refresh-metro.mjs';
test('reject empty and error pages',()=>{assert.throws(()=>parseMetro('<html>503</html>'));assert.throws(()=>parseMetro(''))});
test('retain previous routes on incomplete import',()=>assert.throws(()=>mergeMetro([{from:'A',to:'B',operator:'Metro'}],[],'2026-11-30')));
test('parse fares and both day groups, preserve restricted departures',()=>{
const row=(a,b,c)=>'<tr><td>'+a+'</td><td>'+b+'</td><td>'+c+'</td></tr>';
const pairs=Array.from({length:10},(_,i)=>['City '+i,'Destination '+i]);
const table=day=>'<h3>'+day+'</h3><table>'+pairs.map(([a,b])=>row('07:00 a. m.',a,b)+row('02:00 p. m.',a+' (De lunes a viernes)',b)).join('')+'</table>';
const html=table('Lunes a Sábado')+table('Domingos y días feriados')+'<h3>Precios</h3><table>'+pairs.map(([a,b])=>row(a,b,'RD$475.00')).join('')+'</table>';
const routes=parseMetro(html);assert.equal(routes.length,10);assert.equal(routes[0].fare,475);assert.deepEqual(routes[0].schedule,['07:00','07:00']);assert.equal(routes[0].extra,'14:00 (De lunes a viernes)');
assert.equal(mergeMetro([{from:'X',to:'Y',operator:'Other'}],routes,'2026-11-30').length,11);
});
import {parseSam,mergeSam,parseCaribe,mergeCaribe,watchManualSources,tomorrowDR} from './refresh-extra.mjs';
test('ASOTRAPUSA requires exact ten complete daily routes',()=>{
 const cities=['Santo Domingo','Nagua','Santiago','San Francisco Macori','Puerto Plata'];
 const fixture='<p>Estos horarios son fijos durante todos los días del año.</p>'+cities.flatMap(c=>[[c,'Las Terrenas'],['Las Terrenas',c]]).map(([a,b])=>'<p>'+a+' &#8211; '+b+': (500 RD$)</p><p>Horario de Salida 06.15 am y 012.45 pm</p>').join('');
 const rows=parseSam(fixture);assert.equal(rows.length,10);assert.deepEqual(rows[0].schedule,['06:15 12:45','06:15 12:45']);assert.throws(()=>parseSam(fixture.replace('06.15 am','99.15 am')));assert.throws(()=>parseSam(fixture.replace('horarios son fijos','horarios variables')));
 const old=rows.map(r=>({...r,operator:'ASOTRAPUSA'}));assert.equal(mergeSam([...old,{from:'A',to:'B',operator:'x'}],rows,'2026-12-20').length,11);
 assert.throws(()=>mergeSam(old,rows.slice(1),'2026-12-20'));
});
test('date-specific Caribe departure and range, rejects missing data/currency',()=>{
 const payload={data:[{hora_salida:'06:00:00',precio:450,moneda:'RD$'},{hora_salida:'06:30:00',precio:500,moneda:'RD$'}]};
 assert.deepEqual(parseCaribe(payload,'2026-12-21'),{date:'2026-12-21',times:'06:00 06:30',min:450,max:500,byFare:[{fare:450,times:'06:00'},{fare:500,times:'06:30'}]});
 assert.throws(()=>parseCaribe({data:[]},'2026-12-21'));assert.throws(()=>parseCaribe({data:[{hora_salida:'07:00',precio:20,moneda:'USD'}]},'2026-12-21'));
 const r={from:'A',to:'B',operator:'Caribe Tours',dated:parseCaribe(payload,'2026-12-20')};const next={...r,dated:parseCaribe(payload,'2026-12-21')};assert.deepEqual(mergeCaribe([r],[next])[0].datedPrevious,r.dated);
 assert.equal(tomorrowDR(new Date('2026-12-20T01:00:00Z')),'2026-12-20');
});
test('manual source checks never change verification or prices and flag drift',async()=>{
 const route={from:'A',to:'B',operator:'x',source:'https://example.org/a',fare:300,checked:'2026-11-30'};
 let result=await watchManualSources([route],'2026-12-20',{checker:async()=> 'a'});assert.equal(result.records[0].checked,route.checked);assert.equal(result.records[0].fare,300);
 result=await watchManualSources(result.records,'2026-12-21',{checker:async()=>{throw Error('should not run')}});assert.equal(result.warnings.length,0);
 result=await watchManualSources(result.records,'2026-12-27',{checker:async()=> 'b'});assert.equal(result.records[0].sourceChecks.source.state,'changed');assert.equal(result.warnings.length,1);assert.equal(result.records[0].fare,300);
});
