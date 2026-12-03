/* Tests the actual progress loop without a network or production receipts. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.resolve(__dirname,'../assistant.js'),'utf8');
const extract = (start,end)=>src.slice(src.indexOf(start),src.indexOf(end));
const ctx = vm.createContext({document:{querySelectorAll:()=>[]},CSS:{escape:s=>s}});
vm.runInContext(extract('const ricoResearch = ', '/* What the chat history')
  + extract('function ricoResearchNote(', 'const ricoResearchRange')
  + extract('const ricoResearchActive = ', 'const ricoResearchWaiting')
  + extract('function ricoResearchShow(', 'const ricoResearchDay')
  + extract('const ricoResearchRetry = ', 'function ricoResearchAttach(')
  + extract('const RICO_RETRY_ERRORS = ', 'async function ricoAsk('),ctx);
const run = ctx.ricoPollResearch;
const reply = (status, id='one')=>({ok:true,data:{id,status}});
async function verify(){
  let active = true, visible = false, requests = 0;
  const shown = [], pauses = [];
  const responses = [{ok:false,status:0},{ok:false,status:503},reply('running'),reply('done')];
  await run('one',{
    current:()=>active,visible:()=>visible,
    pause:async ms=>{pauses.push(ms);if(!visible){assert.equal(requests,0);visible=true;}},
    load:async()=>{requests++;return responses.shift();},show:v=>shown.push(v.status)
  });
  assert.deepEqual(shown,['running','done'],'recovers from transient failures and stops on completion');
  assert.deepEqual(pauses,[1500,2800,5600,1400],'background pause and bounded backoff');
  await run('one',{current:()=>active,visible:()=>true,pause:async()=>assert.fail('does not retry an unowned/missing job'),
    load:async()=>({ok:false,status:404}),show:()=>assert.fail('no unauthorized report')});
  await run('one',{current:()=>active,visible:()=>true,pause:async()=>assert.fail('session already changed'),
    load:async()=>{active=false;return reply('running');},show:()=>assert.fail('stale replies cannot cross accounts')});
  vm.runInContext(`ricoResearchShow({id:'one',status:'cancelled',finishedAt:'2026-12-03T00:00:00Z'});
    ricoResearchShow({id:'one',status:'running'});`,ctx);
  assert.equal(vm.runInContext("ricoResearch.get('one').status",ctx),'cancelled','out-of-order response cannot restart a cancelled report');
  const note = vm.runInContext(`ricoResearch.set('card',{status:'done',result:{
    totals:{receipts:1,IQD:500},items_asked:['Test apples'],items:[{qty:2,unit:'kg',item:'Test apples'}],
    receipts:[{supplier:'Test Orchard',date:'2026-10-05',lines:[{item:'Test apples',qty:2,unit:'kg'}]}]}});
    ricoResearchNote({id:'card',from:'2026-10-01',to:'2026-10-31',items:['Test apples']});`,ctx);
  assert.match(note,/\["Test Orchard","2026-10-05","Test apples",2,"kg"\]/,'bounded follow-up context ties item quantity to its supplier and recorded day');
  assert.equal(vm.runInContext(`let recovered=ricoRestoredMessages([{role:'user',text:'Test the stock',ts:12345}]);
    !!ricoRetryExchange(recovered,1)`,ctx),true,'an unanswered saved question has recovery after reload');
  assert.equal(vm.runInContext(`ricoRetryExchange([{role:'user'},{role:'assistant',error:'busy',proposals:[{kind:'invoice_research'}]}],1)`,ctx),null,
    'do not duplicate a job that already generated a result card');
  assert.equal(vm.runInContext(`ricoRetryExchange([{role:'user',photo:true},{role:'assistant',error:'offline'}],1)`,ctx),null,
    'a saved photo cannot be retried without its original bytes');
  assert.equal(vm.runInContext(`ricoRetryExchange([{role:'user',text:'Send this order'},{role:'assistant',error:'busy'}],1)`,ctx),null,
    'a possibly sent order is never retried from an ambiguous timeout');
  console.log('Ricotta Assistant research progress PASS: read-only retries, visibility, correct account, stable terminal result');
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
