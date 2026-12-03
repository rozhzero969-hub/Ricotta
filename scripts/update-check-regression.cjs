const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../update-check.js'),'utf8');
function fixture(){
  let reloads=0,cartSaves=0,modal=false;
  const context=vm.createContext({APP_VERSION:'old',state:{cart:{},queue:null,pinBuffer:'',pinBusy:false},
    document:{activeElement:null,querySelector:()=>modal?{}:null,addEventListener(){}},
    location:{pathname:'/Ricotta/',reload(){reloads++}},persistCartDraft(){cartSaves++},
    t:key=>key,showConfirm:async()=>false,console,setInterval(){},setTimeout(){},
    fetch:async()=>({ok:true,text:async()=>"const APP_VERSION = 'new'"})});
  vm.runInContext(source,context);
  return {context,get reloads(){return reloads},get cartSaves(){return cartSaves},setModal:()=>{modal=true}};
}
for(const newWork of ['cart','modal']){
  test(`automatic reload cancels when ${newWork} starts during asset refresh`,async()=>{
    const f=fixture(); let complete;
    const gate=new Promise(resolve=>{complete=()=>resolve({ok:true})});
    f.context.fetch=()=>gate;
    const pending=f.context.hardReload({onlyIfIdle:true});
    if(newWork==='cart')f.context.state.cart.item=2;
    else f.setModal();
    // Resolve every fetch with a shared gate so no request remains pending.
    complete();
    assert.equal(await pending,false); assert.equal(f.reloads,0);
  });
}
test('idle automatic and explicitly requested reloads still work',async()=>{
  const f=fixture(); assert.equal(await f.context.hardReload({onlyIfIdle:true}),true);
  f.context.state.cart.item=2; assert.equal(await f.context.hardReload(),true);
  assert.equal(f.reloads,2); assert.equal(f.cartSaves,2);
});

test('a stalled config response body times out and a later check still offers the update',async()=>{
  const f=fixture(), timers=new Map();
  let next=0, enteredBody=false, prompts=0;
  Object.assign(f.context,{
    AbortController,
    setTimeout(run,ms){assert.equal(ms,5000); const id=++next; timers.set(id,run); return id;},
    clearTimeout:id=>timers.delete(id),
    GLYPH_UPDATE:'update',
    showConfirm:async()=>{prompts++; return false;},
    fetch:async(_url,{signal})=>({
      ok:true,
      text:()=>new Promise((_,reject)=>{
        enteredBody=true;
        signal?.addEventListener('abort',()=>reject(signal.reason),{once:true});
      }),
    }),
  });
  f.context.state.cart.item=2;
  const stalled=f.context.checkForUpdate();
  await new Promise(setImmediate); // Fetch headers arrived, but the body is stalled.
  assert.equal(enteredBody,true);
  assert.equal(timers.size,1);
  timers.values().next().value();
  await stalled;
  assert.equal(timers.size,0);
  assert.equal(prompts,0);

  f.context.fetch=async()=>({ok:true,text:async()=>"const APP_VERSION = 'new'"});
  await f.context.checkForUpdate();
  assert.equal(prompts,1);
  assert.equal(timers.size,0);
  assert.equal(f.reloads,0);
});
