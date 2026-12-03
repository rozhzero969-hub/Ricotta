const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'../transfers.js'),'utf8');
function between(a,b){
  const start=source.indexOf(a), end=source.indexOf(b,start+a.length);
  assert.ok(start>=0 && end>start,a);
  return source.slice(start,end);
}
const code=[
  between('const tf =','const tfItem'),
  between('const tfDayLabel','async function tfLoad'),
  between('function tfDropBlankForm','/* ---------- Writing a transfer'),
  between('const TF_COMMANDS','function tfSmartSplitZones'),
  between('const tfIsEmpty','function tfSaveSoon'),
  between('async function tfSend(r,','/* A transfer at a glance'),
].join('\n');
function fixture(storage=new Map(), account='rozha'){
  const attempted=[], notifications=[], confirmations=[];
  const state={account,view:'transfers'};
  const zones=['Main Storage','Kitchen','Minibar','Bakery'];
  let time=Date.parse('2026-12-04T20:59:00Z'), count=0;
  class Clock extends Date {
    constructor(...args){ super(...(args.length ? args : [time])); }
    static now(){ return time; }
  }
  const erbilDate=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baghdad',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
  const cx=vm.createContext({Date:Clock,state,erbilDate,
    crypto:{randomUUID:()=>String(++count)}, clearTimeout(){},
    RicottaTransfers:{zonesOf:()=>zones,check:()=>({errors:[],warnings:[]})},
    lget:key=>storage.get(key), lset:(key,value)=>{storage.set(key,value);return true;},
    document:{getElementById:()=>null},
    render(){},scrollBox:()=>({scrollTo(){}}),
    toast:(...args)=>notifications.push(args), esc:x=>x, t:key=>key==='tfTooOld'?day=>'too old: '+day:key,
    formatIraqDateTime:d=>erbilDate(d), tfKeep(){},tfCatalogLeft(){}, tfSaveSoon(){},
    showConfirm:async (...args)=>{confirmations.push(args);return false;},
    tfUnfinishedSmart:r=>!!r.smartText?.trim(), featureOn:()=>false, rrOffline:()=>false,
    tfSaveDraft:async()=>true,
    tfPost:async r=>{attempted.push({id:r.id,yesterday:r.yesterday,date:r.dayPickedOn}); return {ok:true,data:{status:'queued'}};},
  });
  vm.runInContext(code,cx);
  const evaluate=code=>vm.runInContext(code,cx);
  const setup=()=>evaluate('tf.data={catalog:{titems:[{name:"Apple"}]}, transfers:[]};tfNewDraft(null,false)');
  setup();
  const draft=()=>evaluate('tfFind(tf.formId)');
  const mode=smart=>cx.tfUseMode(draft(),smart);
  const choose=on=>cx.tfSetYesterday(draft(),on);
  const withLine=(to='Kitchen')=>Object.assign(draft(),{to,lines:[{item:'Apple',qty:1,unit:'kg'}]});
  return {cx,evaluate,state,storage,draft,mode,choose,withLine,attempted,confirmations,notifications,
    clock:value=>{time=Date.parse(value);}};
}

test('Smart yesterday stays on after successive sends; switching or sending in Manual does not change it',async()=>{
  const f=fixture();
  f.mode(true); f.choose(true);
  for(const zone of ['Kitchen','Minibar']){
    assert.equal(f.draft().yesterday,true);
    assert.equal(await f.cx.tfSend(f.withLine(zone)),true);
  }
  assert.deepEqual(f.attempted.map(x=>x.yesterday),[true,true]);
  f.mode(false);
  assert.equal(f.draft().yesterday,false,'Smart default does not leak into Manual');
  f.choose(true);
  assert.equal(await f.cx.tfSend(f.withLine()),true);
  assert.equal(f.draft().yesterday,false,'Manual resets after successful Send');
  assert.equal(f.storage.get('tfSmartYesterday:rozha'),true,'Manual does not change the Smart preference');
  f.mode(true);
  assert.equal(f.draft().yesterday,true);
  f.choose(false);
  assert.equal(await f.cx.tfSend(f.withLine()),true);
  assert.equal(f.draft().yesterday,false,'explicit off persists across future Smart transfers');
});

test('the Smart preference survives reload only for that browser account',()=>{
  const first=fixture();
  first.mode(true); first.choose(true);
  const same=fixture(first.storage);
  assert.equal(same.draft().yesterday,false,'the default editor is Manual after reload');
  same.mode(true);
  assert.equal(same.draft().yesterday,true);
  const other=fixture(first.storage,'yunis');
  other.mode(true);
  assert.equal(other.draft().yesterday,false);
});

test('failed sends and overnight waiting drafts retain their original day for review',async()=>{
  const f=fixture();
  f.mode(true); f.choose(true);
  const pending=f.withLine();
  f.cx.tfPost=async()=>({ok:false});
  assert.equal(await f.cx.tfSend(pending),false);
  assert.equal(f.draft(),pending);
  assert.equal(pending.yesterday,true);
  assert.equal(pending.dayPickedOn,'2026-12-04');
  f.cx.rrOffline=()=>true;
  await f.cx.tfSend(pending);
  assert.equal(pending.pendingSend,true);
  f.clock('2026-12-04T21:00:01Z');
  assert.equal(f.cx.tfRefreshBlankYesterday(pending),false);
  assert.equal(f.draft().yesterday,true);
  assert.equal(f.cx.tfRefreshBlankYesterday(f.draft()),true);
  assert.equal(f.draft().dayPickedOn,'2026-12-05');
  f.mode(false);
  f.cx.rrOffline=()=>false;
  assert.equal(await f.cx.tfSend(pending),false,'refuses rebasing an old queued date without review');
  assert.equal(pending.dayPickedOn,'2026-12-04');
  assert.equal(f.confirmations[0][0],'too old: 2026-12-03');
  assert.equal(f.attempted.length,0);
});

test('Smart yesterday command is offered verbatim without stealing a plain text item search',()=>{
  const f=fixture();
  assert.equal(f.evaluate("TF_COMMANDS.includes('yesterday')"),true);
  assert.equal(f.cx.tfSmartCommandInput('/YeSterDaY').name,'yesterday');
  assert.equal(f.cx.tfSmartCommandInput('yesterday'),null);
});
