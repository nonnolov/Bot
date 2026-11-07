import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PostgresStore} from '../src/postgres-store.js';
import {performMaintenance,restoreBackup} from '../src/retention.js';

test('backup preserves gacha configuration, exchange and unresolved draws',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gacha-backup-'));const db=new PGlite(),target=new PGlite();
 try{
  await PostgresStore.create(db);await PostgresStore.create(target);
  await db.query("INSERT INTO bot_private.gacha_settings(guild_id,config) VALUES('g','{}')");
  await db.query("INSERT INTO bot_private.gacha_exchanges(id,guild_id,user_id,amount,created_at) VALUES('e','g','u',5,1)");
  await db.query("INSERT INTO bot_private.gacha_pity(guild_id,user_id,misses) VALUES('g','u',4)");
  await db.query("INSERT INTO bot_private.gacha_draws(id,guild_id,user_id,data,status,created_at) VALUES('d','g','u','{}','pending',1)");
  const path=await performMaintenance(db,dir,Date.now());await restoreBackup(target,path);
  for(const table of ['gacha_settings','gacha_exchanges','gacha_pity','gacha_draws'])assert.equal((await target.query(`SELECT * FROM bot_private.${table}`)).rows.length,1);
  assert.equal((await db.query('SELECT * FROM bot_private.gacha_exchanges')).rows.length,0);
  assert.equal((await db.query("SELECT * FROM bot_private.gacha_draws WHERE status='pending'")).rows.length,1);
 }finally{await db.close();await target.close();await rm(dir,{recursive:true,force:true});}
});
test('old completed draws retain only anonymized role protection and preserve pending work',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gacha-retention-'));const db=new PGlite();try{
  await PostgresStore.create(db);
  await db.query(`INSERT INTO bot_private.gacha_draws(id,guild_id,user_id,data,status,created_at) VALUES
   ('a','g','u1','{"roleId":"r","price":5}','done',1),('b','g','u2','{"roleId":"r","price":5}','done',2),
   ('c','g','u3','{"roleId":"x"}','refunded',3),('d','g','u4','{"roleId":"z"}','review',4)`);
  await performMaintenance(db,dir,Date.now());const rows=(await db.query<{id:string;user_id:string;data:string}>('SELECT id,user_id,data FROM bot_private.gacha_draws ORDER BY id')).rows;
  assert.deepEqual(rows.map(row=>row.id),['a','d']);assert.equal(rows[0].user_id,'');assert.deepEqual(JSON.parse(rows[0].data),{roleId:'r'});assert.equal(rows[1].user_id,'u4');
 }finally{await db.close();await rm(dir,{recursive:true,force:true});}
});
