import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {PGlite} from '@electric-sql/pglite';
import {Store} from '../src/store.js';
import {generateMigrationSql} from '../src/migration-sql.js';
import {PostgresStore} from '../src/postgres-store.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
test('SQL editor import preserves hostile-looking text and refuses a second import',async()=>{
 const dir=mkdtempSync('/tmp/bot-sql-test-');const path=join(dir,'db.sqlite');const src=new Store(path);
 src.configure('g','log',['r']);src.add('g','u','r','m',"เหตุผล '); $verify$; DROP TABLE config; --",100,200);src.close();
 const input=new DatabaseSync(path,{readOnly:true});const sql=new PGlite();
 try{
  const script=generateMigrationSql(input);await sql.exec(script);
  const db=await PostgresStore.create(sql);const active=await db.active('g','u',150);
  assert.equal(active[0].reason,"เหตุผล '); $verify$; DROP TABLE config; --");assert.equal(await db.isMigrated(),true);
  await assert.rejects(sql.exec(script));
 }finally{input.close();await sql.close();rmSync(dir,{recursive:true,force:true});}
});
test('SQL import refuses targets that already contain points, rates, or bot administrator roles',async()=>{
 const dir=mkdtempSync('/tmp/bot-sql-test-');const path=join(dir,'db.sqlite');const source=new Store(path);source.close();
 const input=new DatabaseSync(path,{readOnly:true});const sql=new PGlite();
 try{
  await PostgresStore.create(sql);const script=generateMigrationSql(input);
  for(const [table,insert] of [
   ['voice_rates',"INSERT INTO bot_private.voice_rates(guild_id,rate_milli) VALUES('g',500)"],
   ['voice_accounts',"INSERT INTO bot_private.voice_accounts(guild_id,user_id,session_id) VALUES('g','u','session')"],
   ['bot_admin_roles',"INSERT INTO bot_private.bot_admin_roles(guild_id,role_id) VALUES('g','r')"],
   ['lottery_settings',"INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','c',1,50)"],
   ['lottery_rounds',"INSERT INTO bot_private.lottery_rounds(guild_id,draw_date,cutoff,channel_id) VALUES('g','2026-11-07',1,'c')"],
   ['lottery_tickets',"INSERT INTO bot_private.lottery_tickets(id,guild_id,draw_date,user_id,number,price,reward,created_at) VALUES('t','g','2026-11-07','u','01',1,50,1)"]
  ]){
   await sql.query(insert);await assert.rejects(sql.exec(script),new RegExp(`Target table ${table} is not empty`));
   await sql.query('ROLLBACK');await sql.query(`DELETE FROM bot_private.${table}`);
  }
 }finally{input.close();await sql.close();rmSync(dir,{recursive:true,force:true});}
});
