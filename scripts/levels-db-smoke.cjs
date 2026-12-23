/* The 2026-12-23 migration on a real Postgres (PGlite): levels, busy days, waste, phone drafts, draft units, the waste role.
   Run: node scripts/levels-db-smoke.cjs */
const fs = require('node:fs'), assert = require('node:assert/strict');
const {PGlite} = require('@electric-sql/pglite'), {pgcrypto} = require('@electric-sql/pglite/contrib/pgcrypto');
(async()=>{
  const db = new PGlite({extensions:{pgcrypto}}), q = async(s, a)=>(await db.query(s, a)).rows, no = (s, re)=>assert.rejects(()=>db.exec(s), re);
  await db.exec('create role anon;create role authenticated;create role service_role;');
  await db.exec(fs.readFileSync('supabase/baseline.sql', 'utf8'));
  for(const f of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
  await db.exec(fs.readFileSync('supabase/migrations/20261223120000_levels_waste.sql', 'utf8'));   // again: no harm
  for(const t of ['app_order_levels', 'app_busy_days', 'app_supplier_minimums', 'app_kitchen_log']) for(const r of ['anon', 'authenticated'])
    assert.equal((await q(`select has_table_privilege('${r}','public.${t}','select,insert,update,delete') as x`))[0].x, false, t + ' is closed to ' + r);
  assert.equal((await q("select has_function_privilege('anon','app_internal_draft_units(text,jsonb,jsonb)','execute') as x"))[0].x, false);
  await db.exec("insert into app_order_levels(item_id,warn,keep,updated_by) values('i1',4,6,'rozha')");
  await no("insert into app_order_levels(item_id,warn,keep,updated_by) values('i2',7,6,'rozha')", /check/);
  await no("insert into app_busy_days(name,from_day,to_day,percent,created_by) values('Eid','2026-12-25','2026-12-20',50,'rozha')", /check/);
  await no("insert into app_kitchen_log(id,kind,account,day,item,qty,unit,base_qty,zone) values(gen_random_uuid(),'waste','rozha','2026-12-23','Milk',1,'L',1,'Main Storage')", /reason/);
  await db.exec("insert into app_kitchen_log(id,kind,account,day,item,qty,unit,base_qty,zone) values(gen_random_uuid(),'meal','rozha','2026-12-23','Milk',1,'L',1,'Main Storage')");
  await db.exec("insert into app_accounts(id,name,pin_hash) values('rozha','Rozh','x') on conflict do nothing");
  // Another phone hears about a changed level, not about the check's own notes.
  const signal = async()=>JSON.stringify(await q('select * from app_signals order by 1'));
  const s0 = await signal(); await db.exec("update app_order_levels set is_out=true where item_id='i1'"); assert.equal(await signal(), s0);
  await db.exec("update app_order_levels set keep=8 where item_id='i1'"); assert.notEqual(await signal(), s0);
  // The unit of a draft line, saved together with the amounts.
  await db.exec("insert into app_units(id,en,ku,ar) values('u1','piece','دانە','قطعة'),('u2','set','سێت','طقم') on conflict do nothing; insert into app_suppliers(id,name) values('sx','X') on conflict do nothing; insert into app_items(id,name,unit_id,supplier_id) values('ix','Cola','u1','sx') on conflict do nothing;");
  const units = async(c, u, who = 'rozha')=>(await q('select app_internal_draft_units($1,$2::jsonb,$3::jsonb) as r', [who, c === null ? null : JSON.stringify(c), JSON.stringify(u)]))[0].r;
  let r = await units([{itemId:'ix', before:0, after:3}], {ix:'u2'});
  assert.deepEqual([r.cart, r.units, r.conflicts], [{ix:3}, {ix:'u2'}, []]);
  const rev = r.revision; r = await units(null, {ix:'u2'}); assert.equal(r.revision, rev, 'the same again changes nothing');
  r = await units([{itemId:'ix', before:9, after:5}], {ix:null}); assert.equal(r.conflicts.length, 1); assert.deepEqual(r.units, {ix:'u2'}, 'a clash changes neither');
  await assert.rejects(()=>units(null, {ix:'nope'}), /Invalid unit/); await assert.rejects(()=>units(null, {}, 'ahmad'), /Invalid account/);
  r = await units([{itemId:'ix', before:3, after:0}], {}); assert.deepEqual([r.cart, r.units], [{}, {}], 'a removed line keeps no unit');
  // Nobody records waste until Rozh gives it.
  await db.exec("insert into app_accounts(id,name,pin_hash,roles) values('yunis','Yunis','x',array['order','waste']) on conflict (id) do update set roles=excluded.roles");
  await no("update app_accounts set roles=array['order','boss'] where id='yunis'", /roles_known/);
  await db.close(); console.log('Levels database PASS: closed tables, checks, signals, draft units with their amounts, the waste role, runs twice');
})().catch(e=>{ console.error(e); process.exitCode = 1; });
