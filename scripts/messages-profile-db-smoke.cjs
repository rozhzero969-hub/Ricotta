/* The 2026-12-24 migrations on a real Postgres (PGlite): a photo or a voice message in a chat, and the few words on a profile. */
const fs = require('node:fs'), assert = require('node:assert/strict');
const {PGlite} = require('@electric-sql/pglite'), {pgcrypto} = require('@electric-sql/pglite/contrib/pgcrypto');
(async()=>{
  const db = new PGlite({extensions:{pgcrypto}}), no = (s, re)=>assert.rejects(()=>db.exec(s), re), sql = f=>fs.readFileSync('supabase/' + f, 'utf8');
  await db.exec('create role anon;create role authenticated;create role service_role;');
  await db.exec(sql('baseline.sql'));
  for(const f of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()) await db.exec(sql('migrations/' + f));
  for(const f of ['20261224010000_message_media.sql', '20261224020000_profile_bio.sql']) await db.exec(sql('migrations/' + f));   // again: no harm
  await db.exec("insert into app_accounts(id,name,pin_hash) values('rozha','Rozh','x'),('yunis','Yunis','x') on conflict do nothing");
  const add = (body, media)=>`insert into app_messages(from_account,to_account,body,media) values('rozha','yunis','${body}',${media ? `'${JSON.stringify(media)}'` : 'null'})`;
  const photo = {kind:'photo', path:'rozha-yunis/0123456789.jpg', w:10, h:10};
  await db.exec(add('hello')); await db.exec(add('', photo)); await db.exec(add('', {...photo, kind:'voice'}));
  await no(add(''), /body_check/); await no(add('', {...photo, kind:'file'}), /media_check/); await no(add('', {kind:'photo'}), /media_check/);
  await db.exec("update app_accounts set bio='Keeps the kitchen running' where id='yunis'"); await db.exec("update app_accounts set bio=null where id='yunis'");
  await no("update app_accounts set bio='' where id='yunis'", /bio_valid/); await no("update app_accounts set bio=repeat('a',161) where id='yunis'", /bio_valid/);
  await db.close(); console.log('Messages and profiles database PASS: photo and voice messages, the bio, runs twice');
})().catch(e=>{ console.error(e); process.exitCode = 1; });
