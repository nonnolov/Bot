import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {PostgresStore} from '../src/postgres-store.js';
import {VoicePointsStore,formatPoints,parseHourlyRate} from '../src/voice-points-store.js';

test('calculates exact fractional points and formats the displayed total',()=>{
 assert.equal(formatPoints(1800000000n),'0.5');
 assert.equal(formatPoints(12000000000n),'3.333');
 assert.equal(parseHourlyRate(0.5),500);
 assert.throws(()=>parseHourlyRate(0.0001));assert.throws(()=>parseHourlyRate(-1));assert.throws(()=>parseHourlyRate(1000.001));
});
test('a new session preserves saved points and rejects stale process checkpoints',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);
  await store.begin('g','u','old-process');await store.credit('g','u','old-process',1,15000,500);
  await store.begin('g','u','new-process');await assert.rejects(store.credit('g','u','old-process',2,15000,500));
  await store.credit('g','u','new-process',1,15000,500);assert.equal((await store.account('g','u')).timeMs,30000n);
 }finally{await sql.close();}
});
test('checkpoints are idempotent, guild-isolated, and old sessions cannot credit',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);
  assert.equal(await store.rate('g'),500);await store.setRate('g',1000);assert.equal(await store.rate('g'),1000);assert.equal(await store.rate('other'),500);
  await store.begin('g','u','first');await store.credit('g','u','first',1,3600000,500);
  await store.credit('g','u','first',1,3600000,500);
  await store.credit('g','u','first',2,1800000,1000);await store.credit('g','u','first',1,3600000,500);
  const a=await store.account('g','u');assert.equal(a.points,3600000000n);assert.equal(a.timeMs,5400000n);assert.equal(a.tokens,0n);
  assert.equal((await store.account('other','u')).points,0n);
  await store.begin('g','u','second');await assert.rejects(store.credit('g','u','first',3,1000,500));
 }finally{await sql.close();}
});
