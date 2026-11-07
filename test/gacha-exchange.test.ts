import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {PostgresStore} from '../src/postgres-store.js';
import {GachaExchange} from '../src/gacha-exchange.js';

test('exchanges whole points once, retains fractions, and isolates guilds',async()=>{
 const sql=new PGlite();try{
  const base=(BigInt(Date.now())-1420070400000n)<<22n;const id=(n:number)=>String(base+BigInt(n));
  await PostgresStore.create(sql);
  await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,point_units,session_id) VALUES('g','u',30600000000,'s')");
  const service=new GachaExchange(fn=>sql.transaction(fn));assert.equal(await service.exchange(id(1),'g','u',5),true);assert.equal(await service.exchange(id(1),'g','u',5),true);
  const account=(await sql.query<{point_units:string;tokens:string}>("SELECT point_units,tokens FROM bot_private.voice_accounts WHERE guild_id='g' AND user_id='u'")).rows[0];assert.equal(BigInt(account.point_units),12600000000n);assert.equal(BigInt(account.tokens),5n);
  assert.equal(await service.exchange(id(2),'g','u',4),false);assert.equal(await service.exchange(id(3),'other','u',1),false);
  await assert.rejects(service.exchange(id(1),'g','u',1));
  assert.equal(await service.exchange(id(2),'g','u',3),true);
  const final=(await sql.query<{point_units:string;tokens:string}>("SELECT point_units,tokens FROM bot_private.voice_accounts WHERE guild_id='g' AND user_id='u'")).rows[0];
  assert.equal(BigInt(final.point_units),1800000000n);assert.equal(BigInt(final.tokens),8n);
  await assert.rejects(service.exchange(id(4),'g','u',0));await assert.rejects(service.exchange(id(5),'g','u',1.5));
 }finally{await sql.close();}
});
