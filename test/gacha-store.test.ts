import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {PostgresStore} from '../src/postgres-store.js';
import {GachaStore} from '../src/gacha-store.js';

test('reserves one draw exactly once and retains pending results for review',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);
  const base=(BigInt(Date.now())-1420070400000n)<<22n;const id=(n:number)=>String(base+BigInt(n));
  await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,tokens,session_id) VALUES('g','u',10,'s')");
  const config={price:5,limit:5,minimumRank:1,guaranteeTier:'epic',resultChannel:'results',tiers:[{id:'common',weight:8000,rank:0,roles:['a']},{id:'epic',weight:2000,rank:1,roles:['b']}]};
  await sql.query('INSERT INTO bot_private.gacha_settings(guild_id,config) VALUES($1,$2)',['g',JSON.stringify(config)]);
  const store=new GachaStore(fn=>sql.transaction(fn));const first=await store.reserve(id(1),'g','u',()=>0);
  assert.equal(first.roleId,'a');assert.equal(first.misses,1);assert.deepEqual(await store.reserve(id(1),'g','u',()=>0),first);
  assert.equal(BigInt((await sql.query<{tokens:string}>("SELECT tokens FROM bot_private.voice_accounts WHERE guild_id='g' AND user_id='u'")).rows[0].tokens),5n);
  await assert.rejects(store.reserve(id(2),'g','u',()=>0),/ค้าง/);
  assert.equal(await store.claim(id(1),'g'),true);assert.equal(await store.claim(id(1),'g'),false);
  await store.finish(id(1),'g','done');await store.reserve(id(2),'g','u',()=>0);
  assert.equal(await store.claim(id(2),'g'),true);await store.finish(id(2),'g','done');await assert.rejects(store.reserve(id(3),'g','u',()=>0),/เหรียญ/);
 }finally{await sql.close();}
});
test('administrator refund restores coins and pity exactly once',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,tokens,session_id) VALUES('g','u',5,'s')");
  await sql.query('INSERT INTO bot_private.gacha_settings(guild_id,config) VALUES($1,$2)',['g',JSON.stringify({price:5,limit:5,minimumRank:1,guaranteeTier:'epic',resultChannel:'results',tiers:[{id:'common',weight:8000,rank:0,roles:['a']},{id:'epic',weight:2000,rank:1,roles:['b']}]})]);
  await sql.query("INSERT INTO bot_private.gacha_pity(guild_id,user_id,misses) VALUES('g','u',2)");const store=new GachaStore(fn=>sql.transaction(fn));const id=String((BigInt(Date.now())-1420070400000n)<<22n);await store.reserve(id,'g','u',()=>0);await store.claim(id,'g');await store.finish(id,'g','review');await store.resolve(id,'g','refund');await assert.rejects(store.resolve(id,'g','refund'));
  assert.equal(BigInt((await sql.query<{tokens:string}>("SELECT tokens FROM bot_private.voice_accounts WHERE guild_id='g'")).rows[0].tokens),5n);assert.equal((await sql.query<{misses:number}>("SELECT misses FROM bot_private.gacha_pity WHERE guild_id='g'")).rows[0].misses,2);
 }finally{await sql.close();}
});
