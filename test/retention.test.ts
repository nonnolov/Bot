import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {PostgresStore} from '../src/postgres-store.js';
import {performMaintenance,restoreBackup,oneMonthBefore} from '../src/retention.js';

test('calendar month cutoff handles month ends',()=>{
 assert.equal(new Date(oneMonthBefore(Date.UTC(2026,2,31,12))).toISOString(),'2026-02-28T12:00:00.000Z');
 assert.equal(new Date(oneMonthBefore(Date.UTC(2026,1,28,18))).toISOString(),'2026-01-31T18:00:00.000Z');
});
test('backup can restore data while cleanup keeps active and uncertain work',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bot-retention-'));const sql=new PGlite();const target=new PGlite();
 try{
  const db=await PostgresStore.create(sql);await PostgresStore.create(target);
  const now=Date.UTC(2026,4,15);const old=Date.UTC(2026,0,1);
  await db.add('g','old','role','mod','expired',old,old+60000);await db.finish(1,old+60000);
  await db.add('g','active','role','mod','permanent',old,null);
  await db.beginOperation('pending','g','pending','mod','ban','pending',old,null);
  await db.event('g','normal','เตะ','mod','reason');await sql.query('UPDATE bot_private.events SET created_at=$1,recorded_at=$1',[old]);
  await sql.query("SELECT setval('bot_private.punishments_id_seq',500,true)");
  const file=await performMaintenance(sql,dir,now);
  assert.match(await readFile(file,'utf8'),/expired/);
  assert.equal((await db.history('g','old')).length,0);
  assert.equal((await db.active('g','active',now)).length,1);
  assert.equal((await db.pendingOperations()).length,1);
  await restoreBackup(target,file);
  assert.equal((await target.query('SELECT * FROM bot_private.punishments')).rows.length,2);
  assert.equal((await target.query('SELECT * FROM bot_private.events')).rows.length,1);
  assert.equal(Number((await target.query<{value:string}>("SELECT nextval('bot_private.punishments_id_seq') AS value")).rows[0].value),501);
 } finally {await sql.close();await target.close();await rm(dir,{recursive:true,force:true});}
});
test('never deletes when backup destination fails',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bot-retention-'));const sql=new PGlite();try{const db=await PostgresStore.create(sql);await db.event('g','u','เตะ','m','reason');await sql.query('UPDATE bot_private.events SET created_at=1');
 const file=join(dir,'file');await writeFile(file,'x');await assert.rejects(performMaintenance(sql,join(file,'not-a-directory'),Date.UTC(2026,4,15)));
 assert.equal((await db.history('g','u')).length,1);}finally{await sql.close();await rm(dir,{recursive:true,force:true});}
});
test('rolls back cleanup if the database fails after backup',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bot-retention-'));const sql=new PGlite();
 try{const db=await PostgresStore.create(sql);await db.event('g','u','เตะ','m','reason');await sql.query('UPDATE bot_private.events SET created_at=1,recorded_at=1');
  await assert.rejects(performMaintenance({query:(text,params)=>text.startsWith('DELETE FROM events')?Promise.reject(new Error('simulated database failure')):sql.query(text,params)},dir,Date.UTC(2026,4,15)));
  assert.equal((await db.history('g','u')).length,1);assert.equal((await readdir(dir)).filter(name=>name.endsWith('.jsonl')).length,1);
 }finally{await sql.close();await rm(dir,{recursive:true,force:true});}
});
test('retains recently completed, pending and unknown-old punishments',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bot-retention-'));const sql=new PGlite();
 try {const db=await PostgresStore.create(sql);const now=Date.UTC(2026,4,15),old=Date.UTC(2026,0,1),recent=Date.UTC(2026,4,1);
  await db.add('g','recent','r','m','r',old,old+1);await db.finish(1,recent);
  await db.add('g','unknown','r','m','r',old,old+1);await sql.query('UPDATE bot_private.punishments SET finished=1 WHERE user_id=$1',['unknown']);
  await db.addTimedBan('pending-ban','g','pending','m','r',old,old+1);
  await db.beginOperation('pending-operation','g','pending','m','ban','r',old,old+1);
  await db.beginOperation('finished-ban','g','former','m','ban','r',old,old+1);
  await db.addTimedBan('finished-ban','g','former','m','r',old,old+1);
  await db.completeOperation('finished-ban');await db.finishTimedBan('finished-ban','finished',old+1);
  await sql.query('UPDATE bot_private.moderation_operations SET resolved_at=$1 WHERE id=$2',[old+1,'finished-ban']);
  await sql.query('UPDATE bot_private.events SET recorded_at=$1 WHERE user_id=$2',[old,'former']);
  await db.recordAudit('unreported','g','audited','เตะ','mod','reason',old,null);
  await sql.query('UPDATE bot_private.events SET recorded_at=$1 WHERE user_id=$2',[old,'audited']);
  await db.recordAudit('reported','g','reported','เตะ','mod','reason',old,null);await db.finishAudit('reported');
  await sql.query('UPDATE bot_private.audit_events SET delivered_at=$1 WHERE id=$2',[old,'reported']);
  await sql.query('UPDATE bot_private.events SET recorded_at=$1 WHERE user_id=$2',[old,'reported']);
  await db.beginOperation('long-timeout','g','timeout-user','m','timeout','keep reason',old,recent);
  await db.completeOperation('long-timeout');await sql.query('UPDATE bot_private.moderation_operations SET resolved_at=$1 WHERE id=$2',[old,'long-timeout']);
  await db.beginOperation('permanent-ban','g','permanent-user','m','ban','keep ban',old,null);
  await db.completeOperation('permanent-ban');await sql.query('UPDATE bot_private.moderation_operations SET resolved_at=$1 WHERE id=$2',[old,'permanent-ban']);
  const serverRecorded=Date.UTC(2026,2,30);
  await db.beginOperation('skewed-timeout','g','skewed-user','m','timeout','keep skewed',old,old+28*86400000);
  await db.completeOperation('skewed-timeout');await sql.query('UPDATE bot_private.moderation_operations SET resolved_at=$1 WHERE id=$2',[serverRecorded,'skewed-timeout']);
  await sql.query('UPDATE bot_private.events SET recorded_at=$1 WHERE user_id=$2',[serverRecorded,'skewed-user']);
  await db.beginOperation('late-ban','g','late-ban-user','m','ban','keep late ban',old,old+1);
  await db.addTimedBan('late-ban','g','late-ban-user','m','keep late ban',old,old+1);
  await db.completeOperation('late-ban');await db.finishTimedBan('late-ban','finished',recent);
  await sql.query('UPDATE bot_private.moderation_operations SET resolved_at=$1 WHERE id=$2',[old,'late-ban']);
  await db.beginOperation('late-role','g','late-role-user','m','role','keep late role',old,old+1,'role');
  await db.completeOperation('late-role');await sql.query('UPDATE bot_private.moderation_operations SET resolved_at=$1 WHERE id=$2',[old,'late-role']);
  await sql.query('UPDATE bot_private.punishments SET finished=1,finished_at=$1 WHERE user_id=$2',[recent,'late-role-user']);
  await db.event('g','permanent','แบน','m','r');await sql.query('UPDATE bot_private.events SET created_at=$1 WHERE user_id=$2',[old,'permanent']);
  await performMaintenance(sql,dir,now);
  assert.equal((await db.history('g','recent')).length,1);
  assert.equal((await db.history('g','unknown')).length,1);
  assert.equal((await db.pendingTimedBan('pending-ban'))?.user_id,'pending');
  assert.equal((await db.pendingOperations()).length,1);
  assert.equal((await db.history('g','permanent')).length,1);
  assert.equal((await db.history('g','former')).length,0);
  assert.equal((await db.history('g','audited')).length,1);
  assert.equal((await db.history('g','reported')).length,0);
  assert.equal(await db.recordAudit('reported','g','reported','เตะ','mod','reason',old,null),false);
  const kept=await sql.query<{id:string;reason:string}>('SELECT id,reason FROM bot_private.moderation_operations WHERE id IN ($1,$2) ORDER BY id',['long-timeout','permanent-ban']);
  assert.deepEqual(kept.rows.map(row=>row.reason),['keep reason','keep ban']);
  assert.equal((await db.history('g','skewed-user')).length,1);
  const skewed=await sql.query<{reason:string}>('SELECT reason FROM bot_private.moderation_operations WHERE id=$1',['skewed-timeout']);assert.equal(skewed.rows[0].reason,'keep skewed');
  const late=await sql.query<{reason:string}>('SELECT reason FROM bot_private.moderation_operations WHERE id IN ($1,$2) ORDER BY id',['late-ban','late-role']);
  assert.deepEqual(late.rows.map(row=>row.reason),['keep late ban','keep late role']);
  const before=await sql.query<{version:string}>("SELECT xmin::text AS version FROM bot_private.audit_events WHERE id='reported'");
  await performMaintenance(sql,dir,now+1000);
  const after=await sql.query<{version:string}>("SELECT xmin::text AS version FROM bot_private.audit_events WHERE id='reported'");
  assert.equal(after.rows[0].version,before.rows[0].version);
 }finally{await sql.close();await rm(dir,{recursive:true,force:true});}
});
test('rejects corrupt backup without writing data',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bot-retention-'));const sql=new PGlite();const target=new PGlite();
 try{await PostgresStore.create(sql);await PostgresStore.create(target);const file=await performMaintenance(sql,dir,Date.now());
  const text=await readFile(file,'utf8');await writeFile(file,text.replace('table_end','table_bad'));
  await assert.rejects(restoreBackup(target,file));assert.equal((await target.query('SELECT * FROM bot_private.events')).rows.length,0);
 }finally{await sql.close();await target.close();await rm(dir,{recursive:true,force:true});}
});
test('restore refuses a nonempty target and keeps its existing data',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bot-retention-'));const sql=new PGlite();const target=new PGlite();
 try{await PostgresStore.create(sql);const db=await PostgresStore.create(target);await db.setLogChannel('existing','channel');
  const file=await performMaintenance(sql,dir,Date.now());await assert.rejects(restoreBackup(target,file),/must be empty/);
  assert.equal((await db.config('existing')).log_channel,'channel');
 }finally{await sql.close();await target.close();await rm(dir,{recursive:true,force:true});}
});
test('backup and restore preserve every staff role across pages',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bot-retention-'));const sql=new PGlite();const target=new PGlite();
 try{await PostgresStore.create(sql);await PostgresStore.create(target);
  await sql.query("INSERT INTO bot_private.staff_roles(guild_id,role_id) SELECT 'same-guild',i::text FROM generate_series(1,510) AS i");
  const file=await performMaintenance(sql,dir,Date.now());await restoreBackup(target,file);
  const result=await target.query<{count:string}>('SELECT COUNT(*)::text AS count FROM bot_private.staff_roles');assert.equal(Number(result.rows[0].count),510);
 }finally{await sql.close();await target.close();await rm(dir,{recursive:true,force:true});}
});
test('summons channel survives backup and old backups without it remain restorable',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bot-summons-backup-'));const source=new PGlite();const target=new PGlite();const oldTarget=new PGlite();
 try{
  const db=await PostgresStore.create(source);const restored=await PostgresStore.create(target);const old=await PostgresStore.create(oldTarget);
  await db.configureSummonsChannel('g','summons');await db.configureEventChannel('g','event-room');await source.query("INSERT INTO bot_private.staff_application_settings(guild_id,panel_channel,category_id,staff_role,panel_message,archive_category) VALUES('g','p','c','r','m','a')");await source.query("INSERT INTO bot_private.voice_invite_settings(guild_id,panel_channel,output_channel,role_id,panel_message) VALUES('g','panel','out','role','msg')");await source.query("INSERT INTO bot_private.voice_invite_cooldowns(guild_id,user_id,request_id,created_at) VALUES('g','u','i',$1)",[Date.now()]);await source.query("INSERT INTO bot_private.message_letters(id,guild_id,channel_id,log_channel_id,sender_id,recipient_id,message_id,created_at) VALUES('letter','g','c','l','s','r','m',$1)",[Date.now()]);await source.query("INSERT INTO bot_private.point_grants(id,guild_id,user_id,actor_id,amount_milli,created_at) VALUES('grant','g','u','a',1250,$1)",[Date.now()]);const file=await performMaintenance(source,dir,Date.now());
  await restoreBackup(target,file);assert.equal(await restored.summonsChannel('g'),'summons');assert.equal(await restored.eventChannel('g'),'event-room');assert.equal((await target.query('SELECT * FROM bot_private.staff_application_settings')).rows.length,1);assert.equal((await target.query('SELECT * FROM bot_private.voice_invite_settings')).rows.length,1);assert.equal((await target.query('SELECT * FROM bot_private.voice_invite_cooldowns')).rows.length,1);assert.equal((await target.query('SELECT * FROM bot_private.message_letters')).rows.length,1);assert.equal((await target.query('SELECT * FROM bot_private.point_grants')).rows.length,1);
  const lines=(await readFile(file,'utf8')).trimEnd().split('\n').map(line=>JSON.parse(line)).filter(line=>line.table!=='coin_transfers'&&!String(line.table).startsWith('quiz_')&&line.type!=='footer'&&line.table!=='point_grants'&&line.table!=='message_letters'&&line.table!=='voice_invite_settings'&&line.table!=='voice_invite_cooldowns'&&line.table!=='staff_application_settings');
  lines[0].version=5;for(const line of lines)if(line.type==='row'&&line.table==='config'){delete line.row.summons_channel;delete line.row.event_announcement_channel;}
  const body=lines.map(line=>JSON.stringify(line)+'\n').join('');const oldFile=join(dir,'v5.jsonl');
  await writeFile(oldFile,body+JSON.stringify({type:'footer',sha256:createHash('sha256').update(body).digest('hex')})+'\n');
  await restoreBackup(oldTarget,oldFile);assert.equal(await old.summonsChannel('g'),null);
 }finally{await source.close();await target.close();await oldTarget.close();await rm(dir,{recursive:true,force:true});}
});
test('new backups preserve point balances and version-1 backups remain restorable',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bot-points-backup-'));const source=new PGlite();const target=new PGlite();const oldTarget=new PGlite();
 try{await PostgresStore.create(source);await PostgresStore.create(target);await PostgresStore.create(oldTarget);
  await source.query("INSERT INTO bot_private.voice_rates(guild_id,rate_milli) VALUES('g',750)");
  await source.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,point_units,time_ms,tokens,session_id,credit_seq) VALUES('g','u',123456,123,2,'session',1)");
  await source.query("INSERT INTO bot_private.bot_admin_roles(guild_id,role_id) VALUES('g','admin')");
  const file=await performMaintenance(source,dir,Date.now());await restoreBackup(target,file);
  assert.equal((await target.query('SELECT * FROM bot_private.voice_accounts')).rows.length,1);
  assert.equal((await target.query('SELECT * FROM bot_private.bot_admin_roles')).rows.length,1);
  const lines=(await readFile(file,'utf8')).trimEnd().split('\n').map(line=>JSON.parse(line));
  const oldLines=lines.filter(line=>line.table!=='coin_transfers'&&!String(line.table).startsWith('quiz_')&&line.type!=='footer'&&!['voice_rates','voice_accounts','bot_admin_roles','gacha_settings','gacha_exchanges','gacha_pity','gacha_draws','lottery_settings','lottery_rounds','lottery_tickets','point_grants','message_letters','voice_invite_settings','voice_invite_cooldowns','staff_application_settings'].includes(line.table));oldLines[0].version=1;
  const body=oldLines.map(line=>JSON.stringify(line)+'\n').join('');const hash=createHash('sha256').update(body).digest('hex');
  const oldFile=join(dir,'old.jsonl');await writeFile(oldFile,body+JSON.stringify({type:'footer',sha256:hash})+'\n');
  await restoreBackup(oldTarget,oldFile);assert.equal((await oldTarget.query('SELECT * FROM bot_private.voice_accounts')).rows.length,0);
  const version2=lines.filter(line=>line.table!=='coin_transfers'&&!String(line.table).startsWith('quiz_')&&line.type!=='footer'&&!['gacha_settings','gacha_exchanges','gacha_pity','gacha_draws','lottery_settings','lottery_rounds','lottery_tickets','point_grants','message_letters','voice_invite_settings','voice_invite_cooldowns','staff_application_settings'].includes(line.table));version2[0].version=2;for(const line of version2)if(line.type==='row'&&line.table==='voice_rates'){delete line.row.event_multiplier;delete line.row.event_end;delete line.row.event_media_multiplier;delete line.row.event_channel;delete line.row.event_notice;}
  const v2Body=version2.map(line=>JSON.stringify(line)+'\n').join('');const v2File=join(dir,'v2.jsonl');await writeFile(v2File,v2Body+JSON.stringify({type:'footer',sha256:createHash('sha256').update(v2Body).digest('hex')})+'\n');
  const v2Target=new PGlite();try{await PostgresStore.create(v2Target);await restoreBackup(v2Target,v2File);assert.equal((await v2Target.query('SELECT * FROM bot_private.voice_accounts')).rows.length,1);}finally{await v2Target.close();}
 }finally{await source.close();await target.close();await oldTarget.close();await rm(dir,{recursive:true,force:true});}
});
test('refuses to back up or delete when row level security could hide records',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bot-retention-'));const sql=new PGlite();
 try{await PostgresStore.create(sql);await sql.query('CREATE ROLE limited_reader');
  await sql.query('GRANT USAGE ON SCHEMA bot_private TO limited_reader');
  await sql.query('GRANT SELECT ON ALL TABLES IN SCHEMA bot_private TO limited_reader');
  await sql.query('ALTER TABLE bot_private.events ENABLE ROW LEVEL SECURITY');
  await sql.query('SET ROLE limited_reader');
  await assert.rejects(performMaintenance(sql,dir,Date.now()),/full backup access/);
 }finally{await sql.close();await rm(dir,{recursive:true,force:true});}
});
test('refuses cleanup when the database schema contains unknown columns',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bot-retention-'));const sql=new PGlite();
 try{const db=await PostgresStore.create(sql);await db.event('g','u','เตะ','m','reason');await sql.query('ALTER TABLE bot_private.events ADD COLUMN extra_info TEXT');
  await assert.rejects(performMaintenance(sql,dir,Date.now()),/Unexpected database columns/);
  assert.equal((await db.history('g','u')).length,1);
 }finally{await sql.close();await rm(dir,{recursive:true,force:true});}
});
