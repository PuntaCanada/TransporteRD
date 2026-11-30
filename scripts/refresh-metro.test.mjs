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
