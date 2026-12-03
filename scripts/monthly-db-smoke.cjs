const fs=require('fs'),assert=require('assert/strict');
const {PGlite}=require('@electric-sql/pglite');const {pgcrypto}=require('@electric-sql/pglite/contrib/pgcrypto');
// Every migration, in filename order, on top of the baseline (as on a new project).
const migrations=fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort().map(f=>fs.readFileSync('supabase/migrations/'+f,'utf8'));
(async()=>{
 const db=new PGlite({extensions:{pgcrypto}});
 await db.exec('create role anon; create role authenticated; create role service_role;');
 // Like Supabase: new sequences in public are granted to the browser roles unless a migration says otherwise.
 await db.exec('alter default privileges in schema public grant all on sequences to anon, authenticated;');
 await db.exec(fs.readFileSync('supabase/baseline.sql','utf8'));
 // Leftovers from earlier versions that the migrations remove.
 await db.exec("create table stock_receipts(id text); create table stock_groups(id text); insert into stock_receipts values('old'); create schema app_private; insert into app_secrets values('vapid_private','old'),('cron_secret','old'),('gemini_api_key','kept');");
 for(const sql of migrations) await db.exec(sql);
 const q=async(sql)=> (await db.query(sql)).rows;
 // Request quotas persist across sessions and cannot be called through browser database roles.
 assert.equal((await q("select has_table_privilege('anon','app_request_limits','select') as allowed"))[0].allowed,false);
 assert.equal((await q("select has_function_privilege('authenticated','app_internal_reserve_requests(text[],integer[],integer)','execute') as allowed"))[0].allowed,false);
 for(let i=0;i<3;i++)assert.equal((await q("select app_internal_reserve_requests(array['account:yunis:write'],array[3],60) as allowed"))[0].allowed,true);
 assert.equal((await q("select app_internal_reserve_requests(array['account:yunis:write'],array[3],60) as allowed"))[0].allowed,false);
 await db.exec("update app_request_limits set reset_at=now()-interval '1 second';");
 assert.equal((await q("select app_internal_reserve_requests(array['account:yunis:write'],array[3],60) as allowed"))[0].allowed,true);
 assert.equal((await q("select app_internal_reserve_requests(array['account:rozha:write'],array[3],60) as allowed"))[0].allowed,true,'accounts have independent quotas');
 await db.exec("delete from app_request_limits;");
 assert.equal((await q("select to_regclass('stock_receipts') as t"))[0].t,null);
 assert.equal((await q("select count(*)::int as n from pg_namespace where nspname='app_private'"))[0].n,0,'the empty leftover schema is gone');
 assert.deepEqual((await q('select key from app_secrets order by key')).map(r=>r.key),['gemini_api_key'],'unused secrets are removed, the rest stay');
 assert.equal((await q("select has_sequence_privilege('anon','app_rico_inbox_id_seq','USAGE') as allowed"))[0].allowed,false,'sequences are closed to the browser roles');
 await db.exec('create table public.later_table(id bigint generated always as identity primary key);');
 assert.equal((await q("select has_sequence_privilege('authenticated','later_table_id_seq','USAGE') as allowed"))[0].allowed,false,'and so are sequences made later');
 await db.exec('drop table public.later_table;');
 await assert.rejects(db.exec("insert into app_orders(id,status,sent_at) values('draft','draft',now())"),/orders_status_check/,'only sent orders exist');
 await assert.rejects(db.exec("insert into app_orders(id,status,sent_at,sent_by) values('staff','sent',now(),'staff')"),/app_orders_sent_by_check/,'only the two accounts send orders');
 await db.exec("update app_wipe set next_wipe='2026-12-05', last_wipe=null;");
 await db.exec(`insert into app_orders(id,status,sent_at) values('september','sent','2026-09-30T20:59:59Z'),('october-start','sent','2026-09-30T21:00:00Z'),('october-7','sent','2026-10-07T00:00:00Z');
 insert into app_order_lines(order_id,item_name,qty) values('september','Old',1),('october-7','Kept',1);
 insert into app_audit_events(id,occurred_at,action) values('old','2026-09-30T20:59:59Z','add'),('kept','2026-11-10T00:00:00Z','add');
 select app_internal_monthly_cleanup('2026-10-07T12:00:00Z');`);
 assert.deepEqual((await q('select id from app_orders order by id')).map(r=>r.id),['october-7','october-start','september'],'nothing goes before the wipe day');
 assert.deepEqual((await q("select month, (data->>'orders')::int as n from app_month_summaries")).map(r=>[r.month,r.n]),[['2026-09',1]],'a finished month is summarised without waiting for the wipe day');
 await db.exec("select app_internal_monthly_cleanup('2026-12-04T20:59:59Z');");
 assert.equal((await q('select count(*)::int as n from app_orders'))[0].n,3,'not until the wipe day starts in Baghdad');
 assert.equal((await q("select to_char(next_wipe,'YYYY-MM-DD') as d from app_wipe"))[0].d,'2026-12-05');
 await db.exec("select app_internal_monthly_cleanup('2026-12-04T21:00:01Z');");
 assert.deepEqual((await q('select id from app_orders')).map(r=>r.id),['october-7'],'on the wipe day, older than 60 days goes, and the last 60 days stay');
 assert.equal((await q('select count(*)::int as n from app_order_lines'))[0].n,1,'with its lines');
 assert.deepEqual((await q('select id from app_audit_events')).map(r=>r.id),['kept'],'Records too, and what is newer stays');
 assert.equal((await q("select to_char(next_wipe,'YYYY-MM-DD') as d from app_wipe"))[0].d,'2027-02-03','the next wipe day is 60 days later');
 assert.equal((await q("select to_char(last_wipe,'YYYY-MM-DD') as d from app_wipe"))[0].d,'2026-12-05');
 await db.exec("delete from app_orders; delete from app_month_summaries; delete from app_audit_events; update app_wipe set next_wipe='2030-01-01', last_wipe=null;");
 assert.equal((await q("select has_table_privilege('anon','app_wipe','select') as a"))[0].a,false,'the browser roles cannot read it');
 await db.exec(`select app_internal_catalog_change('units','box','{"en":"box"}', 'rozha','device');`);
 assert.equal((await q("select count(*)::int as n from app_audit_events where entity_type='unit'"))[0].n,1);
 await db.exec("create function fail_record() returns trigger language plpgsql as $$ begin raise exception 'forced audit failure'; end $$; create trigger fail_record before insert on app_audit_events for each row execute function fail_record();");
 await assert.rejects(db.exec(`select app_internal_catalog_change('units','box','{"en":"changed"}', 'rozha','device');`),/forced audit failure/);
 assert.equal((await q("select en from app_units where id='box'"))[0].en,'box');
 await db.exec("insert into app_accounts(id,name,pin_hash) values('rozha','Rozha','test-only'),('yunis','Yunis','test-only');");
 await db.exec(`update app_wipe set next_wipe='2026-12-05';
  insert into app_rico_chats(id,account,title,messages,updated_at) values('11111111-1111-4111-8111-111111111111','rozha','old','[]','2026-09-01T00:00:00Z'),('22222222-2222-4222-8222-222222222222','rozha','new','[]','2026-11-10T00:00:00Z');
  select app_internal_monthly_cleanup('2026-12-05T12:00:00Z');`);
 assert.deepEqual((await q('select title from app_rico_chats')).map(r=>r.title),['new'],'Ricotta Assistant chats go on the wipe day too');
 await db.exec("delete from app_rico_chats; update app_wipe set next_wipe='2030-01-01', last_wipe=null;");
 await db.exec("drop trigger fail_record on app_audit_events; insert into app_devices(id,logged_in) values('device',true); insert into app_sessions(token_hash,device_id,expires_at,account) values('hash','device',now()+interval '1 day','rozha');");
 // Transfers is gone: its list, its functions and its role.
 assert.equal((await q("select to_regclass('public.app_stock_items') as t"))[0].t,null,'the workplace list is gone');
 assert.equal((await q("select count(*)::int as n from pg_proc where proname in ('app_internal_replace_stock_items','app_internal_stock_alias')"))[0].n,0);
 assert.equal((await q("select count(*)::int as n from information_schema.columns where (table_name,column_name) in (('app_suppliers','cutoff'),('app_items','place'),('app_items','photo_url'))"))[0].n,0,'cut-offs, places and pictures are gone');
 assert.equal((await q("select to_regclass('public.app_reminder_settings') as t"))[0].t,null,'the daily reminder is gone');
 // The per-item stock fields from the earlier Excel attempt are gone; items still save and record as before.
 assert.equal((await q("select count(*)::int as n from information_schema.columns where table_name='app_items' and column_name like 'stock%' and column_name not in ('stock_item','stock_items')"))[0].n,0);
 // The one stock column left is the link to a Ricotta Restaurant stock item (Manage, edit an item): empty until someone links it.
 assert.equal((await q("select count(*)::int as n from app_items where stock_item is not null"))[0].n,0,'nothing is linked by a migration');
 assert.equal((await q("select count(*)::int as n from app_items where cardinality(stock_items)>0"))[0].n,0,'nor in the list of links');
 await db.exec(`select app_internal_catalog_change('units','kg','{"en":"kg","ku":"کیلۆ"}','rozha','device');
  select app_internal_catalog_change('items','basil','{"name":"Basil","unit_id":"kg","note":"fresh"}','rozha','device');`);
 assert.deepEqual((await q("select payload from app_audit_events where entity_name='Basil'"))[0].payload.fields.map(f=>f.k).sort(),['aliases','available','name','note','supplier','unit'],'an item records the same fields as before');
 await db.exec("delete from app_items where id='basil'; delete from app_units where id='kg';");
 // ROZH-23: a unit has one name. The Kurdish name becomes that name; a unit without one is removed,
 // but only when no item or order line uses it. Running the change twice changes nothing more.
 await db.exec(`insert into app_units(id,en,ku,ar) values('u-kg','kg','کیلۆ','كيلو'),('u-m','metre',null,'متر'),('u-box','box','',null),('u-pcs','pcs',' pcs ',null);
  insert into app_items(id,name,unit_id) values('u-rice','Rice','u-box');`);
 for(let i=0;i<2;i++) await db.exec(fs.readFileSync('supabase/migrations/20261026170000_one_name_units.sql','utf8'));
 assert.deepEqual(await q("select id,en,ku,ar from app_units where id like 'u-%' order by id"),
  [{id:'u-box',en:'box',ku:null,ar:null},{id:'u-kg',en:'کیلۆ',ku:null,ar:null},{id:'u-pcs',en:'pcs',ku:null,ar:null}],'units keep one name');
 await db.exec("delete from app_items where id='u-rice'; delete from app_units where id like 'u-%';");
 await db.exec("select app_internal_device_command(array['device'],'logout');");
 assert.equal((await q('select revoked_at is not null as revoked from app_sessions'))[0].revoked,true);
 assert.equal((await q('select logged_in from app_devices'))[0].logged_in,false);
 const id='00000000-0000-4000-8000-000000000001';
 assert.equal((await q(`select app_internal_save_chat('${id}','rozha','Private','[]') as ok`))[0].ok,true);
 assert.equal((await q(`select app_internal_save_chat('${id}','yunis','Overwrite','[]') as ok`))[0].ok,false);
 assert.equal((await q(`select title from app_rico_chats where id='${id}'`))[0].title,'Private');
 const line=JSON.stringify([{item_name:'Tomato',qty:2,unit_id:'box'}]);
 assert.equal((await q(`select app_internal_save_order('once',now(),'rozha','${line}') as ok`))[0].ok,true);
 assert.equal((await q(`select app_internal_save_order('once',now(),'rozha','${line}') as ok`))[0].ok,false);
 assert.equal((await q("select count(*)::int as n from app_order_lines where order_id='once'"))[0].n,1);
 assert.equal((await q("select has_function_privilege('anon','app_internal_device_command(text[],text)','EXECUTE') as allowed"))[0].allowed,false);
 // The kitchen streak: a day is counted once, the day's only order can be taken back, a broken streak comes back.
 const streak=async(sql)=>(await q(`select ${sql} as r`))[0].r;
 await db.exec('delete from app_streak;');
 assert.equal((await streak("app_internal_streak_hit('2026-10-08')")).count,1);
 assert.equal((await streak("app_internal_streak_hit('2026-10-09')")).count,2);
 assert.equal((await streak("app_internal_streak_hit('2026-10-09')")).changed,false,'a second order the same day adds nothing');
 await db.exec("select app_internal_streak_unhit('2026-10-09');");
 assert.deepEqual((await q("select count, to_char(last_day,'YYYY-MM-DD') as day from app_streak"))[0],{count:1,day:'2026-10-08'},'undoing the only order of a day takes the day back');
 assert.equal((await streak("app_internal_streak_hit('2026-10-11')")).count,1,'a missed day starts again');
 assert.deepEqual(await streak("app_internal_streak_recover('2026-10-11')"),{ok:true,best:2,count:2},'Ricotta Assistant brings the lost days back');
 // Undo: whoever sent an order can take it back for 15 minutes; Rozha can delete any order.
 await db.exec("insert into app_orders(id,status,created_at,sent_at,created_by,sent_by) values('fresh','sent',now(),now(),'yunis','yunis'),('older','sent',now()-interval '20 minutes',now()-interval '20 minutes','yunis','yunis');");
 await db.exec("select app_internal_delete_order('fresh','yunis','device');");
 await assert.rejects(db.exec("select app_internal_delete_order('older','yunis','device');"),/Forbidden/,'not after 15 minutes');
 await db.exec("select app_internal_delete_order('older','rozha','device');");
 assert.equal((await q("select count(*)::int as n from app_orders where id in ('fresh','older')"))[0].n,0);
 // Admin -> PINs: a new PIN for one account, never the other account's PIN; that account is signed out
 // everywhere except the session making the change. A six-digit code is a PIN or nothing (no secret code).
 await db.exec(`update app_accounts set pin_hash=extensions.crypt('482916',extensions.gen_salt('bf',4)) where id='rozha';
  update app_accounts set pin_hash=extensions.crypt('730154',extensions.gen_salt('bf',4)) where id='yunis';
  delete from app_sessions; delete from app_devices;
  insert into app_devices(id,account,logged_in) values('r-phone','rozha',true),('r-laptop','rozha',true),('y-phone','yunis',true);
  insert into app_sessions(id,token_hash,device_id,expires_at,account) values
   ('00000000-0000-4000-8000-0000000000a1','a','r-phone',now()+interval '1 day','rozha'),
   ('00000000-0000-4000-8000-0000000000a2','b','r-laptop',now()+interval '1 day','rozha'),
   ('00000000-0000-4000-8000-0000000000a3','c','y-phone',now()+interval '1 day','yunis');`);
 const setPin=async(account,pin)=>(await q(`select app_internal_set_pin('${account}','${pin}','00000000-0000-4000-8000-0000000000a1') as r`))[0].r;
 const deniedPin=async(session)=>(await q(`select app_internal_set_pin('rozha','591837','${session}') as r`))[0].r;
 assert.equal(await deniedPin('00000000-0000-4000-8000-000000000099'),'forbidden','a missing session cannot change a PIN');
 assert.equal(await deniedPin('00000000-0000-4000-8000-0000000000a3'),'forbidden','a staff session cannot change PINs through the internal function');
 assert.equal(await setPin('rozha','730154'),'duplicate','the two PINs stay different');
 assert.equal(await setPin('rozha','12a456'),'invalid');
 assert.equal(await setPin('staff','591837'),'invalid');
 assert.equal((await q('select count(*)::int as n from app_sessions where revoked_at is not null'))[0].n,0,'a refused PIN changes nothing');
 await db.exec("create trigger fail_pin_record before insert on app_audit_events for each row execute function fail_record();");
 await assert.rejects(setPin('yunis','591837'),/forced audit failure/,'a failed security record rolls the PIN change back');
 assert.equal((await q("select app_internal_match_code('730154') as a"))[0].a,'yunis','a rolled-back change keeps the old PIN');
 await db.exec('drop trigger fail_pin_record on app_audit_events;');
 assert.equal(await setPin('yunis','591837'),'ok');
 assert.equal((await q("select count(*)::int as n from app_audit_events where action='change_pin'"))[0].n,1,'a successful PIN change records once');
 assert.equal((await q("select app_internal_match_code('591837') as a"))[0].a,'yunis');
 assert.equal((await q("select app_internal_match_code('730154') as a"))[0].a,null,'the old PIN no longer signs in');
 assert.deepEqual((await q('select account, revoked_at is not null as out from app_sessions order by token_hash')).map(r=>[r.account,r.out]),[['rozha',false],['rozha',false],['yunis',true]],'only Yunis is signed out');
 assert.equal(await setPin('rozha','264809'),'ok');
 assert.deepEqual((await q("select token_hash, revoked_at is not null as out from app_sessions where account='rozha' order by token_hash")).map(r=>[r.token_hash,r.out]),[['a',false],['b',true]],'her own new PIN keeps this session and signs out her other devices');
 assert.deepEqual((await q('select id, logged_in from app_devices order by id')).map(r=>[r.id,r.logged_in]),[['r-laptop',false],['r-phone',true],['y-phone',false]]);
 assert.equal((await q("select has_function_privilege('authenticated','app_internal_set_pin(text,text,uuid)','EXECUTE') as allowed"))[0].allowed,false);
 // Sign-in is one transaction, serialized with PIN changes; invalidated PINs cannot create sessions.
 let loginNumber=0;
 const login=async(pin,device,hash)=>{
  const label='login-test-'+(++loginNumber);
  const attempts=await q(`insert into app_login_attempts(fingerprint_hash) values('${label}-ip'),('${label}-global') returning id`);
  const ids=attempts.map(r=>r.id);
  return (await q(`select app_internal_start_session('${pin}','${hash}','${device}','iPhone|App','test',array[${ids.join(',')}]::bigint[]) as r`))[0].r;
 };
 assert.equal((await login('482916','fresh-device','0'.repeat(64))).error,'invalid_credentials','the old PIN cannot issue a session after the PIN change');
 const signedIn=await login('264809','fresh-device','1'.repeat(64));
 assert.equal(signedIn.account,'rozha');
 assert.equal((await q("select account from app_devices where id='fresh-device'"))[0].account,'rozha');
 assert.equal((await login('591837','fresh-device','2'.repeat(64))).error,'device_in_use','another account cannot claim the active device');
 assert.equal((await q("select count(*)::int as n from app_sessions where token_hash=repeat('2',64)"))[0].n,0,'a rejected device claim issues no session');
 await db.exec("create function fail_device() returns trigger language plpgsql as $$ begin raise exception 'forced device failure'; end $$; create trigger fail_device before insert on app_devices for each row execute function fail_device();");
 await assert.rejects(login('264809','broken-device','3'.repeat(64)),/forced device failure/);
 assert.equal((await q("select count(*)::int as n from app_sessions where token_hash=repeat('3',64)"))[0].n,0,'device failure rolls session issuance back');
 assert.equal((await q("select count(*)::int as n from app_login_attempts where fingerprint_hash like 'login-test-4-%' and succeeded"))[0].n,0,'failed transaction does not complete its reservations');
 await db.exec('drop trigger fail_device on app_devices;');
 assert.equal((await q("select has_function_privilege('anon','app_internal_start_session(text,text,text,text,text,bigint[])','execute') as a"))[0].a,false);
 assert.equal((await q("select has_function_privilege('authenticated','app_internal_start_session(text,text,text,text,text,bigint[])','execute') as a"))[0].a,false);
 // ROZH-22: sign-in writes the security log and says when a phone was never seen before.
 assert.equal(signedIn.newDevice,true,'a phone that never signed in is new');
 assert.equal((await login('264809','fresh-device','5'.repeat(64))).newDevice,false,'the same phone again is known');
 assert.deepEqual((await q("select kind from app_security_events where device_id='fresh-device' order by id")).map(r=>r.kind),['signin','new_device','signin']);
 // A phone used by both accounts: each account's first time is new, and after that switching back and forth never is.
 await db.exec("insert into app_device_accounts(device_id,account) values('shared-phone','rozha'),('shared-phone','yunis'); insert into app_devices(id,account,logged_in) values('shared-phone','yunis',false);");
 assert.equal((await login('264809','shared-phone','6'.repeat(64))).newDevice,false,'Rozha on a phone last used by Yunis is not new');
 await db.exec("update app_sessions set revoked_at=now() where device_id='shared-phone'; update app_devices set logged_in=false where id='shared-phone';");
 assert.equal((await login('591837','shared-phone','7'.repeat(64))).newDevice,false,'and neither is Yunis coming back');
 await db.exec("update app_sessions set revoked_at=now() where device_id='shared-phone'; update app_devices set logged_in=false where id='shared-phone';");
 await db.exec("delete from app_device_accounts where device_id='shared-phone' and account='yunis'; update app_devices set account='rozha' where id='shared-phone';");
 assert.equal((await login('591837','shared-phone','8'.repeat(64))).newDevice,true,'an account never seen on the phone is new');
 assert.equal((await q("select count(*)::int as n from app_device_accounts where device_id='shared-phone'"))[0].n,2,'and is remembered');
 assert.equal((await q("select has_table_privilege('anon','app_device_accounts','select') as a"))[0].a,false,'the browser roles cannot read it');
 await db.exec("delete from app_security_events where device_id='shared-phone'; delete from app_sessions where device_id='shared-phone'; delete from app_devices where id='shared-phone'; delete from app_login_attempts where fingerprint_hash like 'login-test-%';");
 assert.equal((await q("select count(*)::int as n from app_security_events where device_id='broken-device'"))[0].n,0,'a rolled-back sign-in leaves no log entry');
 assert.equal((await q("select count(*)::int as n from app_security_events where kind='pin_changed'"))[0].n,2,'both PIN changes are in the log, the rolled-back one is not');
 const event=(kind,device,dedupe)=>db.exec(`select app_internal_security_event('${kind}',null,'${device}','Mac|Browser','{}',${dedupe});`);
 await event('locked','x-phone',600);await event('locked','x-phone',600);await event('locked','z-phone',600);
 assert.equal((await q("select count(*)::int as n from app_security_events where kind='locked'"))[0].n,2,'a lock is written once per phone, not once per refused try');
 await event('wrong_pin','x-phone',0);await event('wrong_pin','x-phone',0);
 await assert.rejects(event('made_up','x-phone',0),/kind_check/);
 await assert.rejects(q("select app_internal_security_summary('yunis','global-test',900,10)"),/Forbidden/);
 await db.exec("insert into app_login_attempts(fingerprint_hash,attempted_at) select 'global-test', now()-make_interval(secs=>n) from generate_series(1,10) n;");
 const security=async()=>(await q("select app_internal_security_summary('rozha','global-test',900,10) as r"))[0].r;
 let summary=await security();
 assert.deepEqual([summary.failuresInWindow,summary.wrongPins24h,summary.signins24h,summary.newDevices7d],[10,2,2,1]);
 assert.ok(new Date(summary.lockedUntil)>new Date(),'ten wrong tries lock sign-in, with the time it opens again');
 await assert.rejects(q("select app_internal_unlock_signin('yunis',900,'y-phone')"),/Forbidden/);
 assert.ok((await q("select app_internal_unlock_signin('rozha',900,'r-phone') as n"))[0].n>=10);
 summary=await security();
 assert.deepEqual([summary.failuresInWindow,summary.lockedUntil,summary.events[0].kind],[0,null,'unlocked'],'Unlock sign-in opens it and is logged');
 // Yunis's access: only Rozha changes it, only known roles, each once, and every change is logged.
 await assert.rejects(db.exec("update app_accounts set roles=array['history','root'] where id='yunis'"),/roles_known/);
 await assert.rejects(q("select app_internal_set_roles('yunis','yunis',array['notify'],'y-phone')"),/Forbidden/,'only Rozha changes access');
 await assert.rejects(q("select app_internal_set_roles('rozha','rozha',array['history'],'r-phone')"),/Forbidden/,'Rozha always keeps everything');
 assert.deepEqual((await q("select app_internal_set_roles('rozha','yunis',array['send','history','send','notify'],'r-phone') as r"))[0].r,['history','notify','send']);
 await assert.rejects(q("select app_internal_set_roles('rozha','yunis',array['history','admin'],'r-phone')"),/roles_known/,'an unknown role is refused');
 assert.deepEqual((await q("select roles from app_accounts where id='yunis'"))[0].roles,['history','notify','send'],'a refused change keeps the saved roles');
 assert.deepEqual((await q("select app_internal_set_roles('rozha','yunis',array[]::text[],'r-phone') as r"))[0].r,[],'every role can be taken away');
 const changes=await q("select detail from app_security_events where kind='roles_changed' order by id");
 assert.deepEqual(changes.map(r=>[r.detail.before,r.detail.roles]),[[null,['history','notify','send']],[['history','notify','send'],[]]]);
 await db.exec("update app_accounts set roles=null where id='yunis';");
 // Problem reports: one open row per problem, phone and person; repeats add up; sizes and shapes are checked.
 const report=async(list,account='yunis',device='y-phone')=>(await q(`select app_internal_report_problems('${JSON.stringify(list)}','${account}','${device}','iPhone|App','2026-10-26.1') as n`))[0].n;
 const fp='ab'.repeat(8),problem={fingerprint:fp,kind:'error',message:'x is not defined'};
 assert.equal(await report([{...problem,count:2}]),1);
 assert.equal(await report([{...problem,screen:'order'}]),1);
 assert.deepEqual((await q(`select count, screen, app_version from app_problem_reports where fingerprint='${fp}'`)),[{count:3,screen:'order',app_version:'2026-10-26.1'}],'a repeat only adds to the count');
 await report([problem],'rozha','r-phone');
 assert.equal((await q(`select count(*)::int as n from app_problem_reports where fingerprint='${fp}'`))[0].n,2,'another person or phone is its own row');
 await assert.rejects(report([{...problem,fingerprint:'not-hex'}]),/fingerprint_check/);
 await assert.rejects(report([{...problem,message:''}]),/message_check/);
 await assert.rejects(report([{...problem,kind:'virus'}]),/kind_check/);
 await assert.rejects(report([{...problem,stack:'s'.repeat(2001)}]),/stack_check/);
 await assert.rejects(report(Array.from({length:11},()=>problem)),/Invalid report/,'at most 10 in one call');
 await assert.rejects(report([problem],'staff'),/Invalid report/);
 await db.exec(`update app_problem_reports set resolved_at=now() where fingerprint='${fp}' and account='yunis';`);
 await report([problem]);
 assert.equal((await q(`select count(*)::int as n from app_problem_reports where fingerprint='${fp}' and account='yunis' and resolved_at is null`))[0].n,1,'a fixed problem that comes back opens again');
 await db.exec("insert into app_problem_reports(fingerprint,kind,message,account) select md5(n::text),'error','m','rozha' from generate_series(1,2000) n;");
 assert.equal(await report([{...problem,fingerprint:'cd'.repeat(8)}]),0,'no more than 2000 open problems are kept');
 assert.equal(await report([problem]),1,'but a problem already open still counts');
 await db.exec("delete from app_problem_reports where message='m';");
 // Time in the app: never more than the time that really passed, kept forever.
 const use=async(seconds,device='y-phone',account='yunis')=>(await q(`select app_internal_add_usage('${account}','${device}','iPhone|App',${seconds}) as n`))[0].n;
 assert.equal(await use(600),600,'the first report counts in full');
 assert.ok(await use(900)<=1,'a phone cannot claim more time than has passed');
 // F14: many reports at the same moment add nothing (the old rule gave 15 extra seconds every time: 315 s for 20).
 let burst=0;for(let i=0;i<20;i++) burst+=await use(30);
 assert.ok(burst<=1,'20 reports at once credit no extra time');
 // F15: the same batch sent again (its answer was lost) is counted once.
 const useBatch=async(seconds,batch)=>(await q(`select app_internal_add_usage('yunis','y-batch','iPhone|App',${seconds},'${batch}') as n`))[0].n;
 assert.equal(await useBatch(120,'11111111-1111-4111-8111-111111111111'),120);
 await db.exec("update app_usage_time set updated_at=now()-interval '10 minutes' where device_id='y-batch';");
 assert.equal(await useBatch(120,'11111111-1111-4111-8111-111111111111'),0,'a batch is counted once');
 assert.equal(await useBatch(120,'22222222-2222-4222-8222-222222222222'),120,'a new batch counts');
 assert.equal(await use(-50),0);
 assert.equal(await use(5000,'y-laptop'),1800,'one report is never more than 30 minutes');
 await assert.rejects(use(10,''),/Invalid usage/);
 await assert.rejects(use(10,'x-phone','staff'),/Invalid usage/);
 await db.exec("update app_usage_time set updated_at=now()-interval '10 minutes';");
 assert.equal(await use(300),300,'after ten minutes, five minutes count');
 await assert.rejects(q("select app_internal_usage_summary('yunis')"),/Forbidden/);
 const usage=(await q("select app_internal_usage_summary('rozha') as r"))[0].r,stored=(await q("select sum(seconds)::int as s from app_usage_time"))[0].s;
 assert.deepEqual([usage.people.length,usage.people[0].account,usage.people[0].total,usage.people[0].today,usage.devices.length],[1,'yunis',stored,stored,3],'per person and per phone (y-phone, y-laptop, y-batch)');
 // By day, week and month: a day nobody used the app is a zero, and nothing before the first counted day shows.
 await db.exec(`insert into app_usage_time(account,device_id,day,seconds) values
   ('rozha','r-mac',(now() at time zone 'Asia/Baghdad')::date - 40,600),('rozha','r-mac',(now() at time zone 'Asia/Baghdad')::date - 3,1200),('yunis','y-old',(now() at time zone 'Asia/Baghdad')::date - 9,300);`);
 const periods=(await q("select app_internal_usage_summary('rozha') as r"))[0].r,sum=(rows,k)=>rows.reduce((n,r)=>n+Number(r[k]),0);
 assert.equal(periods.days.length,31,'the last 31 days, every one of them');
 assert.deepEqual([periods.days.at(-1).day,periods.days.at(-4).rozha,periods.days.at(-2).rozha],[periods.today,1200,0],'days without use are zeros');
 assert.equal(periods.weeks.length,6,'weeks start with the one holding the first counted day (40 days ago)');
 assert.equal(periods.weeks.at(-1).start,new Date(Date.parse(periods.today+'T00:00:00Z')-6*86400000).toISOString().slice(0,10),'the newest week ends today');
 assert.deepEqual([sum(periods.weeks,'rozha'),sum(periods.weeks,'yunis')],[1800,stored+300],'every counted second is in a week');
 assert.ok(periods.months.length>=2 && periods.months.length<=6 && periods.months.at(-1).month===periods.today.slice(0,7),'months up to this one');
 assert.deepEqual([sum(periods.months,'rozha'),sum(periods.months,'yunis')],[1800,stored+300],'and in a month');
 const ro=periods.people.find(p=>p.account==='rozha');
 assert.deepEqual([ro.today,ro.week,ro.last30,ro.total],[0,1200,1200,1800],'per person: today, 7 days, 30 days, all time');
 await db.exec("delete from app_usage_time where device_id in ('r-mac','y-old');");
 // When each item was last ordered: later orders move it forward, undo takes it back, exports count this month.
 await db.exec("insert into app_suppliers(id,name) values('sup-1','Market'); insert into app_items(id,name,supplier_id) values('it-a','Apples','sup-1'),('it-b','Beans','sup-1');");
 const lineA={item_id:'it-a',item_name:'Apples',qty:1,supplier_id:'sup-1',supplier_name:'Market'},lineB={item_id:'it-b',item_name:'Beans',qty:2,supplier_id:'sup-1',supplier_name:'Market'};
 const send=(id,at,lines)=>db.exec(`select app_internal_save_order('${id}','${at}','rozha','${JSON.stringify(lines)}');`);
 const lastOrdered=async()=>Object.fromEntries((await q("select id, last_ordered_at from app_items where id like 'it-%' order by id")).map(r=>[r.id,r.last_ordered_at&&new Date(r.last_ordered_at).toISOString()]));
 await send('lo-1','2026-10-20T08:00:00Z',[lineA,lineB]);await send('lo-2','2026-10-25T08:00:00Z',[lineA]);await send('lo-0','2026-10-10T08:00:00Z',[lineA]);
 assert.deepEqual(await lastOrdered(),{'it-a':'2026-10-25T08:00:00.000Z','it-b':'2026-10-20T08:00:00.000Z'},'an older order saved later does not move the date back');
 await db.exec("select app_internal_delete_order('lo-2','rozha','r-phone');");
 assert.deepEqual(await lastOrdered(),{'it-a':'2026-10-20T08:00:00.000Z','it-b':'2026-10-20T08:00:00.000Z'},'undoing the newest order goes back to the one before');
 const catalog=(await q("select app_internal_catalog_report('2026-10-01T00:00:00Z') as r"))[0].r;
 assert.deepEqual([catalog.items['it-a'].orders,Number(catalog.items['it-a'].qty),catalog.items['it-b'].orders,catalog.suppliers['sup-1'].orders,catalog.suppliers['sup-1'].lines],[2,2,1,2,3]);
 // F13: undoing an order after older orders were cleared goes back to the date the item had before it.
 await db.exec("delete from app_orders where id in ('lo-0','lo-1');");   // the monthly clean-up removed them
 await send('lo-3','2026-10-26T08:00:00Z',[lineB]);
 await db.exec("select app_internal_delete_order('lo-3','rozha','r-phone');");
 assert.equal((await lastOrdered())['it-b'],'2026-10-20T08:00:00.000Z','the earlier date survives even though its order is gone');
 // F13: deleting an item and restoring it with Undo keeps its "last ordered" date.
 const del=(await q("select app_internal_item_undo('it-b','rozha','r-phone',false) as r"))[0].r;
 await q(`select app_internal_item_undo('${del.undoId}','rozha','r-phone',true)`);
 assert.equal((await lastOrdered())['it-b'],'2026-10-20T08:00:00.000Z','Undo brings back the date too');
 // An edit of only the note, or only "available", keeps the name (it used to fail without one).
 await db.exec(`select app_internal_catalog_change('items','it-a','{"id":"it-a","note":"only the note","partial":true}'::jsonb,'rozha','r-phone');
   select app_internal_catalog_change('items','it-a','{"id":"it-a","available":false,"partial":true}'::jsonb,'rozha','r-phone');
   select app_internal_catalog_change('suppliers','sup-1','{"id":"sup-1","phone":"07501112222","partial":true}'::jsonb,'rozha','r-phone');`);
 assert.deepEqual((await q("select name,note,available from app_items where id='it-a'"))[0],{name:'Apples',note:'only the note',available:false});
 assert.equal((await q("select name from app_suppliers where id='sup-1'"))[0].name.length>0,true,'the supplier keeps its name');
 await db.exec("update app_items set available=true, note=null where id='it-a';");
 // An edit of a few fields never brings back something deleted on another phone.
 await assert.rejects(db.exec(`select app_internal_catalog_change('items','it-gone','{"id":"it-gone","note":"x","partial":true}'::jsonb,'rozha','r-phone');`),/catalog_gone/);
 assert.equal((await q("select count(*)::int as n from app_items where id='it-gone'"))[0].n,0);
 // Deleting an order corrects its finished month's summary, only while that whole month's orders are still kept.
 const lastMonth=(await q("select to_char(date_trunc('month',(now() at time zone 'Asia/Baghdad') - interval '1 month'),'YYYY-MM') as m"))[0].m;
 const oldest=(await q("select to_char(date_trunc('month',(now() at time zone 'Asia/Baghdad') - interval '4 months'),'YYYY-MM') as m"))[0].m;
 await db.exec(`delete from app_month_summaries where month in ('${lastMonth}','${oldest}');
  insert into app_month_summaries(month,data) values('${lastMonth}','{"orders":9}'),('${oldest}','{"orders":9}');
  insert into app_orders(id,status,sent_at,sent_by) values('sum-new','sent','${lastMonth}-10T09:00:00Z','rozha'),('sum-new2','sent','${lastMonth}-11T09:00:00Z','rozha'),('sum-old','sent','${oldest}-10T09:00:00Z','rozha');
  select app_internal_delete_order('sum-new','rozha','r-phone'); select app_internal_delete_order('sum-old','rozha','r-phone');`);
 const summaryOf=async m=>(await q(`select (data->>'orders')::int as n from app_month_summaries where month='${m}'`))[0].n;
 assert.equal(await summaryOf(oldest),9,'a month partly past 60 days keeps its summary');
 await db.exec("delete from app_orders where id='sum-new2';");
 // F06: an edit that sends only some fields leaves the others as they are (another phone's newer note stays).
 await db.exec("update app_items set note='newer note from the other phone' where id='it-b';");
 await db.exec(`select app_internal_catalog_change('items','it-b','{"id":"it-b","name":"Green beans"}'::jsonb,'rozha','r-phone');`);
 assert.deepEqual((await q("select name,note,supplier_id from app_items where id='it-b'"))[0],{name:'Green beans',note:'newer note from the other phone',supplier_id:'sup-1'});
 await db.exec("update app_suppliers set phone='0750 111 2222' where id='sup-1';");
 await db.exec(`select app_internal_catalog_change('suppliers','sup-1','{"id":"sup-1","name":"Main market"}'::jsonb,'rozha','r-phone');`);
 assert.deepEqual((await q("select name,phone from app_suppliers where id='sup-1'"))[0],{name:'Main market',phone:'0750 111 2222'});
 // Ricotta Assistant's usage by kind, for Rozha only.
 for(const model of ['pending:chat','pending:transcribe','pending:transfer']) await db.exec(`select app_internal_reserve_assistant('y-phone','yunis','${model}',50,100);`);
 await assert.rejects(db.exec("insert into app_assistant_usage(device_id,account,model,kind) values('y-phone','yunis','m','image');"),/kind_check/);
 await assert.rejects(q("select app_internal_rico_usage('yunis',now()-interval '1 day')"),/Forbidden/);
 const rico=(await q("select app_internal_rico_usage('rozha',now()-interval '1 day') as r"))[0].r;
 assert.deepEqual([rico.kinds,rico.people,rico.thisHour],[{chat:1,voice:1,transfer:1},{yunis:3},3]);
 // How each of Ricotta Assistant's AIs answered last: one row per AI, server only.
 await db.exec("insert into app_ai_status(provider,state) values('anthropic','no_funds') on conflict (provider) do update set state=excluded.state;");
 await db.exec("insert into app_ai_status(provider,state) values('anthropic','working') on conflict (provider) do update set state=excluded.state;");
 assert.deepEqual(await q("select provider,state from app_ai_status"),[{provider:'anthropic',state:'working'}]);
 await assert.rejects(db.exec("insert into app_ai_status(provider,state) values('openai','working');"),/provider_check/);
 await assert.rejects(db.exec("insert into app_ai_status(provider,state) values('groq','sleepy');"),/state_check/);
 assert.equal((await q("select has_table_privilege('anon','app_ai_status','select') as a, has_table_privilege('authenticated','app_ai_status','select') as b"))[0].a,false,'the browser cannot read AI states');
 // Ricotta Assistant's own orders (TEST): kept apart from the kitchen's orders, server only.
 await db.exec(`insert into app_rico_orders(account,supplier_id,supplier_name,lines,reason,status,message_ids) values('rozha','sup-1','Bakery','[{"name":"Bread","qty":24,"unit":"piece"}]','usual amounts','sent','{wamid.1}');`);
 assert.deepEqual((await q("select status,test from app_rico_orders"))[0],{status:'sent',test:true},'Ricotta Assistant orders are test orders by default');
 await assert.rejects(db.exec("insert into app_rico_orders(account,supplier_name,lines,status) values('rozha','Bakery','[]','sent');"),/lines_check/,'an order needs lines');
 await assert.rejects(db.exec(`insert into app_rico_orders(account,supplier_name,lines,status) values('rozha','Bakery','[{"qty":1}]','queued');`),/status_check/);
 assert.equal((await q("select has_table_privilege('authenticated','app_rico_orders','select') as a"))[0].a,false,'the browser cannot read them');
 // F09/F10: Ricotta Assistant's sends are written down and their slots reserved in one locked step.
 const reserve=async(key,parts=1)=>(await q(`select app_internal_rico_send_reserve('rozha','${key.padEnd(64,'0')}','sup-1','Bakery','[{"name":"Bread","qty":1,"unit":"piece"}]','usual','[TEST] Bakery',${parts},20) as r`))[0].r;
 await db.exec("delete from app_rico_orders;");
 const first=await reserve('a');
 assert.ok(first.id,'the first send is written down as pending');
 assert.equal((await q(`select status from app_rico_orders where id=${first.id}`))[0].status,'pending');
 assert.equal((await reserve('a')).duplicate,true,'the same order again is the earlier result');
 await db.exec(`update app_rico_orders set status='failed' where id=${first.id};`);
 assert.ok((await reserve('a')).id,'after a clear failure it may go again');
 assert.equal((await reserve('b',20)).limited,true,'20 more parts would pass 20 an hour (one is pending)');
 assert.ok((await reserve('c',19)).id);
 assert.equal((await reserve('d')).limited,true,'the hour is full');
 await assert.rejects(q(`select app_internal_rico_send_reserve('rozha','short','s','S','[]','',null,1,20)`),/Invalid send/);
 await assert.rejects(db.exec(`insert into app_rico_orders(account,supplier_name,lines,status) values('rozha','B','[{"q":1}]','queued');`),/status_check/);
 await db.exec("delete from app_rico_orders;");
 // Owner review keeps its dedupe guard beyond the legacy 15-minute test-send window.
 await db.exec(`insert into app_rico_orders(account,supplier_name,lines,reason,status,idem_key,created_at)
   values ('rozha','Bakery','[{"qty":1}]','WhatsApp owner review','uncertain',repeat('e',64),now()-interval '20 minutes');`);
 await assert.rejects(db.exec(`insert into app_rico_orders(account,supplier_name,lines,reason,status,idem_key)
   values ('rozha','Bakery','[{"qty":1}]','WhatsApp owner review','pending',repeat('e',64));`),/owner_review_idem_idx/);
 await db.exec("delete from app_rico_orders;");
 await assert.rejects(db.exec(`insert into app_rico_routines(account,kind,text,time,days,supplier_ids,whatsapp_review)
   values('yunis','prepare_order','fixture','08:00',array[1],array['sup-1'],true);`),/owner_whatsapp_review_check/);
 // F20: Admin's AI totals come from each reply's tries; a voice message read by Gemini counts as Gemini.
 await db.exec(`insert into app_assistant_usage(device_id,account,model,kind,input_tokens,output_tokens,attempts) values
  ('r-phone','rozha','gemini-3.5-flash','chat',150,12,'[{"provider":"anthropic","model":"claude-haiku-5-5","input":100,"output":0,"answered":false,"outcome":"busy"},{"provider":"gemini","model":"gemini-3.5-flash","input":50,"output":12,"answered":true,"outcome":"working"}]'),
  ('r-phone','rozha','transcribe:gemini-3.5-flash-lite','voice',0,0,null);`);
 const ai=(await q("select app_internal_ai_usage(now()-interval '1 day') as r"))[0].r;
 assert.deepEqual(ai.anthropic,{calls:0,input:100,output:0},'a failed try counts its tokens but not a reply');
 assert.equal(ai.gemini.calls,2,'the answered try and the voice message are Gemini');
 // Ricotta Assistant's test orders follow the wipe day: nothing on an ordinary night, older than 60 days on the day.
 await db.exec(`insert into app_rico_orders(account,supplier_name,lines,status,created_at) values
   ('rozha','Old','[{"name":"x","qty":1,"unit":"kg"}]','sent',now()-interval '61 days'),('rozha','Recent','[{"name":"x","qty":1,"unit":"kg"}]','sent',now()-interval '59 days');`);
 await db.exec("select app_internal_cleanup();");
 assert.equal((await q("select count(*)::int as n from app_rico_orders"))[0].n,2,'an ordinary night deletes nothing');
 await db.exec("update app_wipe set next_wipe=(now() at time zone 'Asia/Baghdad')::date; select app_internal_cleanup();");
 assert.deepEqual((await q("select supplier_name from app_rico_orders order by 1")).map(r=>r.supplier_name),['Recent'],'the wipe day takes the 61-day one and keeps the 59-day one');
 await db.exec("delete from app_rico_orders;");
 // Restore: a daily copy, 7 days kept, brings back only what is gone; PIN is checked by the API.
 await db.exec(`insert into app_units(id,en) values('bk-u','kg') on conflict do nothing;
   insert into app_suppliers(id,name) values('bk-s','Backup supplier');
   insert into app_items(id,name,unit_id,supplier_id,note) values('bk-i','Backup item','bk-u','bk-s','Cold room');
   insert into app_orders(id,status,sent_at,sent_by) values('bk-o','sent',now(),'rozha');
   insert into app_order_lines(order_id,supplier_id,supplier_name,item_id,item_name,unit_id,qty) values('bk-o','bk-s','Backup supplier','bk-i','Backup item','bk-u',5);
   insert into app_backups(day,data) values(current_date-30,'{}');
   select app_internal_make_backup();`);
 assert.equal((await q("select count(*)::int as n from app_backups where day<current_date-20"))[0].n,0,'copies older than 7 days go');
 const copyDay=(await q("select to_char(max(day),'YYYY-MM-DD') as d from app_backups"))[0].d;
 assert.equal((await q("select app_internal_list_backups() as r"))[0].r[0].day,copyDay,'the list says what is kept');
 await db.exec("delete from app_orders where id='bk-o'; delete from app_items where id='bk-i'; delete from app_suppliers where id='bk-s'; update app_units set en='changed' where id='bk-u';");
 await assert.rejects(q(`select app_internal_restore_backup('${copyDay}','yunis','d')`),/Forbidden/,'only Rozha restores');
 const restored2=(await q(`select app_internal_restore_backup('${copyDay}','rozha','r-phone') as r`))[0].r;
 assert.ok(restored2.orders===1&&restored2.items===1&&restored2.suppliers===1,'what was deleted comes back');
 assert.equal((await q("select count(*)::int as n from app_order_lines where order_id='bk-o'"))[0].n,1,'with its lines');
 assert.equal((await q("select note from app_items where id='bk-i'"))[0].note,'Cold room');
 assert.equal((await q("select en from app_units where id='bk-u'"))[0].en,'changed','what exists now is not changed');
 assert.equal((await q("select app_internal_restore_backup('1999-01-01','rozha','d') as r"))[0].r.error,'not_found');
 for(const t of ['app_backups','app_rico_rules']) assert.equal((await q(`select has_table_privilege('anon','${t}','select') as a`))[0].a,false,t+' is closed to the browser roles');
 await db.exec("delete from app_order_lines where order_id='bk-o'; delete from app_orders where id='bk-o'; delete from app_items where id='bk-i'; delete from app_suppliers where id='bk-s'; delete from app_units where id='bk-u'; delete from app_backups; delete from app_audit_events where entity_type='backup';");
 // Health Check reads the database itself.
 await assert.rejects(q("select app_internal_diagnostics('yunis')"),/Forbidden/);
 const health=(await q("select app_internal_diagnostics('rozha') as r"))[0].r;
 assert.deepEqual([health.items,health.suppliers,health.openProblems,health.wrongPins24h,health.database],[2,1,2,2,true]);
 assert.ok('databaseBytes' in health&&'lastOrderAt' in health&&'signedIn' in health);
 // The nightly clean-up shortens the logs but never the time in the app.
 await db.exec("update app_security_events set occurred_at=now()-interval '91 days' where kind='locked'; update app_problem_reports set resolved_at=now()-interval '31 days' where resolved_at is not null; update app_usage_time set day=day-400, updated_at=now()-interval '400 days';");
 await db.exec('select app_internal_cleanup();');
 assert.equal((await q("select count(*)::int as n from app_security_events where kind='locked'"))[0].n,0);
 assert.ok((await q("select count(*)::int as n from app_security_events"))[0].n>0,'newer log entries stay');
 assert.deepEqual((await q("select count(*)::int as n, count(*) filter (where resolved_at is null)::int as open from app_problem_reports"))[0],{n:2,open:2},'fixed problems go after 30 days');
 assert.equal((await q("select sum(seconds)::int as s from app_usage_time"))[0].s,stored,'time in the app is never deleted');
 // None of it is reachable from the browser roles.
 for(const role of ['anon','authenticated']){
  for(const t of ['app_security_events','app_problem_reports','app_usage_time','app_usage_batches','app_rico_orders']) assert.equal((await q(`select has_table_privilege('${role}','${t}','select') or has_table_privilege('${role}','${t}','insert') as a`))[0].a,false,role+' '+t);
  for(const s of ['app_security_events_id_seq','app_problem_reports_id_seq']) assert.equal((await q(`select has_sequence_privilege('${role}','${s}','usage') as a`))[0].a,false,role+' '+s);
  for(const f of ['app_internal_security_event(text,text,text,text,jsonb,integer)','app_internal_set_roles(text,text,text[],text)','app_internal_security_summary(text,text,integer,integer)','app_internal_unlock_signin(text,integer,text)','app_internal_report_problems(jsonb,text,text,text,text)','app_internal_add_usage(text,text,text,integer,text)','app_internal_usage_summary(text)','app_internal_catalog_report(timestamptz)','app_internal_rico_usage(text,timestamptz)','app_internal_diagnostics(text)'])
   assert.equal((await q(`select has_function_privilege('${role}','${f}','execute') as a`))[0].a,false,role+' '+f);
 }
 // Live changes: each kind of change moves its own counter, "still here" moves none, and a counter that
 // cannot move never stops the change. The browser roles cannot read them.
 const sig=async()=>Object.fromEntries((await q('select kind,n from app_signals')).map(r=>[r.kind,Number(r.n)]));
 let was=await sig();
 assert.deepEqual(Object.keys(was).sort(),['admin','data','devices','draft','inbox','receipts']);
 await db.exec("insert into app_suppliers(id,name) values('sig-s','Signals');");
 let now=await sig();assert.ok(now.data>was.data && now.devices===was.devices && now.admin===was.admin,'a new supplier is a data change, and only that');
 await db.exec("insert into app_devices(id,account,logged_in,last_seen) values('sig-d','rozha',true,now());");was=await sig();
 await db.exec("update app_devices set last_seen=now()+interval '1 minute', logged_in=true, updated_at=now() where id='sig-d';");
 assert.deepEqual(await sig(),was,'a "still here" from a device changes nothing');
 await db.exec("update app_devices set logged_in=false where id='sig-d';");
 now=await sig();assert.ok(now.devices>was.devices && now.data===was.data,'signing out is a device change');
 await db.exec("update app_accounts set updated_at=now() where id='rozha';");assert.equal((await sig()).data,now.data,'touching an account alone is no change');
 await db.exec("insert into app_security_events(kind,account) values('signin','rozha');");assert.ok((await sig()).admin>now.admin,'the security log is an Admin change');
 await db.exec("alter sequence app_signal_seq rename to app_signal_seq_away;");
 await db.exec("delete from app_suppliers where id='sig-s';");
 await db.exec("alter sequence app_signal_seq_away rename to app_signal_seq;");
 assert.equal((await q("select count(*)::int as n from app_suppliers where id='sig-s'"))[0].n,0,'the change is saved even when its counter cannot move');
 await db.exec("delete from app_devices where id='sig-d'; delete from app_security_events where kind='signin' and device_id is null;");
 for(const role of ['anon','authenticated']){
  assert.equal((await q(`select has_table_privilege('${role}','app_signals','select') as a`))[0].a,false,role+' app_signals');
  assert.equal((await q(`select has_sequence_privilege('${role}','app_signal_seq','usage') as a`))[0].a,false,role+' app_signal_seq');
 }
 // Kitchen notes, repeat orders, the order note, the secret code and the message format left nothing behind.
 for(const t of ['app_notes','app_repeat_orders','app_recovery_tickets']) assert.equal((await q(`select to_regclass('${t}') as t`))[0].t,null,t+' is gone');
 assert.equal((await q("select count(*)::int as n from information_schema.columns where (table_name,column_name) in (('app_accounts','message_format'),('app_orders','note'),('app_order_drafts','note'))"))[0].n,0);
 assert.equal((await q("select count(*)::int as n from pg_proc where proname in ('app_internal_set_credentials','app_internal_check_recovery_name','app_internal_set_recovery_name','app_internal_patch_draft_note','app_internal_save_order_note')"))[0].n,0);
 await db.exec('select app_internal_cleanup();');
 // Exercise schema-only restore to another empty database, without business data.
 const restored=new PGlite({extensions:{pgcrypto}});await restored.exec('create role anon;create role authenticated;create role service_role;');await restored.exec(fs.readFileSync('supabase/baseline.sql','utf8'));for(const sql of migrations) await restored.exec(sql);await restored.close();
 await db.close();console.log('Database smoke: PASS (every migration, PIN change, month boundary, retained October data, cascades, audit rollback, logout, chat ownership, idempotent orders, streak, undo window, permissions, leftovers removed, workplace item list, security log, roles, problem reports, time in the app by day, week and month, live change signals, one-name units, last ordered (and Undo keeps it), edits that change only the fields sent, Ricotta Assistant usage, Ricotta Assistant send reservations (duplicates, hourly limit), no extra time for bursts, usage batches counted once, 90-day clean-up, AI totals per try, Health Check, schema restore)');
})().catch(e=>{console.error(e);process.exitCode=1});
