const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const start = source.indexOf('let sharedDraft =');
const end = source.indexOf('// Live changes bring the other phone', start);
assert.ok(start >= 0 && end > start, 'locate the browser draft sync implementation');

function fixture(){
  const requests = [], timers = new Map();
  const state = {account:'one', cart:{item:1}, view:'order', items:[{id:'item', unit:'kg', formats:['kg','set']}], units:[{id:'kg'},{id:'set'}]};
  let id = 0;
  const cx = vm.createContext({
    state,
    validOrderQuantity: Number.isFinite,
    lget: ()=>null, lset: ()=>{},
    document: {getElementById:()=>null},
    refreshOrderView: ()=>{},
    setTimeout: (run, delay)=>{assert.equal(delay, 650); timers.set(++id, run); return id;},
    clearTimeout: handle=>timers.delete(handle),
    api: (route, opts)=>new Promise(resolve=>{
      assert.equal(route, 'draft');
      requests.push({opts:JSON.parse(JSON.stringify(opts)), resolve});
    }),
  });
  vm.runInContext(source.slice(start, end) + source.match(/^const saveDraftUnits = .*$/m)[0], cx);
  cx.startSharedDraft({cart:{}, revision:0});
  function advance(){
    assert.equal(timers.size, 1);
    const [[id, run]] = timers;
    timers.delete(id);
    return run();
  }
  return {cx, state, requests, timers, advance};
}

test('edits made during a slow draft save get one trailing sync with the latest quantity', async ()=>{
  const {cx, state, requests, timers, advance} = fixture();
  const first = advance();
  assert.deepEqual(requests[0].opts.body.changes, [{itemId:'item', before:0, after:1}]);

  state.cart.item = 2;
  cx.scheduleDraftSync();
  await advance(); // Debounce expires before the earlier save replies.
  state.cart.item = 3;
  cx.scheduleDraftSync();
  await advance();
  assert.equal(requests.length, 1);

  requests[0].resolve({ok:true, data:{cart:{item:1}, revision:1}});
  await first;
  assert.equal(state.cart.item, 3);

  const second = advance();
  assert.deepEqual(requests[1].opts.body.changes, [{itemId:'item', before:1, after:3}]);
  requests[1].resolve({ok:true, data:{cart:{item:3}, revision:2}});
  await second;
  assert.equal(timers.size, 0, 'no polling loop after the trailing save');
});

test('a live draft signal received while a pull is busy triggers a trailing pull', async ()=>{
  const {cx, state, requests, timers, advance} = fixture();
  state.cart = {};
  const first = advance();
  assert.deepEqual(requests[0].opts, {});
  await cx.syncSharedDraft(); // Same path taken by the live signal.
  requests[0].resolve({ok:true, data:{cart:{}, revision:0}});
  await first;

  const second = advance();
  assert.deepEqual(requests[1].opts, {});
  requests[1].resolve({ok:true, data:{cart:{item:5}, revision:1}});
  await second;
  assert.equal(state.cart.item, 5);
  assert.equal(timers.size, 0);
});

test('an old account request cannot schedule follow-up work after a reset', async ()=>{
  const {cx, state, requests, timers, advance} = fixture();
  const first = advance();
  await cx.syncSharedDraft();
  cx.resetSharedDraft();
  state.account = 'two';
  requests[0].resolve({ok:true, data:{cart:{item:1}, revision:1}});
  await first;
  assert.equal(timers.size, 0);
});
