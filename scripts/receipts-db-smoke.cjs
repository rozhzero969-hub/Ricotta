// Receipts in the database: who may read them, Rico taking one at a time, one invoice at a time, clean-up.
const fs=require('fs'),assert=require('assert/strict');
const {PGlite}=require('@electric-sql/pglite');const {pgcrypto}=require('@electric-sql/pglite/contrib/pgcrypto');
const migrations=fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort().map(f=>fs.readFileSync('supabase/migrations/'+f,'utf8'));
(async()=>{
 const db=new PGlite({extensions:{pgcrypto}});
 await db.exec('create role anon; create role authenticated; create role service_role;');
 await db.exec(fs.readFileSync('supabase/baseline.sql','utf8'));
 for(const sql of migrations) await db.exec(sql);
 await db.exec("set time zone 'Asia/Baghdad'");   // the shop's day: GitHub's clock is 3 hours behind it, so this failed after midnight
 const q=async(sql)=> (await db.query(sql)).rows;
 const stable=async()=> (await q('select app_internal_rr_stable_prices() as prices'))[0].prices;
 await db.exec(`insert into app_rr_invoices(id,supplier_name,status,entry_date,lines) select 'bread'||n,'Bakery','pending',current_date-n,'[{"item":"Bun","unit":"piece","qty":5,"unit_cost":400}]' from unnest(array[0,10,20]) n`);
 // Stable prices (2026-12-20): the last price per supplier, item and unit, with its day; a day with two
 // prices for the same unit is left out; older than 180 days is left out.
 const day=n=>new Date(Date.now()+3*3600e3-n*86400e3).toISOString().slice(0,10);
 assert.deepEqual((await stable()).Bakery,{prices:[['Bun','piece','IQD',400,day(0)]]});
 await db.exec("update app_rr_invoices set lines=jsonb_set(lines,'{0,unit_cost}','410') where id='bread0'");
 assert.equal((await stable()).Bakery?.prices?.length ?? 0,0,'two prices on one day: left out');
 // A line with no quantity or no price (2026-12-21 audit) is skipped, never a price of 0: the last real
 // price stays. Today's invoices and receipt only have blank lines, so the price from 10 days ago is the latest.
 await db.exec("delete from app_rr_invoices where supplier_name='Bakery'; delete from app_rr_price_days where supplier='Bakery'");
 await db.exec(`insert into app_rr_invoices(id,supplier_name,status,entry_date,lines) select 'bread'||n,'Bakery','pending',current_date-n,'[{"item":"Bun","unit":"piece","qty":5,"unit_cost":400}]' from unnest(array[10,20]) n`);
 await db.exec(`insert into app_rr_invoices(id,supplier_name,status,entry_date,lines) values
   ('blank1','Bakery','pending',current_date,'[{"item":"Bun","unit":"piece","qty":null,"unit_cost":null}]'),
   ('blank2','Bakery','pending',current_date,'[{"item":"Bun","unit":"piece","unit_cost":400},{"item":"Bun","unit":"piece","qty":0,"unit_cost":400}]'),
   ('blank3','Bakery','pending',current_date,'[{"item":"Bun","unit":"piece","qty":3},{"item":"Bun","unit":"piece","qty":3,"unit_cost":0},{"item":"Bun","unit":"piece","qty":3,"unit_cost":"abc"}]')`);
 await db.exec(`select app_internal_rr_note_prices('Bakery','IQD',current_date,'[{"item":"Bun","unit":"piece","qty":2,"cost":null}]','cost')`); // a saved receipt's line
 assert.deepEqual((await stable()).Bakery,{prices:[['Bun','piece','IQD',400,day(10)]]},'blank lines are skipped, the last real price stays');
 assert.equal((await q("select count(*)::int n from app_rr_price_days where supplier='Bakery' and low<=0"))[0].n,0,'no 0 price is stored');
 // A real price on the same day as blank lines is kept as that day's price.
 await db.exec(`insert into app_rr_invoices(id,supplier_name,status,entry_date,lines) values('real0','Bakery','pending',current_date,'[{"item":"Bun","unit":"piece","qty":4,"unit_cost":450},{"item":"Bun","unit":"piece","qty":null,"unit_cost":null}]')`);
 assert.deepEqual((await stable()).Bakery,{prices:[['Bun','piece','IQD',450,day(0)]]},'a real price next to a blank line');
 // Days already stored with a 0 are repaired from the invoices still kept (the migration run again).
 await db.exec("delete from app_rr_invoices where id='real0'; delete from app_rr_price_days where supplier='Bakery'");
 await db.exec(`insert into app_rr_price_days values('Bakery','Bun','piece','IQD',current_date,0,0),('Bakery','Bun','piece','IQD',current_date-10,0,400),('Bakery','Bun','piece','IQD',current_date-20,400,400)`);
 await db.exec(fs.readFileSync('supabase/migrations/20261223180000_stable_prices_skip_blank_lines.sql','utf8'));
 assert.deepEqual((await q("select (current_date-day)::int ago, low::float, high::float from app_rr_price_days where supplier='Bakery' order by day desc")).map(r=>[r.ago,r.low,r.high]),[[10,400,400],[20,400,400]],'a 0 day is dropped or rebuilt from its invoice');
 assert.deepEqual((await stable()).Bakery,{prices:[['Bun','piece','IQD',400,day(10)]]});
 await db.exec("delete from app_rr_invoices where supplier_name='Bakery'; delete from app_rr_price_days where supplier='Bakery'");
 await db.exec(`insert into app_rr_price_days values('Bakery','Bun','piece','IQD',current_date-200,400,400)`);
 assert.equal((await stable()).Bakery,undefined,'older than 180 days');
 await db.exec("delete from app_rr_price_days where supplier='Bakery'");
 assert.deepEqual((await q('select stable_suppliers from app_rr_helper'))[0].stable_suppliers,[]);
 // Browsers can't reach the tables or the claim function; only the API (service role) can.
 for(const t of ['app_rr_receipts','app_rr_catalog','app_rr_helper']) assert.equal((await q(`select has_table_privilege('anon','${t}','select') as a`))[0].a,false,t);
 assert.equal((await q("select has_function_privilege('authenticated','app_internal_rr_claim(text)','execute') as a"))[0].a,false);
 // The event trigger functions are not callable by the browser roles (2026-11-29 tidy).
 for(const f of ['app_rr_helper_event()','app_rr_receipt_event()','app_rr_transfer_event()']) assert.equal((await q(`select has_function_privilege('anon','${f}','execute') as a`))[0].a,false,f);
 // The nightly clean-up drops phone/account pairs whose phone is gone, and keeps the rest.
 await db.exec("insert into app_devices(id,logged_in) values('kept-phone',true); insert into app_device_accounts(device_id,account) values('kept-phone','yunis'),('gone-phone','yunis')");
 await db.exec("select app_internal_cleanup()");
 assert.deepEqual((await q("select device_id from app_device_accounts where device_id in ('kept-phone','gone-phone')")).map(r=>r.device_id),['kept-phone']);
 await db.exec("delete from app_device_accounts where device_id='kept-phone'; delete from app_devices where id='kept-phone'");
 // Yunis may be given Receipts.
 await db.exec("update app_accounts set roles=array['history','receipts'] where id='yunis'");
 const photo=`[{"kind":"before","path":"x","at":"${new Date().toISOString()}"}]`;
 // An approved one is approved the only way there is: from review, by a person, after a fresh photo.
 const ins=async(inv,status,ago='0')=>{
  await db.exec(`insert into app_rr_receipts(created_by,status,supplier,invoice,lines,sent_at,created_at,photos) values('rozha','${status === 'approved' ? 'review' : status}','Jabal Amman','${inv}','[]',now()-interval '${ago} minutes',now()-interval '${ago} minutes','${photo}')`);
  if(status === 'approved') await db.exec(`update app_rr_receipts set status='approved',approved_by='rozha',approved_at=now() where invoice='${inv}'`);
 };
 await ins('1','queued','10'); await ins('2','queued','5'); await ins('3','approved','1'); await ins('4','draft');
 // A person always approves: never Rico himself, never without a name; the switch can't be turned on.
 await assert.rejects(db.exec("insert into app_rr_receipts(created_by,status,supplier,invoice,lines) values('rozha','approved','Jabal Amman','70','[]')"),/person_approves|rico_steps/);
 await assert.rejects(db.exec("insert into app_rr_receipts(created_by,status,supplier,invoice,lines,approved_by,approved_at) values('rozha','saved','Jabal Amman','71','[]','auto',now())"),/person_approves|rico_steps/);
 await assert.rejects(db.exec("update app_rr_helper set auto_approve=true"),/auto_approve/); // the old switch is gone (2026-11-29)
 // No way around it: never created approved, never approved from anything but review or without a fresh
 // photo of this send, never saving before approval, never saved before Save was pressed, and Save is
 // pressed once per send, only after a person approved.
 await assert.rejects(db.exec("insert into app_rr_receipts(created_by,status,supplier,invoice,lines,approved_by,approved_at) values('rozha','approved','Jabal Amman','72','[]','rozha',now())"),/rico_steps/);
 await db.exec("insert into app_rr_receipts(created_by,status,supplier,invoice,lines,sent_at) values('rozha','filling','Jabal Amman','73','[]',now()-interval '5 minutes')");
 const step=(set)=>db.exec(`update app_rr_receipts set ${set} where invoice='73'`);
 await assert.rejects(step("status='approved',approved_by='rozha',approved_at=now()"),/rico_steps/,'not approved while filling');
 await step("status='review'");
 await assert.rejects(step("status='approved',approved_by='rozha',approved_at=now()"),/rico_steps/,'not approved without a photo');
 await step(`photos='[{"kind":"before","path":"x","at":"${new Date(Date.now()-3600e3).toISOString()}"}]'`);
 await assert.rejects(step("status='approved',approved_by='rozha',approved_at=now()"),/rico_steps/,'not approved on a photo from an earlier send');
 await step(`photos='${photo}'`);
 await assert.rejects(step("status='saving'"),/rico_steps/,'not saving before approval');
 await assert.rejects(step("pressed_at=now()"),/rico_steps/,'Save is never pressed before approval');
 await step("status='approved',approved_by='yunis',approved_at=now()");
 await assert.rejects(step("status='saved'"),/rico_steps/,'not saved before Save was pressed');
 await step("status='saving'"); await step("pressed_at=now()");
 await assert.rejects(step("pressed_at=now()+interval '1 second'"),/rico_steps/,'Save is pressed once per send');
 await step("status='saved',saved_at=now()");
 assert.equal((await q("select status from app_rr_receipts where invoice='73'"))[0].status,'saved');
 await db.exec("delete from app_rr_receipts where invoice='73'");
 // Approved ones first (they only need saving), then the oldest queued one; each is taken once.
 const take=async()=> (await q('select invoice,status from app_internal_rr_claim()'))[0];
 assert.deepEqual(await take(),{invoice:'3',status:'saving'});
 assert.deepEqual(await take(),{invoice:'1',status:'filling'});
 assert.deepEqual(await take(),{invoice:'2',status:'filling'});
 assert.equal(await take(),undefined);
 // The same invoice from the same supplier can't be on its way twice; a draft or a cancelled one can.
 await assert.rejects(ins('1','queued'),/duplicate key/);
 await ins('1','cancelled'); await ins('1','draft');
 // Stopped: Rico takes nothing.
 await ins('9','queued'); await db.exec('update app_rr_helper set stopped=true'); assert.equal(await take(),undefined);
 await db.exec('update app_rr_helper set stopped=false');
 // Rico takes it in the mode he runs in; every step is in his activity record.
 assert.deepEqual((await q("select invoice,mode from app_internal_rr_claim('practice')"))[0],{invoice:'9',mode:'practice'});
 assert.deepEqual((await q("select kind,status,mode from app_rr_events where invoice='9' order by id")).map(e=>e.status+':'+(e.mode||'')),['queued:','filling:practice']);
 assert.equal((await q("select count(*)::int n from app_rr_events where status='draft'"))[0].n,0);
 await db.exec("update app_rr_helper set command='real',command_by='rozha'"); await db.exec("update app_rr_helper set launch_result='Rico is on',launch_at=now()");
 assert.deepEqual((await q("select kind,status,actor,text from app_rr_events where kind<>'status' order by id")),[{kind:'command',status:'real',actor:'rozha',text:null},{kind:'launch',status:null,actor:null,text:'Rico is on'}]);
 assert.equal((await q("select has_table_privilege('authenticated','app_rr_events','select') as a"))[0].a,false);
 // A receipt left half way for a day becomes a problem (never retried); 60 days old ones go.
 await db.exec("update app_rr_receipts set updated_at=now()-interval '2 days' where invoice='9'");
 await db.exec("update app_rr_receipts set created_at=now()-interval '61 days' where invoice='2'");
 await db.exec('select app_internal_rr_cleanup()');
 assert.equal((await q("select status from app_rr_receipts where invoice='9'"))[0].status,'problem');
 assert.equal((await q("select count(*)::int n from app_rr_receipts where invoice='2'"))[0].n,0);
 // A receipt moving along wakes the open apps.
 assert.ok((await q("select n from app_signals where kind='receipts'")).length);
 // Transfers: a person approves before anything moves; never Breakfast, never the same storage; Rico
 // takes approved ones first, each once; every step is in his activity record as a transfer; Yunis may be
 // given Transfers.
 await db.exec("update app_accounts set roles=array['history','transfers'] where id='yunis'");
 const tins=async(st,ago='0',extra='')=>{
  const r=await db.query(`insert into app_rr_transfers(created_by,status,from_zone,to_zone,lines,sent_at,photos) values('rozha','${extra?'review':st}','Main Storage','Minibar','[{"item":"Lemon","unit":"کیلۆ","qty":2}]',now()-interval '${ago} minutes','${photo}') returning id`);
  if(extra) await db.exec(`update app_rr_transfers set status='${st}',approved_by='rozha',approved_at=now() where id='${r.rows[0].id}'`);
  return r;
 };
 await assert.rejects(db.exec("insert into app_rr_transfers(created_by,status,from_zone,to_zone) values('rozha','approved','Main Storage','Minibar')"),/person_approves|rico_steps/);
 await assert.rejects(db.exec("insert into app_rr_transfers(created_by,status,from_zone,to_zone) values('rozha','draft','Main Storage','Main Storage')"),/two_zones/);
 await assert.rejects(db.exec("insert into app_rr_transfers(created_by,status,from_zone,to_zone) values('rozha','draft','Main Storage','نانی بەیانی (Breakfast)')"),/no_breakfast/);
 // The same steps for transfers, except that "Move without asking again" approves at sending.
 const t1=(await tins('filling','0')).rows[0].id, tstep=(set)=>db.exec(`update app_rr_transfers set ${set} where id='${t1}'`);
 await assert.rejects(tstep("approved_by='rozha',approved_at=now()"),/rico_steps/,'approved early only with Move without asking again');
 await assert.rejects(tstep("status='moving',approved_by='rozha',approved_at=now()"),/rico_steps/,'never moving without approval');
 await tstep("auto=true,approved_by='rozha',approved_at=now()"); await tstep("status='moving'");
 await assert.rejects(tstep("status='moved'"),/rico_steps/,'not moved before Move it was pressed');
 await tstep("pressed_at=now()"); await assert.rejects(tstep("pressed_at=now()+interval '1 second'"),/rico_steps/,'Move it is pressed once');
 await tstep("status='moved',moved_at=now()");
 await db.exec(`delete from app_rr_transfers where id='${t1}'`);
 await tins('queued','10'); await tins('approved','1','yes');
 const ttake=async()=> (await q("select status,mode from app_internal_rr_claim_transfer('real')"))[0];
 assert.deepEqual(await ttake(),{status:'moving',mode:null});
 assert.deepEqual(await ttake(),{status:'filling',mode:'real'});
 assert.equal(await ttake(),undefined);
 assert.ok((await q("select count(*)::int n from app_rr_events where what='transfer' and status='filling'"))[0].n>=1);
 assert.equal((await q("select has_table_privilege('authenticated','app_rr_transfers','select') as a"))[0].a,false);
 console.log('Receipts DB PASS: a person always approves, every step in order (approve from review with a fresh photo, Save and Move it once, saved only after pressing), private tables, practice/real mode, activity record, Yunis role, claim order and once only, one invoice at a time, stop switch, stuck and 60-day clean-up, live signal');
})().catch(e=>{console.error(e);process.exit(1);});
