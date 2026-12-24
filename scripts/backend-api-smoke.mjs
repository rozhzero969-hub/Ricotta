import { sendOrderReview, whatsAppReviewReady } from "../supabase/functions/_shared/whatsapp-review.ts";
import { issueWatchTicket, verifyWatchTicket } from '../supabase/functions/_shared/rico-watch.js';
import { helperRoute, receiptsRoute } from '../supabase/functions/api/receipts.ts';
import { stockView, transfersRoute } from '../supabase/functions/api/transfers.ts';
import { costWords, recipesRoute, ricoRecipes } from '../supabase/functions/api/recipes.ts';
import { runRecipeCategoryTool } from '../supabase/functions/api/recipe-categories.ts';
import {turnstileConfig,verifyTurnstile} from '../supabase/functions/_shared/turnstile.ts';
// Node 24+: execute the API handler with an in-memory database and no network.
import assert from 'node:assert/strict';
import {monthKey,monthStart} from '../supabase/functions/_shared/month.ts';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { BodyTooLarge, InvalidBody, isPushEndpoint, readJsonBody, securityHeaders, acceptsJson } from '../supabase/functions/_shared/security.ts';
import { mediaOf } from '../supabase/functions/api/messages.ts';
import { cleanTimeZone, clientIp, placeOf } from '../supabase/functions/api/geo.ts';
import { sameWords, saveMemory, saveRoutine, toRoutine } from '../supabase/functions/api/rico-memory.ts';
import { cleanRoutine } from '../supabase/functions/_shared/routines.ts';
import { checkLowStock, relinkedLowStock } from '../supabase/functions/api/low-stock.ts';
import { telegramWebhook, telegramWebhookAllowed } from '../supabase/functions/api/telegram.ts';
import '../supabase/functions/_shared/search.js';
import '../supabase/functions/_shared/transfers.js';
import '../supabase/functions/_shared/stock-link.js';

const digest = async value => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))).toString('hex');
const token = 'test-session-token', tokenHash = await digest(token);
let tables, errors, calls, reservation, match, saved, pinResult, ownPinResult;
function reset() {
  tables = {
    app_sessions: [{ id: 'session', token_hash: tokenHash, account: 'rozha', device_id: 'device-1', expires_at: new Date(Date.now() + 60000).toISOString(), last_seen_at: new Date().toISOString(), revoked_at: null }],
    app_accounts: [{ id: 'rozha', name: 'Rozh' }],
    app_items: [{ id: 'tomato', name: 'Tomatoes' }], app_suppliers: [{ id: 'supplier', name: 'Supplier' }],
    app_push_subscriptions: [], app_login_attempts: [], app_devices: [{id:"device-1",account:"rozha"}], app_rico_inbox: [], app_audit_events: [],
  };
  errors = new Map(); calls = []; reservation = [1, 2]; match = 'rozha'; saved = true; pinResult = 'ok'; ownPinResult = 'ok';
}
let requestAllowed=true,newResult={ok:true};
const db = {
  async rpc(name, args) {
    calls.push({ name, args });
    if (errors.has(name)) return { data: null, error: { message: 'offline' } };
    if (name === 'app_internal_catalog_change' && args.p_id === 'deleted-elsewhere') return { data: null, error: { message: 'catalog_gone' } };
    if (name === 'app_internal_reserve_requests') return {data: requestAllowed, error: errors.has(name)?{message:'offline'}:null};
    if (name === 'app_internal_reserve_login') {
      if (reservation) tables.app_login_attempts.push(...reservation.map(id => ({ id, succeeded: false })));
      return { data: reservation, error: null };
    }
    if (name === 'app_internal_start_session') {
      if (errors.has('app_sessions:insert')) return {data:null,error:{message:'offline'}};
      if (!['rozha','yunis'].includes(match)) return {data:{error:'invalid_credentials'},error:null};
      for(const row of tables.app_login_attempts) if(args.p_attempt_ids.includes(row.id)) row.succeeded=true;
      if(args.p_device && tables.app_sessions.some(row=>row.device_id===args.p_device && row.account!==match && row.revoked_at===null && row.expires_at>new Date().toISOString())) return {data:{error:'device_in_use'},error:null};
      return {data:{account:match,name:'Test account',expiresAt:new Date(Date.now()+60000).toISOString()},error:null};
    }
    if (['app_internal_item_undo','app_internal_diagnostics','app_internal_whats_new_countdown'].includes(name)) return {data:newResult,error:null};
    if (['app_internal_security_event','app_internal_add_usage','app_internal_report_problems','app_internal_unlock_signin'].includes(name)) return {data:1,error:null};
    if (name === 'app_internal_security_summary') return {data:{wrongPins24h:0,events:[]},error:null};
    if (name === 'app_internal_catalog_report') return {data:{items:{},suppliers:{}},error:null};
    if (name === 'app_internal_set_roles') return {data:args.p_roles,error:null};
    if (name === 'app_internal_set_role_label') { tables.app_accounts.find(a=>a.id===args.p_account).role_label=args.p_label; return {data:args.p_label,error:null}; }
    if (name === 'app_internal_usage_summary') return {data:{people:[],devices:[],days:[]},error:null};
    if (name === 'app_internal_check_account_pin') return { data: args.p_pin === '482916', error: null };
    if (name === 'app_internal_set_pin') return { data: pinResult, error: null };
    if (name === 'app_internal_set_own_pin') return { data: args.p_current === '482916' ? ownPinResult : 'wrong', error: null };
    if (['app_internal_logout','app_internal_catalog_change','app_internal_device_command','app_internal_delete_order'].includes(name)) return {data:null,error:null};
    if (name === 'app_internal_rico_send_reserve') {
      const row = {id:tables.app_rico_orders.length+1,idem_key:args.p_key,reason:args.p_reason,status:'pending'};
      tables.app_rico_orders.push(row);
      return {data:{id:row.id},error:null};
    }
    if (name === 'app_internal_save_order') return { data: saved, error: null };
    if (name === 'app_internal_streak_hit') return { data: { count: 1, best: 1, changed: true, milestone: false }, error: null };
    throw new Error(`Unexpected RPC ${name}`);
  },
  from(table) {
    let action = 'read', change, selected = false, from = 0, to = Infinity, columns;
    const filters = [];
    const run = () => {
      calls.push({ table, action, columns });
      if (errors.has(`${table}:${action}`)) return { data: null, error: { message: 'offline' } };
      const rows = tables[table] ?? [];
      const matching = rows.filter(row => filters.every(filter => filter(row)));
      // An insert with .select() gives back the new rows, as the real database does.
      if (action === 'insert') { const added = Array.isArray(change) ? change : [change]; rows.push(...added); tables[table] = rows; if (selected) return { data: added.map(row => ({ ...row })), count: added.length, error: null }; }
      if (action === 'update') for (const row of matching) Object.assign(row, change);
      if (action === 'delete') tables[table] = rows.filter(row => !matching.includes(row));
      if (action === 'upsert') for (const row of Array.isArray(change) ? change : [change]) {
        const existing = rows.find(existing => existing.id === row.id);
        existing ? Object.assign(existing, row) : rows.push(row);
        tables[table] = rows;
      }
      return { data: action === 'read' || selected ? matching.slice(from,to+1).map(row => ({ ...row })) : null, count: matching.length, error: null };
    };
    const q = {
      select(fields) { selected = true; columns = fields; return q; },
      eq(field, value) { filters.push(row => row[field] === value); return q; },
      neq(field, value) { filters.push(row => row[field] !== value); return q; },
      not(field, op, value) { filters.push(row => !(op === 'is' ? (row[field] ?? null) === value : row[field] === value)); return q; },
      in(field, values) { filters.push(row => values.includes(row[field])); return q; },
      is(field, value) { filters.push(row => row[field] === value); return q; },
      gt(field, value) { filters.push(row => row[field] > value); return q; },
      lt(field, value) { filters.push(row => row[field] < value); return q; },
      gte(field, value) { filters.push(row => row[field] >= value); return q; },
      range(start,end) { from=start; to=end; return q; }, order() { return q; }, limit() { return q; },
      insert(row) { action = 'insert'; change = row; return q; },
      update(row) { action = 'update'; change = row; return q; },
      upsert(row) { action = 'upsert'; change = row; return q; },
      delete() { action = 'delete'; return q; },
      single() { return q.maybeSingle(); },
      maybeSingle() { const result = run(); return Promise.resolve({ ...result, data: result.data?.[0] ?? null }); },
      then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); },
    };
    return q;
  },
};
let handler;
const environment = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test', SUPABASE_ANON_KEY: 'test' };
const deno = { env: { get: key => environment[key] }, serve(fn) { handler = fn; } };
globalThis.Deno = deno;
const source = (await readFile(new URL('../supabase/functions/api/index.ts', import.meta.url), 'utf8')).replace(/^import .*;\n/gm, '');
const { groupHistory } = new Function('issueWatchTicket', 'stockView', 'transfersRoute', 'recipesRoute', 'createClient', 'Deno', 'BodyTooLarge', 'InvalidBody', 'isPushEndpoint', 'readJsonBody', 'securityHeaders', 'acceptsJson', 'monthKey', 'monthStart', 'turnstileConfig', 'verifyTurnstile', 'sameWords', 'reminderWords', 'saveMemory', 'saveRoutine', 'toRoutine', 'cleanRoutine', 'cleanTimeZone', 'clientIp', 'placeOf', 'checkLowStock', 'relinkedLowStock', 'rrReaderRoute', 'telegramWebhookAllowed', 'telegramWebhook', 'sendOrderReview', 'whatsAppReviewReady', stripTypeScriptTypes(source) + '\nreturn { groupHistory };')( issueWatchTicket, stockView, transfersRoute, recipesRoute, () => db, deno, BodyTooLarge, InvalidBody, isPushEndpoint, readJsonBody, securityHeaders, acceptsJson, monthKey, monthStart,turnstileConfig,verifyTurnstile, sameWords, async () => null, saveMemory, saveRoutine, toRoutine, cleanRoutine, cleanTimeZone, clientIp, placeOf, checkLowStock, relinkedLowStock, async () => null, telegramWebhookAllowed, telegramWebhook, sendOrderReview, whatsAppReviewReady );
const call = (path, body, method = 'POST', auth = true) => handler(new Request(`https://example.supabase.co/functions/v1/api/${path}`, {
  method, headers: { 'content-type': 'application/json', ...(auth ? { 'x-session-token': token, 'x-device-id': 'device-1' } : {}) },
  ...(method === 'GET' ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
}));
const mute = console.error;
console.error = () => {};
try {
  reset();
  {
    const originalFetch = globalThis.fetch;
    let providerCalls = 0, outcome = "ok";
    globalThis.fetch = async (url, opts) => {
      providerCalls++;
      assert.match(String(url), /graph\.facebook\.com/);
      const data = JSON.parse(opts.body);
      assert.equal(data.to, "12025550100", "the server-owned review number, never the supplier phone");
      assert.equal(data.text.body, "Ricotta order for Bakery:\n• Tomato: 2 kg (firm only)");
      if(outcome === "network") throw new Error("cloud transport lost reply");
      return Response.json({messages:[{id:"wamid.fixture"}]});
    };
    try {
      const req = {cart:{tomato:2},revision:3,language:"en"};
      assert.equal((await call('rico/orders/review-send',req)).status,404);
      Object.assign(environment,{WHATSAPP_OWNER_REVIEW_ENABLED:"true",WHATSAPP_TOKEN:"fixture-"+"a".repeat(28),WHATSAPP_PHONE_ID:"1234567",WHATSAPP_TEST_TO:"+1 202 555 0100"});
      tables.app_order_drafts = [{account:"rozha",cart:{tomato:2},revision:3}];
      tables.app_items = [{id:"tomato",name:"Tomato",supplier_id:"supplier",unit_id:"kg",available:true,kind:"food",note:"firm only"}];
      tables.app_suppliers = [{id:"supplier",name:"Bakery",phone:"+12025550199"}];
      tables.app_units = [{id:"kg",en:"kg"}];
      tables.app_rico_orders = [];
      assert.equal((await call('rico/orders/review-send',req,'POST',false)).status,401);
      tables.app_sessions[0].account="yunis";tables.app_devices[0].account="yunis";
      assert.equal((await call('rico/orders/review-send',req)).status,403);
      tables.app_sessions[0].account="rozha";tables.app_devices[0].account="rozha";
      assert.equal((await call('rico/orders/review-send',{...req,to:"+12025550199"})).status,422);
      assert.equal((await call('rico/orders/review-send',{...req,revision:2})).status,409);
      assert.equal((await call('rico/orders/review-send',{...req,cart:{tomato:5}})).status,409);
      assert.equal(providerCalls,0);
      const sent = await call('rico/orders/review-send',req);
      assert.equal(sent.status,200);
      assert.deepEqual((await sent.json()).results,[{supplier:"Bakery",status:"sent"}]);
      assert.equal((await (await call('rico/orders/review-send',req)).json()).results[0].status,'duplicate');
      assert.equal(providerCalls,1);
      assert.deepEqual(tables.app_order_drafts[0].cart,{tomato:2});
      assert.equal(calls.some(x=>x.name==='app_internal_save_order'),false,'owner review is not a supplier send or order history');
      outcome="network";
      tables.app_order_drafts[0].revision=4;
      assert.equal((await (await call('rico/orders/review-send',{...req,revision:4})).json()).results[0].status,'uncertain');
      assert.equal((await (await call('rico/orders/review-send',{...req,revision:4})).json()).results[0].status,'duplicate');
      assert.equal(providerCalls,2,'no automatic replay after a lost provider reply');
      const routineId="507358ef-7913-4082-a0cf-79012f4cc0da";
      tables.app_rico_routines=[{id:routineId,account:"rozha",kind:"prepare_order",run_at:null,enabled:true,whatsapp_review:false,updated_at:"2026-12-01T06:00:00.000Z"}];
      assert.equal((await call('rico-routines/'+routineId+'/whatsapp-review',{enabled:true},'PUT')).status,200);
      assert.equal(tables.app_rico_routines[0].whatsapp_review,true);
      assert.equal(providerCalls,2,'opting in does not itself send an order');
      assert.equal((await call('rico-routines/'+routineId,{enabled:false},'PUT')).status,200);
      assert.equal(tables.app_rico_routines[0].whatsapp_review,false,'pausing clears the separate WhatsApp opt-in');
      assert.equal((await call('rico-routines/'+routineId+'/whatsapp-review',{enabled:true},'PUT')).status,409);
      assert.equal(providerCalls,2);
      // An expense item in the cart is left out of the review copy; it never fails the review.
      outcome="ok";
      tables.app_items.push({id:"bags",name:"Bin bags",supplier_id:"supplier",unit_id:"kg",available:true,kind:"expense"});
      tables.app_order_drafts[0]={account:"rozha",cart:{tomato:2,bags:1},revision:5};
      const mixed=await call('rico/orders/review-send',{cart:{tomato:2,bags:1},revision:5,language:"en"});
      assert.equal(mixed.status,200);
      assert.equal((await mixed.json()).results[0].status,'sent','sent with the food line only (the text check above)');
      assert.equal(providerCalls,3);
      tables.app_order_drafts[0]={account:"rozha",cart:{bags:1},revision:6};
      assert.equal((await call('rico/orders/review-send',{cart:{bags:1},revision:6,language:"en"})).status,422,'only expenses: nothing to review');
      assert.equal(providerCalls,3);

    } finally {
      globalThis.fetch=originalFetch;
      for(const key of ['WHATSAPP_OWNER_REVIEW_ENABLED','WHATSAPP_TOKEN','WHATSAPP_PHONE_ID','WHATSAPP_TEST_TO']) delete environment[key];
    }
  }
  reset();
  assert.equal((await call('admin/diagnostics',null,'GET',false)).status,401);
  tables.app_sessions[0].account='yunis';tables.app_devices[0].account='yunis';
  assert.equal((await call('admin/diagnostics',null,'GET')).status,403);
  assert.equal(calls.some(c=>c.name==='app_internal_diagnostics'),false,'staff cannot trigger the privileged diagnostic RPC');
  reset();newResult={checkedAt:new Date().toISOString(),database:true,jobs:[]};
  assert.equal((await call('admin/diagnostics',null,'GET')).status,200);
  assert.deepEqual(calls.find(c=>c.name==='app_internal_diagnostics').args,{p_actor:'rozha'});
  errors.set('app_internal_diagnostics',true);assert.equal((await call('admin/diagnostics',null,'GET')).status,503);
  reset();newResult={ok:true,undoId:'12345678-1234-1234-1234-123456789abc'};
  const deleted=await call('items/tomato',{},'DELETE');assert.equal(deleted.status,200);assert.ok((await deleted.json()).undoId);
  assert.deepEqual(calls.find(c=>c.name==='app_internal_item_undo').args,{p_id:'tomato',p_actor:'rozha',p_device:'device-1',p_restore:false});
  assert.equal((await call('items/restore',{undoId:'invalid'},'POST')).status,400);
  assert.equal((await call('items/restore',{undoId:newResult.undoId},'POST')).status,200);
  assert.equal(calls.filter(c=>c.name==='app_internal_item_undo').at(-1).args.p_restore,true);
  newResult={error:'undo_expired'};assert.equal((await call('items/restore',{undoId:'12345678-1234-1234-1234-123456789abc'},'POST')).status,409);
  errors.set('app_internal_item_undo',true);assert.equal((await call('items/tomato',{},'DELETE')).status,503);
  // Countdown: authentication and owner authorization are enforced before the database call.
  reset();
  const countdown = 'whats-new/countdown', marker = '12345678-1234-4234-8234-123456789abc';
  const deadline = new Date(Date.now() + 150_000).toISOString();
  assert.equal((await call(countdown, null, 'GET', false)).status, 401);
  tables.app_sessions[0].account='yunis';tables.app_devices[0].account='yunis';
  newResult = {countdown:null, canManage:false, serverNow:new Date().toISOString()};
  assert.deepEqual(await (await call(countdown, null, 'GET')).json(), newResult);
  assert.equal((await call(countdown, {action:'set', expectedVersion:null, endsAt:deadline, account:'rozha'}, 'PUT')).status, 403);
  assert.equal(calls.filter(c=>c.name==='app_internal_whats_new_countdown').length, 1);
  assert.deepEqual(calls.find(c=>c.name==='app_internal_whats_new_countdown').args, {p_actor:'yunis',p_action:'read',p_expected_version:null,p_ends_at:null});
  reset();
  assert.equal((await call(countdown,{action:'set',endsAt:deadline},'PUT')).status,400);
  assert.equal((await call(countdown,{action:'set',expectedVersion:null,endsAt:'2026-02-31T12:00:00.000Z'},'PUT')).status,400);
  assert.equal((await call(countdown,{action:'remove',expectedVersion:null},'PUT')).status,400);
  assert.equal((await call(countdown,{action:'reset',expectedVersion:'invalid'},'PUT')).status,400);
  newResult = {countdown:{endsAt:deadline,durationMs:150_000,version:marker},canManage:true,serverNow:new Date().toISOString()};
  assert.deepEqual(await (await call(countdown,{action:'set',expectedVersion:null,endsAt:deadline},'PUT')).json(),newResult);
  assert.deepEqual(calls.find(c=>c.name==='app_internal_whats_new_countdown').args,{p_actor:'rozha',p_action:'set',p_expected_version:null,p_ends_at:deadline});
  newResult={error:'countdown_changed'};
  assert.equal((await call(countdown,{action:'reset',expectedVersion:marker},'PUT')).status,409);
  newResult={error:'invalid_countdown'};
  assert.equal((await call(countdown,{action:'set',expectedVersion:marker,endsAt:deadline},'PUT')).status,400);
  errors.set('app_internal_whats_new_countdown',true);
  assert.equal((await call(countdown,null,'GET')).status,503);
  // Low stock alert of one item: a level for a linked item, null for none; never for an unlinked one.
  reset();
  tables.app_items=[{id:'cups',name:'Paper cups',stock_item:'Paper Cups',low_alert:null,low_alerted_at:null},{id:'plain',name:'Plain',stock_item:null,low_alert:null}];
  let low=await call('items/cups/low-alert',{level:4},'PUT');assert.equal(low.status,200);assert.deepEqual(await low.json(),{ok:true,lowAlert:4});
  assert.equal(tables.app_items[0].low_alert,4);assert.equal(tables.app_items[0].low_alerted_at,null);
  assert.ok(tables.app_audit_events.some(e=>e.payload?.fields?.[0]?.k==='lowAlert'),'the change is in the Record');
  assert.equal((await call('items/cups/low-alert',{level:-1},'PUT')).status,400);
  assert.equal((await call('items/cups/low-alert',{level:'x'},'PUT')).status,400);
  assert.equal((await call('items/cups/low-alert',{},'PUT')).status,400);
  assert.equal((await call('items/plain/low-alert',{level:4},'PUT')).status,422,'not linked: no level');
  assert.equal((await call('items/gone/low-alert',{level:4},'PUT')).status,409);
  low=await call('items/cups/low-alert',{level:null},'PUT');assert.equal(low.status,200);assert.equal(tables.app_items[0].low_alert,null);
  tables.app_sessions[0].account='yunis';tables.app_devices[0].account='yunis';tables.app_sessions[0].app_accounts={roles:['history']};
  assert.equal((await call('items/cups/low-alert',{level:4},'PUT')).status,403,'without Manage items: no');
  reset();newResult={ok:true};
  assert.equal((await call('items/merge',{keepId:'a',removeId:'b'})).status,404,'item merging was removed');
  reset();
  tables.app_accounts.push({id:'yunis',roles:['history'],role_label:'Night shift'},{id:'ahmad',roles:[]});
  tables.app_usage_time = [
    {account:'yunis',device_id:'phone',day:'2026-12-01',seconds:60},
    {account:'yunis',device_id:'mac',day:'2026-12-02',seconds:240},
    {account:'rozha',device_id:'mac',day:'2026-12-02',seconds:900}
  ];
  tables.app_orders = [{sent_by:'yunis',status:'sent',sent_at:'2026-12-01T14:00:00Z'}];
  tables.app_rr_receipts = [{created_by:'yunis',mode:'real',status:'saved',saved_at:'2026-12-02T14:00:00Z'}];
  tables.app_rr_transfers = [];
  const summary=await call('people/yunis/summary',null,'GET');
  assert.equal(summary.status,200);
  assert.deepEqual(await (await call('people/ahmad/summary',null,'GET')).json().then(x=>x.access),[],'nothing extra for Ahmad');
  // A few words about yourself: your own only, plain text, 160 characters.
  const bio = await call('me/profile',{bio:'  Runs the kitchen\r\n\n\n\nand the orders\u0007 '},'PUT');
  assert.equal(bio.status,200);assert.equal((await bio.json()).bio,'Runs the kitchen\n\nand the orders');
  assert.equal((await (await call('people',null,'GET')).json()).yunis.role,'Night shift');
  for (const bad of ['a'.repeat(161),7,{}]) assert.equal((await call('me/profile',{bio:bad},'PUT')).status,400);
  assert.equal((await (await call('me/profile',{bio:null},'PUT')).json()).bio,null);
  const b64 = (head,n=300)=>Buffer.concat([Buffer.from(head,'latin1'),Buffer.alloc(n)]).toString('base64'), jpg = b64('\xff\xd8\xff');
  assert.equal(mediaOf({photo:jpg,w:10,h:10}).type,'image/jpeg');
  for (const bad of [{photo:b64('<svg'),w:10,h:10},{photo:jpg,w:0,h:10},{photo:'x',w:1,h:1},{voice:jpg,ms:900,wave:[1]},{}]) assert.equal(mediaOf(bad),null);
  assert.equal(mediaOf({voice:b64('\0\0\0\x20ftypM4A '),ms:900,wave:[1,50]}).ext,'m4a');
  assert.equal(mediaOf({voice:b64('RIFF\0\0\0\0WAVE'),ms:900,wave:[]}).ext,'wav');
  assert.equal(mediaOf({voice:b64('RIFF\0\0\0\0WAVE'),ms:900,wave:[101]}),null);
  assert.deepEqual(await summary.json(),{role:'Night shift',access:['history'],since:'2026-12-01',seconds:300,tasks:[
    {kind:'Receipt',at:'2026-12-02T14:00:00Z'}, {kind:'Order',at:'2026-12-01T14:00:00Z'}
  ]});
  const rolesBefore = await (await call('admin/roles',null,'GET')).json();
  assert.deepEqual(rolesBefore.roleNames,{yunis:'Night shift',ahmad:null});
  assert.equal(rolesBefore.roleNamesEditable,true);
  const renameRole = b => call('admin/roles/name',b,'PUT');
  assert.equal((await renameRole({account:'rozha',name:'Not admin'})).status,400,'Rozh is the fixed admin');
  for (const name of ['AdMin','A'.repeat(41),'A<B','Bad\u202e label',' ',true])
    assert.equal((await renameRole({account:'yunis',name})).status,400);
  assert.deepEqual(await (await renameRole({account:'yunis',name:'  بەشی داواکاری  '})).json(),{name:'بەشی داواکاری'});
  assert.deepEqual(calls.find(c=>c.name==='app_internal_set_role_label').args,{
    p_actor:'rozha',p_account:'yunis',p_label:'بەشی داواکاری',p_device:'device-1'});
  const rolesAfter = await (await call('admin/roles',null,'GET')).json();
  assert.deepEqual(rolesAfter.yunis,rolesBefore.yunis,'a new name grants nothing');
  assert.deepEqual(rolesAfter.ahmad,rolesBefore.ahmad);
  assert.deepEqual(await (await renameRole({account:'yunis',name:null})).json(),{name:null},'restore the default localized label');
  tables.app_sessions[0].account='yunis';tables.app_devices[0].account='yunis';
  assert.equal((await renameRole({account:'yunis',name:'Night shift'})).status,403,'staff cannot administer roles, even their own name');
  assert.equal((await call('admin/roles',null,'GET')).status,403);
  assert.equal(calls.filter(c=>c.name==='app_internal_set_role_label').length,2,'forbidden writes never reach the role-label RPC');
  reset();newResult={ok:true};
  const history = groupHistory([{ id: 'archived', sent_at: '2026-10-01T12:00:00Z' }], [
    { order_id: 'archived', supplier_id: null, supplier_name: 'Former supplier A', item_id: 'a', item_name: 'Tomatoes', qty: 2 },
    { order_id: 'archived', supplier_id: null, supplier_name: 'Former supplier B', item_id: 'b', item_name: 'Apples', qty: 3 },
  ]);
  assert.equal(history[0].entries.length, 2, 'deleting suppliers preserves their separate historical order sections');
  reset();
  const foreign = await handler(new Request('https://example.supabase.co/functions/v1/api/orders',{method:'POST',headers:{Origin:'https://evil.example','Content-Type':'application/json','x-session-token':token},body:'{}'}));
  assert.equal(foreign.status,403);assert.equal(calls.length,0,'foreign origins cannot touch the database');
  assert.equal((await handler(new Request('https://example.supabase.co/functions/v1/api/login',{method:'POST',headers:{'Content-Type':'text/plain'},body:'{}'}))).status,415);
  const preflight=await handler(new Request('https://example.supabase.co/functions/v1/api/orders',{method:'OPTIONS',headers:{Origin:'https://rozhzero969-hub.github.io'}}));
  assert.equal(preflight.status,204);assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),'https://rozhzero969-hub.github.io');
  assert.equal(preflight.headers.get('Access-Control-Allow-Credentials'),null);
  const locked=await call('devices/command',{ids:['peer'],type:'logout'},'POST',false);assert.equal(locked.status,401);
  reset();
  environment.TELEGRAM_BOT_TOKEN = 'fixture-not-a-telegram-token';
  const webhook = (secret, body) => handler(new Request('https://example.supabase.co/functions/v1/api/telegram/webhook', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret }, body,
  }));
  assert.equal((await webhook('0'.repeat(48), '{broken')).status, 403, 'invalid Telegram credentials are rejected before JSON parsing');
  assert.equal(calls.length, 0, 'unauthenticated requests do not consume the Telegram quota');
  const webhookSecret = (await digest('ricotta-telegram:' + environment.TELEGRAM_BOT_TOKEN)).slice(0, 48);
  assert.equal((await webhook(webhookSecret, '{}')).status, 200, 'authenticated Telegram updates still work');
  assert.deepEqual(calls.map(call => call.args?.p_keys), [['telegram']]);
  delete environment.TELEGRAM_BOT_TOKEN;
  reset();requestAllowed=false;
  const throttled=await call('orders',{});assert.equal(throttled.status,429);assert.equal(throttled.headers.get('Retry-After'),'60');
  assert.equal(calls.some(c=>c.name==='app_internal_save_order'),false);
  requestAllowed=true;reset();errors.set('app_internal_reserve_requests',true);
  assert.equal((await call('orders',{})).status,503,'request limits fail closed');
  reset();tables.app_sessions[0].account='yunis';tables.app_devices[0].account='yunis';
  for(const [path,method,body] of [['devices/command','POST',{ids:['peer'],type:'logout'}],['admin/pin','PUT',{account:'yunis',currentPin:'482916',newPin:'591837'}],['admin/security','GET',null],['admin/problems','GET',null],['admin/roles','PUT',{account:'yunis',roles:['history']}],['admin/usage','GET',null],['admin/rico','GET',null],['admin/ai','GET',null],['rico/orders','GET',null]])assert.equal((await call(path,body,method)).status,403,`staff cannot use ${path}`);
  assert.equal((await call('push/send',{type:'update'},'POST')).status,400,'the old update notification no longer exists');
  // Yunis's roles are checked on the server: without them each route answers 403.
  reset();tables.app_sessions[0].account='yunis';tables.app_devices[0].account='yunis';tables.app_sessions[0].app_accounts={roles:['history']};
  for(const [path,method,body] of [['orders','POST',{id:'o-role',entries:[{supplierId:'supplier',items:[{itemId:'tomato',name:'Tomatoes',qty:1}]}]}],['items/tomato','PUT',{name:'Tomatoes'}],['items/tomato','DELETE',{}],['suppliers/supplier','PUT',{name:'S'}],
    ['supplier-order/supplier','PUT',{itemIds:['tomato']}],['activity','GET',null],['assistant/inbox','GET',null],['rico-chats','GET',null],['streak/recover','POST',{}],
    ['push/send','POST',{type:'assistant',bodyEn:'x'}],['reports/catalog','GET',null],['admin/ai/groq','PUT',{enabled:false}]])
    assert.equal((await call(path,body,method)).status,403,`without the role, staff cannot use ${method} ${path}`);
  assert.equal((await call('months',null,'GET')).status,200,'the history role still opens the month archive');
  reset();tables.app_sessions[0].account='yunis';tables.app_devices[0].account='yunis';
  const yunisBoot=await call('bootstrap',null,'GET');assert.deepEqual((await yunisBoot.json()).roles,['history','manage','catalog','record','assistant','send','exports','notify'],'Yunis has the standard set until Rozh changes it');
  assert.equal((await call('problems',{reports:[{fingerprint:'0123456789abcdef',kind:'error',message:'boom'}]},'POST')).status,200,'any signed-in phone can report a problem');
  assert.equal((await call('problems',{reports:[{fingerprint:'nothex',kind:'error',message:'boom'}]},'POST')).status,400,'problem reports are validated');
  // A long message is cut at 500 characters without splitting an emoji, and control characters are dropped.
  assert.equal((await call('problems',{reports:[{fingerprint:'0123456789abcdef',kind:'error',message:'x'.repeat(499)+'\u{1F600}tail\u0007',stack:'a\r\nb'}]},'POST')).status,200);
  const kept=calls.filter(c=>c.name==='app_internal_report_problems').at(-1).args.p_reports[0];
  assert.equal(Array.from(kept.message).length,500);assert.ok(kept.message.endsWith('\u{1F600}'),'the emoji at the limit stays whole');
  assert.equal(kept.stack,'a\nb');
  assert.equal((await call('problems',{reports:Array.from({length:11},()=>({fingerprint:'0123456789abcdef',kind:'error',message:'x'}))},'POST')).status,400,'at most 10 reports at once');
  // Settings belong to the account: only known keys and values.
  tables.app_accounts = [{ id:'yunis', name:'Yunis', pins:[], settings:{} }];
  assert.equal((await call('settings',{key:'tables',value:true},'PUT')).status,200);
  assert.deepEqual(tables.app_accounts[0].settings,{tables:true},'saved on his account');
  assert.equal((await call('settings',{key:'darkMode',value:'on'},'PUT')).status,200);
  assert.equal((await call('settings',{key:'pinnedSuppliers',value:['supplier']},'PUT')).status,200);
  assert.deepEqual(tables.app_accounts[0].settings,{tables:true,darkMode:'on',pinnedSuppliers:['supplier']});
  for(const bad of [{key:'tables',value:'yes'},{key:'darkMode',value:'purple'},{key:'secret',value:true},{key:'pinnedSuppliers',value:[1]}])
    assert.equal((await call('settings',bad,'PUT')).status,400,'refused: '+JSON.stringify(bad));
  assert.equal((await call('reminder',{enabled:true,time:'09:00'},'PUT')).status,404,'the daily reminder is gone');
  reset();tables.app_sessions[0].account='yunis';tables.app_devices[0].account='yunis';tables.app_sessions[0].device_id=null;
  for(const [path,method] of [['push/subscription','DELETE'],['push/lang','PUT']])assert.equal((await call(path,{endpoint:'https://fcm.googleapis.com/fcm/send/orphan',lang:'en'},method)).status,403,'device-less staff sessions cannot modify orphan subscriptions');
  reset();requestAllowed=false;
  assert.equal((await call('logout',{})).status,200,'logout remains available even when the request budget is exhausted');requestAllowed=true;
  reset();
  const secured=await call('streak',null,'GET');
  for(const [name,value] of [['Cache-Control','no-store'],['X-Content-Type-Options','nosniff'],['X-Frame-Options','DENY']])assert.equal(secured.headers.get(name),value);
  reset();
  for (const malformed of ['null', '[]', '{broken']) assert.equal((await call('orders', malformed)).status, 400);
  assert.equal((await call('orders', { payload: 'ڕ'.repeat(140000) })).status, 413);
  tables.app_sessions[0].expires_at = 'invalid-date';
  assert.equal((await call('orders', {})).status, 401, 'invalid session dates fail closed');

  reset();errors.set('app_internal_logout',true);
  assert.equal((await call('logout',{})).status,503,'failed revocation is never reported as success');
  reset();errors.set('app_internal_device_command',true);
  assert.equal((await call('devices/command',{ids:['device-1'],type:'logout'})).status,503,'failed device command is never reported as success');
  reset();errors.set('app_internal_catalog_change',true);
  assert.equal((await call('items/tomato',{name:'Tomatoes'},'PUT')).status,500);
  reset(); reservation = null;
  assert.equal((await call('login', { pin: '432198' }, 'POST', false)).status, 429);
  assert.equal(calls.some(c => c.name === 'app_internal_start_session'), false, 'quota is reserved before expensive PIN verification');
  reset(); errors.set('app_internal_reserve_login', true);
  assert.equal((await call('login', { pin: '432198' }, 'POST', false)).status, 500);
  assert.equal(calls.some(c => c.name === 'app_internal_start_session'), false, 'broken rate limit cannot disable PIN protection');
  reset(); errors.set('app_sessions:insert', true);
  const failedLogin = await call('login', { pin: '432198' }, 'POST', false);
  assert.equal(failedLogin.status, 503);
  assert.equal((await failedLogin.json()).token, undefined, 'session write failures never return a token');
  reset();
  assert.equal((await call('login', { pin: '432198' }, 'POST', false)).status, 200);
  assert.equal(tables.app_login_attempts.every(row => row.succeeded), true);
  assert.equal(calls.some(c=>['app_sessions','app_devices'].includes(c.table) && ['insert','upsert'].includes(c.action)),false,'sign-in writes stay inside one database transaction');
  reset(); match=null;
  assert.equal((await call('login',{pin:'432198'},'POST',false)).status,401);
  assert.equal(tables.app_login_attempts.every(row=>!row.succeeded),true,'wrong PINs retain their failed reservations');

  // A device that signed in within 30 days is not held by the lock on everyone: its own limit instead.
  const loginFrom=(device)=>handler(new Request('https://example.supabase.co/functions/v1/api/login',{method:'POST',headers:{'content-type':'application/json',...(device?{'x-device-id':device}:{})},body:JSON.stringify({pin:'432198'})}));
  const reserveArgs=()=>calls.filter(c=>c.name==='app_internal_reserve_login').pop().args;
  reset();await loginFrom(null);
  const globalPrint=reserveArgs().p_fingerprints[1];
  assert.equal(reserveArgs().p_global_limit,40,'an unknown phone counts toward the lock on everyone');
  reset();tables.app_devices[0].last_login=new Date(Date.now()-86400000).toISOString();tables.app_devices[0].last_seen=new Date().toISOString();
  await loginFrom('device-1');
  assert.notEqual(reserveArgs().p_fingerprints[1],globalPrint,'a trusted device has its own count');
  assert.equal(reserveArgs().p_global_limit,8);
  reset();tables.app_devices[0].last_login=new Date(Date.now()-40*86400000).toISOString();tables.app_devices[0].last_seen=tables.app_devices[0].last_login;
  await loginFrom('device-1');
  assert.equal(reserveArgs().p_fingerprints[1],globalPrint,'not used for 30 days: the lock on everyone again');
  reset();await loginFrom('never-signed-in');
  assert.equal(reserveArgs().p_fingerprints[1],globalPrint,'a made-up device id gets nothing');

  reset();tables.app_devices[0].account='yunis';
  assert.equal((await call('devices',null,'GET')).status,401,'a session cannot control a device currently bound to another account');
  reset();match='yunis';
  const takeover=await handler(new Request('https://example.supabase.co/functions/v1/api/login',{method:'POST',headers:{'content-type':'application/json','x-device-id':'device-1'},body:JSON.stringify({pin:'739152'})}));
  assert.equal(takeover.status,409,'a valid staff PIN cannot take over an active admin device ID');
  assert.equal(tables.app_devices[0].account,'rozha');
  assert.equal(calls.some(c=>c.table==='app_sessions' && c.action==='insert'),false,'conflicting device login issues no new token');
  reset();
  const validOrder = { id: 'order-1', date: new Date().toISOString(), entries: [{ supplierId: 'supplier', items: [{ itemId: 'tomato', name: 'Tomatoes', unit: 'kg', qty: 5 }] }] };
  assert.equal((await call('orders', validOrder)).status, 200);
  const save = calls.find(c => c.name === 'app_internal_save_order');
  assert.deepEqual(save.args.p_lines, [{ supplier_id: 'supplier', supplier_name: 'Supplier', item_id: 'tomato', item_name: 'Tomatoes', unit_id: 'kg', qty: 5 }]);
  assert.equal(calls.some(c => c.table === 'app_orders' || c.table === 'app_order_lines'), false, 'the API delegates all order writes to one transaction');
  assert.match(calls.find(c => c.name === 'app_internal_streak_hit')?.args.p_day ?? '', /^\d{4}-\d{2}-\d{2}$/, 'a saved order counts toward the kitchen streak on its Baghdad day');
  reset(); saved = false;
  assert.equal((await call('orders', validOrder)).status, 200);
  assert.equal(tables.app_rico_inbox.length, 0, 'idempotent retries do not emit another cheer');
  assert.equal(calls.some(c => c.name === 'app_internal_streak_hit'), false, 'idempotent retries do not count the day twice');
  for (const qty of [0, -1, 'NaN', 'Infinity', 100000]) {
    reset();
    const invalid = structuredClone(validOrder); invalid.entries[0].items[0].qty = qty;
    assert.equal((await call('orders', invalid)).status, 400, `reject quantity ${qty}`);
    assert.equal(calls.some(c => c.name === 'app_internal_save_order'), false);
  }
  reset();
  const fastClock = structuredClone(validOrder); fastClock.date = new Date(Date.now() + 10 * 60000).toISOString();
  assert.equal((await call('orders', fastClock)).status, 200, 'a phone whose clock runs fast can still save its order');
  assert.ok(Date.parse(calls.find(c => c.name === 'app_internal_save_order').args.p_date) <= Date.now(), 'a time in the future is saved as now');
  reset();
  const lastMonth = structuredClone(validOrder); lastMonth.date = new Date(Date.parse(monthStart()) - 60000).toISOString();
  assert.equal((await call('orders', lastMonth)).status, 409, 'an order from last month is still refused');
  reset();
  const noItemId = structuredClone(validOrder); delete noItemId.entries[0].items[0].itemId;
  assert.equal((await call('orders', noItemId)).status, 200);
  assert.equal(calls.find(c => c.name === 'app_internal_save_order').args.p_lines[0].item_id, null, 'a line without an item id is saved without one');
  reset();
  assert.equal((await call('push/subscription', { endpoint: 'https://127.0.0.1/internal' }, 'PUT')).status, 400);
  tables.app_push_subscriptions.push({ endpoint: 'https://fcm.googleapis.com/fcm/send/peer', device_id: 'device-2' });
  assert.equal((await call('push/subscription', { endpoint: 'https://fcm.googleapis.com/fcm/send/peer', p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) }, 'PUT')).status, 403, 'another device cannot overwrite a subscription');

  reset();
  Object.assign(tables, { app_units: [], app_orders: [], app_order_lines: [] });
  const bootRes = await call('bootstrap', undefined, 'GET'); const boot = await bootRes.json(); assert.equal(bootRes.status, 200);
  assert.equal(boot.tabs,undefined);
  assert.equal(boot.theme,undefined);
  reset();
  tables.app_items = Array.from({length:1005},(_,i)=>({id:'i'+i,name:'Item '+i}));
  tables.app_suppliers = Array.from({length:1002},(_,i)=>({id:'s'+i,name:'Supplier '+i}));
  tables.app_units = Array.from({length:1001},(_,i)=>({id:'u'+i,en:'Unit '+i}));
  const largeBoot = await (await call('bootstrap',undefined,'GET')).json();
  assert.equal(largeBoot.items.length,1005,'bootstrap keeps items past the first database page');
  assert.equal(largeBoot.suppliers.length,1002);
  assert.equal(largeBoot.units.length,1001);


  // History: only Rozh removes orders. Her own for 15 minutes; any other takes her PIN, and a wrong
  // PIN counts as a failed sign-in. Yunis cannot remove any (he asks her).
  const fresh = new Date().toISOString(), old = new Date(Date.now() - 3600_000).toISOString();
  const deletes = () => calls.filter(c => c.name === 'app_internal_delete_order');
  reset(); tables.app_orders = [{ id: 'fresh', created_by: 'rozha', created_at: fresh }, { id: 'old', created_by: 'rozha', created_at: old }];
  assert.equal((await call('orders/fresh', {}, 'DELETE')).status, 200, 'Rozh can undo her fresh order');
  assert.equal((await call('orders/old', {}, 'DELETE')).status, 403, 'an older order needs Rozh\u2019s PIN');
  assert.equal(deletes().length, 1);
  assert.equal((await call('orders/old', { pin: '111111' }, 'DELETE')).status, 403, 'a wrong PIN deletes nothing');
  assert.equal(deletes().length, 1);
  assert.ok(calls.some(c => c.name === 'app_internal_reserve_login'), 'a wrong PIN counts as a failed sign-in');
  assert.equal((await call('orders/old', { pin: '482916' }, 'DELETE')).status, 200, 'Rozh\u2019s PIN deletes it');
  assert.equal(deletes().at(-1).args.p_actor, 'rozha');
  reset(); tables.app_sessions[0].account = 'yunis'; tables.app_devices[0].account = 'yunis';
  tables.app_orders = [{ id: 'mine', created_by: 'yunis', created_at: fresh }, { id: 'old', created_by: 'yunis', created_at: old }];
  assert.equal((await call('orders/mine', {}, 'DELETE')).status, 403, 'Yunis cannot undo even his own fresh order');
  assert.equal((await call('orders/old', { pin: '482916' }, 'DELETE')).status, 403, 'not even with Rozh\u2019s PIN');
  assert.equal(deletes().length, 0);
  assert.equal(calls.some(c => c.name === 'app_internal_check_account_pin'), false, 'and no PIN is checked for him');
  reset(); reservation = null; tables.app_orders = [{ id: 'old', created_by: 'rozha', created_at: old }];
  assert.equal((await call('orders/old', { pin: '482916' }, 'DELETE')).status, 429, 'after too many wrong PINs deleting waits too');
  assert.equal(deletes().length, 0);

  // Admin -> PINs: Rozh's current PIN first (a wrong one counts as a failed sign-in), no weak PINs.
  reset();
  assert.equal((await call('admin/pin',{account:'yunis',currentPin:'000000',newPin:'591837'},'PUT')).status,403,'a wrong current PIN changes nothing');
  assert.equal(calls.some(c=>c.name==='app_internal_set_pin'),false);
  assert.equal(tables.app_login_attempts.every(row=>!row.succeeded),true,'and counts as a failed sign-in');
  reset();
  assert.equal((await call('admin/pin',{account:'yunis',currentPin:'482916',newPin:'123456'},'PUT')).status,400,'a weak PIN is refused');
  assert.equal(calls.some(c=>c.name==='app_internal_reserve_login'),false,'before any PIN is checked');
  reset();
  assert.equal((await call('admin/pin',{account:'staff',currentPin:'482916',newPin:'591837'},'PUT')).status,400);
  reset(); reservation = null;
  assert.equal((await call('admin/pin',{account:'yunis',currentPin:'482916',newPin:'591837'},'PUT')).status,429,'the sign-in limits apply');
  reset();
  assert.equal((await call('admin/pin',{account:'yunis',currentPin:'482916',newPin:'591837'},'PUT')).status,200);
  assert.deepEqual(calls.find(c=>c.name==='app_internal_set_pin').args,{p_account:'yunis',p_pin:'591837',p_keep_session:'session'},'this session stays signed in');
  assert.equal(calls.find(c=>c.name==='app_internal_check_account_pin').args.p_account,'rozha','the current PIN checked is always Rozh\'s');
  assert.equal(calls.some(c=>c.table==='app_audit_events' && c.action==='insert'),false,'the PIN function records its audit event atomically');
  reset(); pinResult='forbidden';
  assert.equal((await call('admin/pin',{account:'yunis',currentPin:'482916',newPin:'591837'},'PUT')).status,403,'a session revoked before the commit cannot change a PIN');
  reset(); pinResult = 'duplicate';
  assert.equal((await (await call('admin/pin',{account:'rozha',currentPin:'482916',newPin:'591837'},'PUT')).json()).error,'duplicate_pin');
  // Profile -> my own password: a new PIN that is someone else's (or the recovery code) only says to
  // pick another one, and that try stays a failed sign-in, so it can't be used to search for a PIN.
  reset(); ownPinResult = 'duplicate';
  {
    const r = await call('me/pin',{currentPin:'482916',newPin:'591837'},'PUT');
    assert.equal(r.status,400);
    assert.deepEqual(await r.json(),{error:'duplicate_pin'},'the answer does not say whose PIN it is');
    assert.equal(tables.app_login_attempts.length>0 && tables.app_login_attempts.every(row=>!row.succeeded),true,'a PIN clash counts as a failed sign-in');
  }
  reset(); ownPinResult = 'duplicate'; reservation = null;
  assert.equal((await call('me/pin',{currentPin:'482916',newPin:'591837'},'PUT')).status,429,'after too many tries the PIN change waits too');
  assert.equal(calls.some(c=>c.name==='app_internal_set_own_pin'),false,'and no PIN is checked');
  reset();
  assert.equal((await call('me/pin',{currentPin:'000000',newPin:'591837'},'PUT')).status,403,'a wrong current PIN');
  assert.equal(tables.app_login_attempts.every(row=>!row.succeeded),true,'counts as a failed sign-in');
  reset(); ownPinResult = 'same';
  assert.equal((await (await call('me/pin',{currentPin:'482916',newPin:'591837'},'PUT')).json()).error,'same_pin');
  assert.equal(tables.app_login_attempts.every(row=>row.succeeded),true,'the same PIN again is not a failed try');
  reset();
  assert.equal((await call('me/pin',{currentPin:'482916',newPin:'591837'},'PUT')).status,200);
  assert.equal(tables.app_login_attempts.every(row=>row.succeeded),true,'a good change clears its try');
  assert.deepEqual(calls.find(c=>c.name==='app_internal_set_own_pin').args,{p_account:'rozha',p_current:'482916',p_new:'591837',p_session:'session'});
  // Transfers and voice messages are gone.
  reset();
  for(const [path,method] of [['stock-items','GET'],['stock-items','PUT'],['stock/read','POST'],['assistant/transcribe','POST'],['orders/read-list','POST']])assert.equal((await call(path,method==='GET'?null:{},method)).status,404,`${path} is gone`);

  // Retired sign-in and personalization endpoints are no longer reachable.
  reset();
  for(const path of ['passkey/register-options','passkey/register','passkey'])assert.equal((await call(path,{})).status,404);
  for(const path of ['passkey/login-options','passkey/login'])assert.equal((await call(path,{},'POST',false)).status,401);
  for(const path of ['me/theme','me/tabs'])assert.equal((await call(path,{},'PUT')).status,404);
  // Kitchen notes, repeat orders and the secret code are gone too.
  for(const [path,method] of [['notes','GET'],['notes','POST'],['notes/1/read','POST'],['repeat-orders','GET'],['repeat-orders','POST'],['assistant/status','GET'],['assistant/setup-status','GET'],['assistant/groq-key','PUT'],['admin/ai/key','PUT'],['admin/ai/key','DELETE']])assert.equal((await call(path,method==='GET'?null:{},method)).status,404,`${path} is retired`);
  // F15: a usage batch goes to the database with its id; a database problem is a 503 (the phone keeps the batch).
  reset();
  assert.equal((await call('devices/me', { seconds: 60, batch: '11111111-1111-4111-8111-111111111111' })).status, 200);
  assert.equal(calls.find(c => c.name === 'app_internal_add_usage').args.p_batch, '11111111-1111-4111-8111-111111111111');
  reset(); errors.set('app_internal_add_usage', true);
  assert.equal((await call('devices/me', { seconds: 60, batch: '11111111-1111-4111-8111-111111111111' })).status, 503, 'the phone sends the batch again later');
  // F17: problem reports never keep PINs, tokens, keys, long numbers or web address details.
  reset();
  assert.equal((await call('problems', { reports: [{ fingerprint: 'a'.repeat(16), kind: 'console', message: 'login 482916 failed token=abcdefghijklmnopqrstuvwxyz0123456789 sk-ant-api03-SECRETSECRET https://x.test/a?pin=482916 call 0750 969 2627', stack: 'Bearer abc.def.ghi' }] })).status, 200);
  const stored = calls.find(c => c.name === 'app_internal_report_problems').args.p_reports[0];
  assert.doesNotMatch(JSON.stringify(stored), /482916|abcdefghijklmnop|SECRETSECRET|pin=|969 2627|abc\.def/, 'nothing sensitive is kept');
  assert.match(stored.message, /\[pin\].*\[token\]|\[token\].*\[pin\]/);
  // F28: a device only shows "signed in" while one of its sessions still works.
  reset();
  tables.app_devices = [{ id: 'device-1', account: 'rozha', logged_in: true }, { id: 'device-2', account: 'yunis', logged_in: true }];
  const devices = await (await call('devices', null, 'GET')).json();
  assert.deepEqual(devices.map(d => [d.id, d.loggedIn]), [['device-1', true], ['device-2', false]], 'an expired phone is not shown as signed in');
  // F27: saved Rico chats last 90 days; an older one can't be opened even by its id.
  reset();
  tables.app_rico_chats = [{ id: '33333333-3333-4333-8333-333333333333', account: 'rozha', title: 'old', messages: [], created_at: '2026-01-01T00:00:00Z', updated_at: new Date(Date.now() - 91 * 86400000).toISOString() },
    { id: '44444444-4444-4444-8444-444444444444', account: 'rozha', title: 'new', messages: [], created_at: new Date().toISOString(), updated_at: new Date().toISOString() }];
  assert.equal((await call('rico-chats/33333333-3333-4333-8333-333333333333', null, 'GET')).status, 404);
  assert.equal((await call('rico-chats/44444444-4444-4444-8444-444444444444', null, 'GET')).status, 200);

  // Shared chat history must still honor Stock access for the new sensitive results.
  const priceAnswer = { role:'assistant', text:'Synthetic Item A is missing a price.', proposals:[
    { kind:'stock_list', mode:'missing_price', rows:[{item:'Synthetic Item A'}] },
    { kind:'open', screen:'settings' },
  ] };
  tables.app_rico_chats[1].messages = [{ role:'user',text:'Which items have no price yet?' },priceAnswer];
  const readPriceChat = async () => (await (await call('rico-chats/44444444-4444-4444-8444-444444444444', null, 'GET')).json()).messages;
  assert.deepEqual((await readPriceChat())[1],priceAnswer);
  tables.app_sessions[0].account='yunis'; tables.app_devices[0].account='yunis';tables.app_sessions[0].app_accounts={roles:['assistant']};
  const redactedPriceAnswer = (await readPriceChat())[1];
  assert.doesNotMatch(JSON.stringify(redactedPriceAnswer),/Synthetic Item/);
  assert.deepEqual(redactedPriceAnswer.proposals,[{kind:'open',screen:'settings'}]);
  tables.app_sessions[0].app_accounts.roles=['assistant','receipts'];
  assert.deepEqual((await readPriceChat())[1],priceAnswer);
  tables.app_sessions[0].account='rozha'; tables.app_devices[0].account='rozha';

  // An imported USD invoice may already be stored in IQD; value stock from the latest real invoice.
  reset();
  tables.app_rr_catalog = [{id:true, updated_at:new Date().toISOString(), data:{titems:[
    {name:'Cups',base:'piece',buy:{name:'carton',factor:20},stock:{'Main Storage':30}},
  ]}}];
  tables.app_rr_invoices = [
    {entry_date:'2026-11-24',currency:'IQD',total:16000,lines:[{item:'Cups',unit:'carton',qty:1,unit_cost:16000}]},
    {entry_date:'2026-11-25',supplier_name:'Produce',currency:'USD',rate:1500,total:30000,lines:[{item:'Cups',unit:'carton',qty:1,unit_cost:30000}]},
  ];
  const stockReply = await call('stock', null, 'GET');
  assert.equal(stockReply.status, 200);
  const freshStock = (await stockReply.json()).items[0];
  assert.equal(freshStock.price.perBase, 1500, 'newer price in IQD is not converted twice');
  assert.equal(freshStock.price.day, '2026-11-25');
  assert.equal(freshStock.price.supplier, 'Produce');
  tables.app_rr_catalog[0].data.suppliers = ['Produce', 'Other'];
  tables.app_rr_receipts = [{status:'saved', supplier:'Local Dairy', lines:[{item:'Milk'}]}];
  const supplierReply = await call('transfers/suppliers', null, 'GET');
  assert.equal(supplierReply.status, 200);
  assert.deepEqual((await supplierReply.json()).suppliers, [
    {name:'Produce',items:['Cups']}, {name:'Other',items:[]}, {name:'Local Dairy',items:['Milk']},
  ]);
  // Lists the app already has (its tags still match) are left out: a few bytes instead of the whole list.
  tables.app_rr_versions = [{kind:'receipts',n:3},{kind:'transfers',n:5},{kind:'catalog',n:7}];
  tables.app_rr_receipts = []; tables.app_rr_transfers = [];
  const listCtx = {db,account:'rozha',json:(v,status)=>Response.json(v,{status}),fail:(error,status)=>Response.json({error},{status})};
  for(const [kind, route] of [['receipts', receiptsRoute], ['transfers', transfersRoute]]){
    const get = q=>route({...listCtx, q:new URLSearchParams(q)}, 'GET', kind, {}).then(r=>r.json());
    const whole = await get('');
    assert.ok(whole.tags && Array.isArray(whole[kind]) && whole.catalog, kind+': the whole answer with its tags');
    const ask = {list:whole.tags.list, cat:whole.tags.cat};
    const same = await get(ask);
    assert.equal(same[kind], undefined, kind+': an unchanged list is left out');
    assert.equal(same.catalog, undefined, kind+': unchanged Ricotta Restaurant lists are left out');
    assert.ok('catalogAt' in same && same.helper !== undefined, kind+': the small parts still come');
    tables.app_rr_versions.find(v=>v.kind===kind).n++;
    const moved = await get(ask);
    assert.ok(Array.isArray(moved[kind]) && moved.catalog === undefined, kind+': only the changed list comes again');
    const other = await route({...listCtx, account:'yunis', q:new URLSearchParams({list:moved.tags.list, cat:moved.tags.cat})}, 'GET', kind, {}).then(r=>r.json());
    assert.ok(Array.isArray(other[kind]), kind+': another account (its own drafts) never uses these tags');
  }
  delete tables.app_rr_versions;
  reset();
  const receiptId = '8f9a713e-183c-470b-9e55-8ba6e7ed1ecc';
  const wasSent = new Date(Date.now()-60000).toISOString();
  const oldPhoto = {kind:'before', at:new Date(Date.now()-30000).toISOString()};
  const draft = {id:receiptId, status:'review', created_by:'rozha', supplier:'Test supplier', invoice:'18',
    zone:'Main Storage', currency:'IQD', lines:[{item:'Cups',unit:'piece',qty:2,cost:100}],
    sent_at:wasSent, approved_at:wasSent, photos:[], version:3};
  tables.app_rr_receipts=[draft, {...draft,id:'earlier',status:'cancelled',photos:[oldPhoto]}];
  tables.app_rr_catalog=[{id:true,data:{items:[{name:'Cups',base:'piece'}],suppliers:['Test supplier'],zones:['Main Storage']}}];
  const receiptCtx = {db,account:'rozha',json:(v,status)=>Response.json(v,{status}),fail:(error,status)=>Response.json({error},{status})};
  const receiptRequest = (action,body)=>receiptsRoute(receiptCtx,'POST',`receipts/${receiptId}/${action}`,body);
  assert.equal((await receiptRequest('send',{retry:true,version:2})).status,409);
  const requeued = await (await receiptRequest('send',{retry:true,version:3,confirm:[]})).json();
  assert.equal(requeued.id,receiptId);
  assert.equal(requeued.status,'queued');
  assert.equal(requeued.retry,true);
  assert.equal(requeued.previousDraftPhoto,true);
  assert.equal(requeued.approvedAt,null);
  assert.deepEqual(requeued.lines,draft.lines);
  assert.deepEqual(requeued.photos,[]);
  draft.status='filling';
  const helperReport=(status)=>helperRoute(receiptCtx,'POST',`helper/receipts/${receiptId}/report`,{status});
  assert.equal((await helperReport('review')).status,409,'old picture cannot advance a retry to review');
  draft.photos.push({kind:'before',at:new Date().toISOString()});
  const rechecked = await (await helperReport('review')).json();
  assert.equal(rechecked.photos.length,1,'only the new photo is shown to approve');
  assert.equal((await receiptRequest('approve',{version:3})).status,409,'approval of the old version is refused');
  assert.equal((await receiptRequest('approve',{version:rechecked.version})).status,200);
  // Safety rules on the server. A person approves the version and the photo they saw; Save is pressed
  // once per send and only after a person approved; "saved" only after Save was pressed.
  {
    const id = '1f9a713e-183c-470b-9e55-8ba6e7ed1e01', sentAt = new Date(Date.now()-60000).toISOString();
    const row = {id, status:'review', created_by:'rozha', supplier:'Test supplier', invoice:'19', zone:'Main Storage', currency:'IQD',
      lines:[{item:'Cups',unit:'piece',qty:2,cost:100}], sent_at:sentAt, photos:[], log:[], version:5};
    tables.app_rr_receipts.push(row);
    const ask = (action, body, account='rozha')=>receiptsRoute({...receiptCtx, account}, 'POST', `receipts/${id}/${action}`, body);
    const report = body=>helperRoute(receiptCtx,'POST',`helper/receipts/${id}/report`,body);
    const error = async res=>(await res.json()).error;
    assert.equal(await error(await ask('approve',{})),'changed_elsewhere','no approval without the version that was seen');
    assert.equal(await error(await ask('approve',{version:5})),'no_photo','no approval without a photo of this send');
    row.photos=[{kind:'before',at:new Date(Date.now()-120000).toISOString()}];
    assert.equal(await error(await ask('approve',{version:5})),'no_photo','a photo from an earlier send does not count');
    row.photos=[{kind:'before',at:new Date().toISOString()}];
    assert.equal(await error(await ask('approve',{version:5},'ahmad')),'forbidden','only a person with Receipts approves');
    assert.equal((await report({pressed:true})).status,409,'Save is never pressed while waiting for approval');
    assert.equal((await report({status:'approved'})).status,409,'Rico can never approve');
    assert.equal((await ask('approve',{version:5})).status,200);
    assert.equal(row.approved_by,'rozha');
    row.status='saving';
    assert.equal((await report({status:'saved'})).status,409,'never saved before Save was pressed');
    assert.equal((await report({pressed:true})).status,200);
    const pressedAt=row.pressed_at; assert.ok(pressedAt);
    const again=await report({pressed:true});
    assert.equal(again.status,409); assert.equal(await error(again),'already_pressed','Save is pressed once per send');
    // Stopped after pressing: a retry keeps when Save was pressed, so Rico checks Ricotta Restaurant first.
    row.status='problem';
    assert.equal(await error(await ask('send',{retry:true,version:row.version,confirm:[]})),'needs_confirmation','the person confirms Save was pressed');
    const resent=await (await ask('send',{retry:true,version:row.version,confirm:['pressed']})).json();
    assert.equal(resent.status,'queued'); assert.equal(resent.pressedAt,null); assert.equal(resent.priorPressedAt,pressedAt);
    assert.equal(resent.approvedBy,null,'a resend always needs a new approval');
    tables.app_rr_receipts=tables.app_rr_receipts.filter(r=>r.id!==id);
  }
  // Transfers: the on/off approval setting ("Move without asking again") is respected exactly.
  {
    const tid='2f9a713e-183c-470b-9e55-8ba6e7ed1e02';
    tables.app_accounts=[{id:'rozha',name:'Rozh',settings:{tfAuto:false}}];
    tables.app_rr_catalog=[{id:true,data:{zones:['Main Storage','Minibar'],items:[{name:'Cups',base:'piece'}],suppliers:['S'],titems:[{name:'Cups',base:'piece',stock:{'Main Storage':50}}]}}];
    const row={id:tid,status:'draft',created_by:'rozha',from_zone:'Main Storage',to_zone:'Minibar',yesterday:false,lines:[{item:'Cups',unit:'piece',qty:2}],photos:[],log:[],version:1};
    tables.app_rr_transfers=[row];
    const tctx={...receiptCtx};
    const tsend=body=>transfersRoute(tctx,'POST',`transfers/${tid}/send`,body);
    const treport=body=>helperRoute(receiptCtx,'POST',`helper/transfers/${tid}/report`,body);
    const changed=await tsend({confirm:[],auto:true});
    assert.equal(changed.status,409); assert.deepEqual(await changed.json(),{error:'approval_setting_changed',auto:false},'never moves without approval the sender did not expect');
    const sent=await (await tsend({confirm:[],auto:false})).json();
    assert.equal(sent.status,'queued'); assert.equal(sent.auto,false); assert.equal(sent.approvedBy,null,'setting off: a person approves the photo');
    row.status='filling';
    assert.equal((await treport({status:'moving'})).status,409,'setting off: Rico can not move it before approval');
    // Setting on: sending is the approval, but only while it stays on.
    Object.assign(row,{status:'draft',approved_by:null,approved_at:null,auto:false,version:row.version});
    tables.app_accounts[0].settings.tfAuto=true;
    const auto=await (await tsend({confirm:[],auto:true})).json();
    assert.equal(auto.auto,true); assert.equal(auto.approvedBy,'rozha');
    row.status='filling'; row.photos=[{kind:'before',at:new Date(Date.now()+1000).toISOString()}];
    tables.app_accounts[0].settings.tfAuto=false;
    const waits=await (await treport({status:'moving'})).json();
    assert.equal(waits.status,'review','turned off after sending: it waits for approval'); assert.equal(waits.approvedBy,null); assert.equal(waits.auto,false);
    assert.equal(await (await transfersRoute(tctx,'POST',`transfers/${tid}/approve`,{})).json().then(x=>x.error),'changed_elsewhere','approval names the version seen');
    assert.equal((await transfersRoute(tctx,'POST',`transfers/${tid}/approve`,{version:row.version})).status,200);
    row.status='moving';
    assert.equal((await treport({status:'moved'})).status,409,'never moved before Move it was pressed');
    assert.equal((await treport({pressed:true})).status,200);
    assert.equal((await treport({pressed:true})).status,409,'Move it is pressed once');
    assert.equal((await treport({status:'moved',result:{checked:true,extra:'x'}})).status,200);
    assert.deepEqual(row.result,{checked:true,note:null});
    // After a Retry, only the photo of this send is shown to approve: an older one never is.
    Object.assign(row,{status:'review',created_at:new Date().toISOString(),sent_at:'2026-11-30T10:00:00.000Z',photos:[{kind:'before',path:'old.jpg',at:'2026-11-30T09:00:00.000Z'},{kind:'before',path:'new.jpg',at:'2026-11-30T10:01:00.000Z'}]});
    const listed=await (await transfersRoute(tctx,'GET','transfers',{})).json();
    assert.deepEqual(listed.transfers.find(x=>x.id===tid).photos.map(p=>p.at),['2026-11-30T10:01:00.000Z'],'a photo from an earlier send is not shown');
    // A transfer sent in the meantime is never deleted as a draft.
    const del=await transfersRoute(tctx,'DELETE',`transfers/${tid}`,{});
    assert.equal(del.status,409); assert.ok(tables.app_rr_transfers.some(x=>x.id===tid),'a sent transfer stays');
  }
  reset();
  const secret = 'local-test-screen-capability-secret';
  environment.RICO_HELPER_TOKEN = secret;
  const { ticket, expires } = await (await call('rico/watch', {})).json();
  assert.ok(await verifyWatchTicket(secret, ticket));
  assert.equal(await verifyWatchTicket(secret, ticket, expires), false);
  let mode = await helperRoute({db,json:v=>Response.json(v),fail:(_,status)=>new Response(null,{status})},'GET','helper/view-mode',{});
  assert.equal((await mode.json()).inline,true);
  assert.equal((await call('settings',{key:'ricoInlineWindow',value:false},'PUT')).status,200);
  mode = await helperRoute({db,json:v=>Response.json(v),fail:(_,status)=>new Response(null,{status})},'GET','helper/view-mode',{});
  assert.equal((await mode.json()).inline,false);
  tables.app_sessions[0].account='yunis'; tables.app_devices[0].account='yunis';
  assert.equal((await call('rico/watch',{})).status,403);
  assert.equal((await call('settings',{key:'ricoInlineWindow',value:true},'PUT')).status,403);
  delete environment.RICO_HELPER_TOKEN;
  // F06: an edit that names its fields sends only those to the database; anything else is refused.
  reset();
  assert.equal((await call('items/tomato', { name: 'Cherry tomatoes', note: 'stale note', only: ['name'] }, 'PUT')).status, 200);
  assert.deepEqual(Object.keys(calls.find(c => c.name === 'app_internal_catalog_change').args.p_row).sort(), ['id', 'name', 'partial', 'updated_at'], 'the stale note is not sent');
  reset();
  assert.equal((await call('items/tomato', { supplierId: 'supplier', sortOrder: null, only: ['supplierId'] }, 'PUT')).status, 200);
  assert.deepEqual(Object.keys(calls.find(c => c.name === 'app_internal_catalog_change').args.p_row).sort(), ['id', 'partial', 'sort_order', 'supplier_id', 'updated_at']);
  reset();
  assert.equal((await call('suppliers/supplier', { phone: '0750 111 2222', only: ['phone'] }, 'PUT')).status, 200);
  assert.deepEqual(Object.keys(calls.find(c => c.name === 'app_internal_catalog_change').args.p_row).sort(), ['id', 'partial', 'phone', 'updated_at']);
  reset();
  assert.equal((await call('items/tomato', { name: '', only: ['name'] }, 'PUT')).status, 400, 'a blank name is still refused');
  const gone = await call('items/deleted-elsewhere', { note: 'x', only: ['note'] }, 'PUT');
  assert.equal(gone.status, 409, 'an edit of something deleted on another phone is refused');
  assert.equal((await gone.json()).error, 'gone');
  // Bootstrap reads the same 60 days of orders the database keeps.
  reset();
  const oldOrder = new Date(Date.now() - 45 * 86400000).toISOString(), tooOld = new Date(Date.now() - 61 * 86400000).toISOString();
  tables.app_orders = [{ id: 'o-45', status: 'sent', created_at: oldOrder, sent_at: oldOrder, sent_by: 'rozha' }, { id: 'o-61', status: 'sent', created_at: tooOld, sent_at: tooOld, sent_by: 'rozha' }];
  tables.app_order_lines = [];
  const sixtyDays = await call('bootstrap', null, 'GET');
  assert.equal(sixtyDays.status, 200);
  assert.deepEqual((await sixtyDays.json()).history.map(h => h.id).sort(), ['o-45', 'o-61'], 'History shows everything still kept: the wipe day decides what goes');
  // Rico's rules, restoring, AI switches: who may do what.
  reset();
  tables.app_rico_rules = [];
  assert.equal((await call('rico-rules', { rule: 'Never order fish on Friday' })).status, 200);
  assert.equal(tables.app_rico_rules[0].rule, 'Never order fish on Friday');
  assert.equal((await call('rico-rules', { rule: ' ' })).status, 400, 'an empty rule is refused');
  assert.deepEqual((await (await call('rico-rules', null, 'GET')).json()).map(r => r.rule), ['Never order fish on Friday']);
  assert.equal((await call('rico-rules', { rule: 'Never order fish on Friday.' })).status, 200, 'the same words again');
  assert.equal(tables.app_rico_rules.length, 1, 'are not saved twice');
  assert.equal((await call('rico-rules', { rule: 'My PIN is 111111' })).status, 422, 'a PIN is never kept');
  assert.equal(tables.app_rico_rules[0].source, 'taught');
  // Rico's routines: checked, each person's own, and no kind that sends anything.
  tables.app_rico_routines = [];
  assert.equal((await call('rico-routines', { kind: 'remind', text: 'Do the transfers', time: '09:00' })).status, 200);
  assert.equal(tables.app_rico_routines[0].account, 'rozha');
  assert.deepEqual(tables.app_rico_routines[0].days, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal((await call('rico-routines', { kind: 'remind', text: 'Do the transfers.', time: '09:00' })).status, 200);
  assert.equal(tables.app_rico_routines.length, 1, 'the same routine twice is kept once');
  for (const bad of [{ kind: 'remind', text: 'x', time: '9am' }, { kind: 'send_order', text: 'x', time: '09:00' }, { kind: 'prepare_order', text: 'x', time: '07:00', supplierIds: [] }, { kind: 'prepare_order', text: 'x', time: '07:00', supplierIds: ['nope'] }])
    assert.equal((await call('rico-routines', bad)).status, 400, 'refused: ' + JSON.stringify(bad));
  assert.equal((await call('rico-routines', { kind: 'prepare_order', text: 'Veg order', time: '07:00', supplierIds: ['supplier'] })).status, 200);
  tables.app_rico_routines[0].id = '00000000-0000-4000-8000-000000000001';
  assert.equal((await call('rico-routines/00000000-0000-4000-8000-000000000001', { enabled: false }, 'PUT')).status, 200);
  assert.equal(tables.app_rico_routines[0].enabled, false, 'switched off');
  const schedulePath = 'rico-routines/' + tables.app_rico_routines[0].id;
  const editSchedule = {text:'Check cold storage',time:'22:15',days:[1,4]};
  assert.equal((await call(schedulePath, editSchedule, 'PUT')).status, 200, 'edit the real saved task');
  assert.deepEqual(tables.app_rico_routines[0].days, [1,4]);
  assert.equal(tables.app_rico_routines[0].time, '22:15');
  assert.equal(tables.app_rico_routines[0].enabled, false, 'editing a paused task does not turn it on');
  assert.equal((await call(schedulePath, {...editSchedule,time:'25:15'}, 'PUT')).status, 400);

  tables.app_sessions[0].account = 'yunis'; tables.app_devices[0].account = 'yunis'; tables.app_sessions[0].app_accounts = { roles: ['send', 'assistant'] };
  assert.deepEqual(await (await call('rico-routines', null, 'GET')).json(), [], 'Yunis sees only his own');
  assert.equal((await call(schedulePath, editSchedule, 'PUT')).status, 404, 'Yunis cannot edit another account’s task');
  assert.equal((await call('rico-routines/00000000-0000-4000-8000-000000000001', {}, 'DELETE')).status, 404, 'and cannot delete Rozh\'s');
  assert.equal((await call('rico-routines', { kind: 'prepare_order', text: 'x', time: '07:00', supplierIds: ['supplier'] })).status, 403, 'preparing orders needs History');
  tables.app_sessions[0].account = 'rozha'; tables.app_devices[0].account = 'rozha'; delete tables.app_sessions[0].app_accounts;
  assert.equal((await call('admin/backups/restore', { day: 'yesterday', pin: '123456' })).status, 400);
  reset(); tables.app_sessions[0].account = 'yunis'; tables.app_devices[0].account = 'yunis'; tables.app_sessions[0].app_accounts = { roles: ['send', 'history'] };
  assert.equal((await call('admin/ai/groq', { enabled: false }, 'PUT')).status, 403, 'only Rozh switches an AI');
  assert.equal((await call('admin/backups', null, 'GET')).status, 403, 'backups are Rozh\'s');
  assert.equal((await call('admin/backups/restore', { day: '2026-11-01', pin: '123456' })).status, 403);
  // Rico's cheer goes only to someone who has Rico.
  for (const [roles, cheers] of [[['send', 'history'], 0], [['send', 'history', 'assistant'], 1]]) {
    reset(); saved = true;
    tables.app_sessions[0].account = 'yunis'; tables.app_devices[0].account = 'yunis'; tables.app_sessions[0].app_accounts = { roles };
    assert.equal((await call('orders', { id: 'order-cheer', date: new Date().toISOString(), entries: [{ supplierId: 'supplier', items: [{ itemId: 'tomato', name: 'Tomatoes', unit: 'kg', qty: 5 }] }] })).status, 200);
    assert.equal(tables.app_rico_inbox.filter(r => r.account === 'yunis').length, cheers, roles.join() + ': Rico cheer');
  }
  reset();
  assert.equal((await call('items/tomato', { created_at: 'x', only: ['created_at'] }, 'PUT')).status, 400, 'unknown fields are refused');
  // F01: History and Record follow the roles everywhere, the start-up data too. Without History the phone gets
  // only today's orders and their suppliers (for "sent today"), with no items, amounts or earlier days.
  const staff = roles => { reset(); tables.app_sessions[0].account = 'yunis'; tables.app_devices[0].account = 'yunis'; tables.app_sessions[0].app_accounts = { roles }; };
  const seedOrders = () => {
    const now = new Date(), yesterday = new Date(Date.now() - 86400000);
    tables.app_orders = [{ id: 'o-today', status: 'sent', created_at: now.toISOString(), sent_at: now.toISOString(), sent_by: 'rozha' },
      ...(yesterday.toISOString() >= monthStart() ? [{ id: 'o-before', status: 'sent', created_at: yesterday.toISOString(), sent_at: yesterday.toISOString(), sent_by: 'rozha' }] : [])];
    tables.app_order_lines = [{ id: 1, order_id: 'o-today', supplier_id: 'supplier', supplier_name: 'Supplier', item_id: 'tomato', item_name: 'Tomatoes', unit_id: 'kg', qty: 5 },
      { id: 2, order_id: 'o-before', supplier_id: 'supplier', supplier_name: 'Supplier', item_id: 'tomato', item_name: 'Tomatoes', unit_id: 'kg', qty: 9 }];
    tables.app_month_summaries = [{ month: '2026-09', data: { orders: 41 } }];
  };
  staff([]); seedOrders();
  const staffBoot = await call('bootstrap', null, 'GET'); assert.equal(staffBoot.status, 200);
  let bootData = await staffBoot.json();
  assert.deepEqual(bootData.history.map(h => h.id), ['o-today'], 'no earlier days without History');
  assert.deepEqual(bootData.history[0].entries, [{ supplierId: 'supplier', supplierName: 'Supplier', items: [] }], 'only which supplier was sent today');
  assert.equal(calls.find(c => c.table === 'app_order_lines')?.columns, 'order_id,supplier_id,supplier_name', 'staff bootstrap skips database reads of restricted item details');
  assert.deepEqual(bootData.months, [], 'no past months without History');
  assert.equal(calls.some(c => c.table === 'app_month_summaries'), false);
  assert.equal((await call('months', null, 'GET')).status, 403);
  staff(['history']); seedOrders();
  bootData = await (await call('bootstrap', null, 'GET')).json();
  assert.equal(bootData.history.length, tables.app_orders.length, 'History shows every order this month');
  assert.equal(bootData.history[0].entries[0].items.length, 1);
  assert.equal(bootData.months.length, 1);
  // F05: a session check that cannot run is a 503 (the phone keeps its session); a bad session is a 401.
  reset(); errors.set('app_sessions:read', true);
  assert.equal((await call('bootstrap', null, 'GET')).status, 503, 'a database hiccup does not sign anyone out');
  reset(); errors.set('app_devices:read', true);
  assert.equal((await call('bootstrap', null, 'GET')).status, 503);
  reset(); tables.app_devices[0].account = 'yunis';
  const staleSeen = new Date(Date.now() - 600_000).toISOString();
  tables.app_sessions[0].last_seen_at = staleSeen;
  const originalExpiry = tables.app_sessions[0].expires_at;
  assert.equal((await call('bootstrap', null, 'GET')).status, 401, 'a device of another account is refused');
  assert.equal(tables.app_sessions[0].expires_at, originalExpiry, 'wrong-device sessions never extend their expiry');
  reset(); tables.app_sessions[0].last_seen_at = staleSeen;
  assert.equal((await call('bootstrap', null, 'GET')).status, 200, 'active sessions renew normally');
  assert.ok(Date.parse(tables.app_sessions[0].expires_at) > Date.now() + 29 * 86_400_000);
  reset(); tables.app_sessions[0].last_seen_at = staleSeen; errors.set('app_sessions:update', true);
  assert.equal((await call('bootstrap', null, 'GET')).status, 503, 'unavailable renewal does not sign anyone out');
  reset(); tables.app_sessions[0].revoked_at = new Date().toISOString();
  assert.equal((await call('bootstrap', null, 'GET')).status, 401);
  reset(); tables.app_sessions[0].expires_at = new Date(Date.now() - 1000).toISOString();
  assert.equal((await call('bootstrap', null, 'GET')).status, 401);
  for(const path of ['recovery/name','recovery/verify','recovery/save'])assert.equal((await call(path,{},'POST',false)).status,401,`${path} is retired`);
  // Live changes: the counters right away, an answer as soon as one moves, and only kinds and counters.
  reset();tables.app_signals=[{kind:'data',n:7,at:'x'},{kind:'devices',n:9,at:'x'},{kind:'secret',n:99}];
  const now=await (await call('signals?since=-1&wait=0',null,'GET')).json();
  assert.deepEqual(now,{n:9,kinds:{data:7,devices:9}},'kinds and counters only, unknown kinds ignored');
  let started=Date.now();
  setTimeout(()=>{tables.app_signals[0].n=10;},300);
  assert.deepEqual(await (await call('signals?since=9&wait=5',null,'GET')).json(),{n:10,kinds:{data:10,devices:9}},'a change ends the wait');
  assert.ok(Date.now()-started<2600,'within about a second');
  started=Date.now();
  assert.equal((await (await call('signals?since=10&wait=1',null,'GET')).json()).n,10,'nothing new: the same counter');
  assert.ok(Date.now()-started>=900,'after waiting');
  for(const bad of ['since=x','since=-2','since=1.5','since=1&wait=-1'])assert.equal((await call('signals?'+bad,null,'GET')).status,400,bad);
  assert.equal((await call('signals?since=1',null,'GET',false)).status,401,'a session is needed');
  tables.app_sessions[0].account='yunis';tables.app_devices[0].account='yunis';
  assert.equal((await call('signals?since=-1&wait=0',null,'GET')).status,200,'Yunis waits too');
  errors.set('app_signals:read',true);assert.equal((await call('signals?since=-1&wait=0',null,'GET')).status,500);

  reset();tables.app_sessions[0].account='ahmad';tables.app_devices[0].account='ahmad';tables.app_sessions[0].app_accounts={roles:[]};tables.app_accounts=[{id:'ahmad',name:'Ahmad',roles:[],settings:{}}];
  const ahmadBoot=await call('bootstrap',null,'GET');assert.equal(ahmadBoot.status,200);const ab=await ahmadBoot.json();assert.deepEqual(ab.views,['recipes','settings']);assert.deepEqual(ab.items,[]);assert.deepEqual(ab.suppliers,[]);assert.deepEqual(ab.history,[]);
  for(const p of ['admin/roles','draft','orders','items','suppliers','stock','receipts','transfers'])assert.equal((await call(p,null,'GET')).status,403,p+' denied to recipe-only account');
  assert.equal((await call('settings',{key:'soundSent',value:true},'PUT')).status,403);
  assert.equal((await call('settings',{key:'darkMode',value:'on'},'PUT')).status,200);
  tables.app_rr_catalog=[{id:true,data:{titems:[{name:'Eggs',base:'pcs'}]},updated_at:new Date().toISOString()}];
  const cid='00000000-0000-4000-8000-0000000000c1';tables.app_recipe_categories=[{id:cid,name:'Cakes',color:'mint',sort:1}];tables.app_audit_events=[];
  tables.app_recipe_ingredients=[];tables.app_recipes=[];tables.app_units=[{id:'pcs',en:'دانە'}];tables.app_rr_invoices=[];tables.app_items=[];tables.app_rico_inbox=[];tables.app_recipe_photos=[];
  assert.equal((await call('recipes',null,'GET')).status,200);
  // Units only come from Manage, Units: Ahmad can not add one, even with Manage.
  assert.equal((await call('units/u-new',{en:'cup'},'PUT')).status,403,'Ahmad can not create units');
  assert.equal((await call('recipe-ingredients/00000000-0000-4000-8000-000000000012',{name:'Eggs',stock_item:'Eggs',unit:'cup',version:0},'PUT')).status,422,'an unknown unit is refused, never created');
  for(const p of ['admin/roles','rico-routines','rico-chats'])assert.equal((await call(p,null,'GET')).status,403,p+' denied to Ahmad');
  const iid='00000000-0000-4000-8000-000000000010',rid='00000000-0000-4000-8000-000000000011';
  assert.equal((await call('recipe-ingredients/'+iid,{name:'Eggs',stock_item:'Missing',unit:'pcs',version:0},'PUT')).status,422);
  assert.equal((await call('recipe-ingredients/'+iid,{name:'Eggs',stock_item:'Eggs',unit:'pcs',version:0},'PUT')).status,200);
  tables.app_recipe_ingredients[0].version=1;
  const recipe={name:'Cake',archived:false,version:0,data:{status:'ready',lines:[{ingredient:iid,qty:2,unit:'pcs'}],steps:['Mix'],notes:'',category:'Cakes',price:9000,yield:4,yieldUnit:'slices',prep:10,cook:20}};
  assert.equal((await call('recipes/'+rid,recipe,'PUT')).status,200);
  assert.equal(tables.app_recipes[0].category_id,cid,'a category name from an older app finds its row');
  // app_recipes.archived is retired (stage 1): an older app may still send it and is not refused, and the API no longer writes it.
  assert.equal('archived' in tables.app_recipes[0],false,'archived is not written');
  assert.equal((await call('recipes/00000000-0000-4000-8000-000000000019',{...recipe,data:{...recipe.data,category:'Juices'}},'PUT')).status,422,'a category not on the list is refused: only Rico makes them');
  tables.app_recipes[0].version=1;
  assert.equal((await call('recipes/'+rid,{...recipe,version:1,data:{...recipe.data,category:cid}},'PUT')).status,200);
  assert.equal((await call('recipes/'+rid,{...recipe,version:1},'PUT')).status,409,'stale version cannot overwrite');
  assert.equal((await call('recipes/'+rid,{...recipe,version:2,archived:'yes'},'PUT')).status,200,'any archived value from an older app is ignored');
  assert.equal('archived' in tables.app_recipes[0],false);tables.app_recipes[0].version=2;
  assert.equal((await call('recipes/'+rid,{...recipe,version:2,data:{...recipe.data,lines:[{ingredient:iid,qty:-1,unit:'pcs'}]}},'PUT')).status,422);
  // Rico reads the recipe book with the same cost rules and rounding as the app.
  tables.app_rr_invoices=[{entry_date:'2026-11-10',read_at:'2026-11-10T10:00:00Z',invoice_number:'1',supplier_name:'Farm',currency:'IQD',lines:[{item:'Eggs',unit:'pcs',unit_cost:1060}]}];
  const ricoList=await ricoRecipes(db,{});assert.deepEqual(ricoList.recipes.map(r=>[r.name,r.category,r.cost_to_make_iqd,r.menu_price_iqd,r.profit_iqd]),[['Cake','Cakes',2000,9000,7000]],'2 eggs at 1,060 = 2,120, shown as 2,000');
  const ricoRead=await ricoRecipes(db,{action:'read',recipe:'cak'});assert.equal(ricoRead.name,'Cake');assert.equal(ricoRead.exact_cost_iqd,2120);assert.deepEqual(ricoRead.steps,['Mix']);
  assert.equal(ricoRead.ingredients[0].line_cost_iqd,2120);assert.equal(ricoRead.ingredients[0].last_price.supplier,'Farm');assert.deepEqual(ricoRead.ingredients[0].last_price.price_per_unit,['1 piece = 1060 IQD']);
  tables.app_rr_invoices=[];
  const ricoMissing=await ricoRecipes(db,{action:'read',recipe:'Cake'});assert.equal(ricoMissing.cost_to_make_iqd,null);assert.equal(ricoMissing.profit_iqd,null);assert.match(ricoMissing.no_cost_because[0],/Eggs: no price yet/);
  // Rico gives the real reason, not "no price yet", for a stock item gone from Ricotta Restaurant, a deleted item or a bought-in unit.
  {const lines=[{name:'A',status:'gone'},{name:'B',status:'link'},{name:'C',status:'buyUnit'},{name:'D',status:'price'}];
   assert.deepEqual(costWords({complete:false,lines,problems:lines}).no_cost_because.map(s=>s.replace(/^\w: /,'').slice(0,12)),['its stock it','the item was','the unit it ','no price yet']);}
  // Only what the simple form has is kept: old fields (servings, times, draft or ready) are dropped, never required.
  const keptRecipe=tables.app_recipes.find(r=>r.id===rid).data;assert.deepEqual(Object.keys(keptRecipe).sort(),['currency','lines','notes','price','steps'],'the category is a column now');
  assert.equal((await call('recipes/'+rid,{name:'Cake',version:2,data:{category:'',price:9000,lines:[{ingredient:iid,qty:null,unit:'pcs'}],steps:[''],notes:''}},'PUT')).status,200,'no Ready check: a line without its amount yet is fine');
  assert.equal((await call('recipe-ingredients/'+iid,{name:'Eggs',stock_item:'Eggs',unit:'pcs',category:'Dairy',version:1},'PUT')).status,200,'an ingredient keeps its category');
  assert.equal(tables.app_recipe_ingredients[0].category,'Dairy');
  assert.equal((await call('recipe-ingredients/'+iid,{name:'Eggs',stock_item:'Eggs',unit:'pcs',category:'x'.repeat(301),version:2},'PUT')).status,400);
  // Deleting a recipe takes its photos with it (the files in the bucket, then the rows).
  const removed=[];db.storage={from:bucket=>({remove:async paths=>{removed.push(bucket+':'+paths.join(','));return {error:null};}})};
  tables.app_recipe_photos=[{id:'00000000-0000-4000-8000-000000000020',recipe_id:rid,path:rid+'/p.jpg'}];
  const inUse=await call('recipe-ingredients/'+iid,{},'DELETE');assert.equal(inUse.status,409,'an ingredient a recipe uses is not deleted');
  assert.deepEqual((await inUse.json()).recipes,['Cake'],'the answer says which recipes use it');
  // Named categories remain; the old coloring route and assistant action are retired.
  assert.equal((await call('recipe-categories/'+cid,{color:'sky'},'PUT')).status,404);
  const added=await runRecipeCategoryTool(db,'ahmad',{action:'add',name:'Smoothies'});assert.equal(added.added.name,'Smoothies');assert.equal(added.added.color,undefined);
  assert.equal((await runRecipeCategoryTool(db,'ahmad',{action:'add',name:'smoothies'})).error,'exists');
  assert.equal((await runRecipeCategoryTool(db,'ahmad',{action:'set_color',category:'Smoothies',color:'yellow'})).error,'retired');
  assert.equal((await runRecipeCategoryTool(db,'ahmad',{action:'rename',category:'Cakes',new_name:'Cakes and sweets'},()=>{})).renamed.to,'Cakes and sweets');
  tables.app_recipes[0].category_id=cid;
  const ask=await runRecipeCategoryTool(db,'ahmad',{action:'delete',category:'Cakes and sweets'},()=>{});assert.equal(ask.needs_confirmation,true);assert.equal(ask.recipes_in_it,1);assert.equal(tables.app_recipe_categories.length,2,'nothing deleted before a yes');
  assert.equal((await runRecipeCategoryTool(db,'ahmad',{action:'delete',category:'Cakes and sweets',confirmed:true},()=>{})).deleted,'Cakes and sweets');assert.equal(tables.app_recipe_categories.length,1);
  assert.ok(tables.app_audit_events.some(e=>e.entity_type==='recipeCategory'&&e.action==='delete'),'in the Record');
  assert.equal((await call('recipes/'+rid,{},'DELETE')).status,200);
  assert.deepEqual(removed,['recipe-photos:'+rid+'/p.jpg']);assert.equal(tables.app_recipes.length,0);assert.equal(tables.app_recipe_photos.length,0);
  assert.equal((await call('recipes/'+rid,{},'DELETE')).status,404,'deleted once');
  assert.equal((await call('recipe-ingredients/'+iid,{},'DELETE')).status,200,'unused now, so it can go');
  assert.equal((await call('settings',{key:'recipeAlerts',value:false},'PUT')).status,200,'Ahmad can turn recipe alerts off');
  reset();tables.app_sessions[0].account='yunis';tables.app_devices[0].account='yunis';tables.app_sessions[0].app_accounts={roles:[]};assert.equal((await call('recipes',null,'GET')).status,403,'Yunis needs Recipes access');
} finally { console.error = mute; }
console.log('Backend API smoke: PASS (fail-closed login, session persistence, atomic orders, strict quantities, subscription ownership, Admin PIN change, live change signals, locked Transfers, retired endpoints, edits that change only the fields they name, usage batches, redacted problem reports, real signed-in devices, History and Record roles in the start-up data, Rico safety steps (approval by a person on the photo seen, Save and Move it once, retry keeps the earlier press, transfer approval setting respected), 503 when the session check cannot run)');
