const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../assistant.js'),'utf8');
function between(from,to){
  const start=source.indexOf(from), end=source.indexOf(to,start+from.length);
  assert.ok(start>=0 && end>start,'can find real browser code: '+from);
  return source.slice(start,end);
}
const code=between('let ricoReviewSendBusy =','/* ---------- Events ---------- */')
  + between('  if(form) form.onsubmit = async e=>{','\n  document.getElementById(\'ricoNewBtn\')');

function fixture(){
  const requests=[], notices=[], chats=[];
  const input={value:'send this order',style:{}}, form={classList:{remove(){}}};
  const state={account:'rozha',cart:{tomato:1.25,onion:2},lang:'ku'};
  const sharedDraft={account:'rozha',enabled:true,busy:false,pending:false,base:{...state.cart},conflicts:[],revision:17};
  const rico={epoch:3,viewing:null,photo:null}, ctx=vm.createContext({
    state,sharedDraft,rico,input,form,t:x=>x,esc:x=>String(x).replaceAll('<','&lt;'),
    api:async(path,options)=>{
      requests.push([path,JSON.parse(JSON.stringify(options))]);
      return {ok:true,status:200,data:{results:[
        {supplier:'<bakery>',status:'sent'},{supplier:'B',status:'duplicate'},{supplier:'C',status:'uncertain'},{supplier:'D',status:'failed'},
      ]}};
    },
    document:{getElementById:()=>({})},
    showAlert:message=>notices.push(message), withBusy:(_button,run)=>run(),
    offlineBlocked:()=>false,isRozha:()=>state.account==='rozha',canDo:()=>true,
    validOrderQuantity:q=>Number.isFinite(q)&&q>=0&&q<=99999,
    draftChanges:(a,b)=>[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>(a[k]||0)!==(b[k]||0)),
    ricoContext:()=>({account:state.account,epoch:rico.epoch}),
    ricoContextCurrent:c=>c.account===state.account&&c.epoch===rico.epoch,
    ricoRepaintPhoto(){},ricoDraftKey(){return 'ricoDraft';},lset(){},
    aiConsent:async()=>true,ricoAsk:text=>chats.push(text),
  });
  vm.runInContext(code,ctx);
  return {requests,notices,chats,input,state,sharedDraft,rico,ctx,submit:()=>form.onsubmit({preventDefault(){}})};
}

test('only a direct exact composer command posts the displayed synchronized draft',async()=>{
  const f=fixture();
  f.input.value='Ricotta Assistant, send this order!';
  await f.submit();
  assert.deepEqual(f.requests,[['rico/orders/review-send',{method:'POST',body:{cart:{tomato:1.25,onion:2},revision:17,language:'ku'},timeout:65000}]]);
  assert.equal(f.chats.length,0);
  assert.equal(f.input.value,'');
  assert.deepEqual(f.state.cart,{tomato:1.25,onion:2});
  for(const key of ['ricoReviewSendOwnerOnly','ricoReviewSendAccepted','ricoReviewSendDuplicate','ricoReviewSendUncertain','ricoReviewSendFailed','&lt;bakery>'])
    assert.ok(f.notices[0].includes(key),key);
});

test('Sorani and Arabic exact equivalents are recognized; schedule, negation, quoted, and extended text are not',async()=>{
  const f=fixture();
  for(const cmd of ['یاریدەدەری ریکۆتا، ئەم داواکارییە بنێرە','مساعد ريكوتا، أرسل هذا الطلب','ارسل هذا الطلب']) assert.equal(f.ctx.ricoReviewSendIntent(cmd),true,cmd);
  for(const cmd of ["don't send this order",'send this order tomorrow','"send this order"','send this order to the suppliers','send this order\nand cancel it'])
    assert.equal(f.ctx.ricoReviewSendIntent(cmd),false,cmd);
  f.input.value='send this order tomorrow';
  await f.submit();
  assert.equal(f.requests.length,0);
  assert.deepEqual(f.chats,[f.input.value || 'send this order tomorrow']);
});

for(const [title,mutate,key] of [
  ['non-owner',f=>{f.state.account='yunis';},'ricoReviewSendDenied'],
  ['other chat',f=>{f.rico.viewing='yunis';},'ricoReviewSendDenied'],
  ['attached photo',f=>{f.rico.photo={data:'fake'};},'ricoReviewSendPhoto'],
  ['empty draft',f=>{f.state.cart={};},'ricoReviewSendEmpty'],
  ['dirty draft',f=>{f.state.cart.tomato=3;},'ricoReviewSendSync'],
  ['conflicted draft',f=>{f.sharedDraft.conflicts.push('tomato');},'ricoReviewSendSync'],
  ['in-flight sync',f=>{f.sharedDraft.busy=true;},'ricoReviewSendSync'],
]){
  test(title+' fails closed without contacting chat or WhatsApp',async()=>{
    const f=fixture();mutate(f);
    await f.submit();
    assert.deepEqual(f.notices,[key]);
    assert.equal(f.requests.length,0);assert.equal(f.chats.length,0);
    assert.equal(f.input.value,'send this order');
  });
}

test('server-side stale draft stays in composer; timeout warns without retry',async()=>{
  const f=fixture();
  f.ctx.api=async()=>({ok:false,status:409});
  await f.submit();
  assert.deepEqual(f.notices,['ricoReviewSendSync']);
  assert.equal(f.input.value,'send this order');
  let attempts=0;
  f.ctx.api=async()=>{attempts++;return {ok:false,status:0};};
  await f.submit();
  assert.equal(attempts,1);
  assert.equal(f.notices.at(-1),'ricoReviewSendUnknown');
  assert.equal(f.input.value,'');
});

test('double submission stays one request and a switched chat sees no stale result',async()=>{
  const f=fixture();let done,attempts=0;
  f.ctx.api=()=>new Promise(resolve=>{attempts++;done=resolve;});
  const first=f.submit();
  await f.submit();
  assert.equal(attempts,1);
  f.rico.epoch++;
  done({ok:true,status:200,data:{results:[{supplier:'A',status:'sent'}]}});
  await first;
  assert.equal(f.notices.length,0);
  assert.equal(f.input.value,'send this order');
});
