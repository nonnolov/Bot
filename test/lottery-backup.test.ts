import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {PostgresStore} from '../src/postgres-store.js';
import {performMaintenance,restoreBackup} from '../src/retention.js';

test('backup preserves active lotteries and restores older version 3 files',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'lottery-backup-'));const source=new PGlite(),target=new PGlite(),legacy=new PGlite(),v4Target=new PGlite();
 try{await PostgresStore.create(source);await PostgresStore.create(target);await PostgresStore.create(legacy);await PostgresStore.create(v4Target);
  await source.query("INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','c',1,50)");
  await source.query("INSERT INTO bot_private.lottery_rounds(guild_id,draw_date,cutoff,channel_id) VALUES('g','2026-11-07',1,'c')");
  await source.query("INSERT INTO bot_private.lottery_rounds(guild_id,draw_date,cutoff,channel_id) VALUES('g','2099-01-01',$1,'c')",[Date.now()+86400000]);
  await source.query("INSERT INTO bot_private.lottery_tickets(id,guild_id,draw_date,user_id,number,price,reward,created_at) VALUES('i','g','2026-11-07','u','09',1,50,1)");
  const file=await performMaintenance(source,dir,Date.now());await restoreBackup(target,file);
  assert.equal((await target.query('SELECT * FROM bot_private.lottery_tickets')).rows.length,1);
  const rounds=(await target.query<{draw_date:string;announcement:string;status:string}>('SELECT draw_date,announcement,status FROM bot_private.lottery_rounds ORDER BY draw_date')).rows;
  assert.deepEqual(rounds.map(row=>[row.status,row.announcement]),[['recovery','review'],['recovery','review']]);
  assert.equal((await source.query('SELECT * FROM bot_private.lottery_tickets')).rows.length,1);
  const v4Lines=(await readFile(file,'utf8')).trimEnd().split('\n').map(line=>JSON.parse(line)).filter(line=>line.table!=='coin_transfers'&&!String(line.table).startsWith('quiz_')&&line.type!=='footer'&&line.table!=='point_grants'&&line.table!=='message_letters'&&line.table!=='voice_invite_settings'&&line.table!=='voice_invite_cooldowns'&&line.table!=='staff_application_settings');v4Lines[0].version=4;for(const item of v4Lines)if(item.type==='row'&&item.table==='lottery_settings'){delete item.row.panel_channel;delete item.row.panel_message;}
  const v4Body=v4Lines.map(line=>JSON.stringify(line)+'\n').join('');const v4File=join(dir,'v4.jsonl');await writeFile(v4File,v4Body+JSON.stringify({type:'footer',sha256:createHash('sha256').update(v4Body).digest('hex')})+'\n');
  await restoreBackup(v4Target,v4File);const v4Settings=(await v4Target.query<{panel_channel:string|null;panel_message:string|null}>('SELECT panel_channel,panel_message FROM bot_private.lottery_settings')).rows[0];assert.equal(v4Settings.panel_channel,null);assert.equal(v4Settings.panel_message,null);
  const lines=(await readFile(file,'utf8')).trimEnd().split('\n').map(line=>JSON.parse(line)).filter(line=>line.table!=='coin_transfers'&&!String(line.table).startsWith('quiz_')&&line.type!=='footer'&&!['lottery_settings','lottery_rounds','lottery_tickets','point_grants','message_letters','voice_invite_settings','voice_invite_cooldowns','staff_application_settings'].includes(line.table));lines[0].version=3;
  const body=lines.map(line=>JSON.stringify(line)+'\n').join('');const oldFile=join(dir,'v3.jsonl');await writeFile(oldFile,body+JSON.stringify({type:'footer',sha256:createHash('sha256').update(body).digest('hex')})+'\n');
  await restoreBackup(legacy,oldFile);assert.equal((await legacy.query('SELECT * FROM bot_private.lottery_tickets')).rows.length,0);
 }finally{await source.close();await target.close();await legacy.close();await v4Target.close();await rm(dir,{recursive:true,force:true});}
});
test('restore marks missing post-backup past days for recovery and retains recently completed old draws',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'lottery-gap-'));const source=new PGlite(),target=new PGlite();try{
  await PostgresStore.create(source);await PostgresStore.create(target);const now=Date.now(),day=86400000,base=now-4*day;
  const {lotteryRound}=await import('../src/lottery-time.js');const first=lotteryRound(base);
  await source.query('INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward,created_at) VALUES($1,$2,1,50,$3)',['g','c',base]);
  await source.query("INSERT INTO bot_private.lottery_rounds(guild_id,draw_date,cutoff,channel_id,status,announcement,completed_at) VALUES('g',$1,$2,'c','settled','sent',$3)",[first.date,first.cutoff,now]);
  const file=await performMaintenance(source,dir,now);assert.equal((await source.query('SELECT * FROM bot_private.lottery_rounds')).rows.length,1);
  await restoreBackup(target,file);const gaps=(await target.query<{status:string;cutoff:string}>('SELECT status,cutoff FROM bot_private.lottery_rounds ORDER BY cutoff')).rows;
  assert.ok(gaps.length>=4);assert.equal(gaps[0].status,'settled');assert.ok(gaps.slice(1).every(row=>row.status==='gap'&&Number(row.cutoff)<=now));
 }finally{await source.close();await target.close();await rm(dir,{recursive:true,force:true});}
});
test('maintenance removes old completed history but keeps unpaid and unannounced rounds',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'lottery-expire-'));const source=new PGlite();try{await PostgresStore.create(source);
  await source.query("INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','c',1,50)");
  await source.query("INSERT INTO bot_private.lottery_rounds(guild_id,draw_date,cutoff,channel_id,status,announcement,completed_at) VALUES('g','2020-01-01',1,'c','settled','sent',1),('g','2020-01-02',2,'c','drawn','pending',NULL)");
  await source.query("INSERT INTO bot_private.lottery_tickets(id,guild_id,draw_date,user_id,number,price,reward,created_at) VALUES('a','g','2020-01-01','u','01',1,50,1),('b','g','2020-01-02','u','02',1,50,2)");
  await performMaintenance(source,dir,Date.now());const rounds=(await source.query<{draw_date:string}>('SELECT draw_date FROM bot_private.lottery_rounds')).rows;const tickets=(await source.query<{id:string}>('SELECT id FROM bot_private.lottery_tickets')).rows;
  assert.deepEqual(rounds.map(row=>row.draw_date),['2020-01-02']);assert.deepEqual(tickets.map(row=>row.id),['b']);
 }finally{await source.close();await rm(dir,{recursive:true,force:true});}
});
