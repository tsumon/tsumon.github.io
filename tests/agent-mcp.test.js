'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),mcp=require('../agent-mcp.js');
function run(scenario,choice='docs',approve='yes'){
 let s=mcp.create(scenario);
 for(let i=0;i<20&&s.phase!=='done';i++){
   if(s.phase==='choose'&&!s.server)s=mcp.transition(s,'server',choice);
   else if(s.phase==='approval')s=mcp.transition(s,'approve',approve);
   else s=mcp.transition(s);
 }
 assert.equal(s.phase,'done');return s;
}
test('initialize, notification without id, list then call pairs',()=>{
 const s=run('read'), t=s.events.map(e=>e.thing);
 assert.deepEqual(t.map(x=>x.method||'result'),['initialize','result','notifications/initialized','tools/list','result','tools/call','result']);
 assert.equal(t[2].id,undefined);assert.equal(t[5].id,t[6].id);assert.equal(s.attempts,1);assert.equal(s.writes,0);assert.match(s.output,/文档/);
});
test('invalid schema sends no call',()=>{const s=run('invalid');assert.equal(s.attempts,0);assert.ok(!s.events.some(e=>e.thing.method==='tools/call'));assert.match(s.output,/字符串/);});
test('timeout has call but no invented response',()=>{const s=run('timeout');assert.equal(s.attempts,1);assert.equal(s.events.at(-1).thing.method,'tools/call');assert.match(s.output,/超时/);});
test('tool errors are explicit result errors',()=>{const s=run('failure');assert.equal(s.events.at(-1).thing.result.isError,true);assert.equal(s.writes,0);});
test('approval must precede side effect; deny means zero calls',()=>{const denied=run('write','docs','no');assert.equal(denied.attempts,0);assert.equal(denied.writes,0);const approved=run('write');assert.equal(approved.writes,1);assert.equal(approved.attempts,1);});
test('same-name tools route to selected independent server',()=>{const s=run('collision','repo');assert.equal(s.catalog.filter(t=>t.name==='search').length,2);assert.match(s.output,/仓库/);assert.equal(s.events.find(e=>e.thing.method==='tools/call').server,'repo');});
test('no implicit server choice, invalid actions do nothing, reset clears session',()=>{let s=mcp.create('collision');while(s.phase!=='choose')s=mcp.transition(s);const hold=mcp.transition(s);assert.equal(hold.phase,'choose');assert.equal(hold.attempts,0);assert.equal(mcp.transition(s,'server','evil'),s);const reset=mcp.transition(run('write'),'reset');assert.equal(reset.phase,'start');assert.equal(reset.writes,0);});
