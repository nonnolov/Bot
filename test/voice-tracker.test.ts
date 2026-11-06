import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {PostgresStore} from '../src/postgres-store.js';
import {VoicePointsStore} from '../src/voice-points-store.js';
import {VoiceTracker} from '../src/voice-tracker.js';

test('counts observed time, isolates guilds, excludes bots and changes rates prospectively',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);const tracker=new VoiceTracker(store,()=>0,4_000_000);
  await tracker.join('g','u',false,0);await tracker.join('g','u',false,100);await tracker.join('g','bot',true,0);await tracker.join('other','u',false,0);
  await tracker.setRate('g',1000,1_800_000);await tracker.leave('g','u',3_600_000);await tracker.leave('other','u',3_600_000);
  assert.equal((await store.account('g','u')).points,2700000000n);assert.equal((await store.account('g','u')).timeMs,3600000n);
  assert.equal((await store.account('other','u')).points,1800000000n);assert.equal((await store.account('g','bot')).timeMs,0n);
 }finally{await sql.close();}
});
test('does not credit while disconnected or across a long unobserved pause',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);const tracker=new VoiceTracker(store,()=>0,30_000);
  await tracker.join('g','u',false,0);await tracker.stopGuild('g',1000);
  await tracker.join('g','u',false,10_000);await tracker.checkpointAll(11_000);await tracker.checkpointAll(200_000);await tracker.leave('g','u',201_000);
  assert.equal((await store.account('g','u')).timeMs,3000n);
 }finally{await sql.close();}
});
test('freezes further tracking after an uncertain database checkpoint',async()=>{
 let credits=0,rateWrites=0;
 const fake={rate:async()=>500,begin:async()=>{},credit:async()=>{credits++;throw new Error('response lost');},setRate:async()=>{rateWrites++;},account:async()=>({points:0n,timeMs:0n,tokens:0n})};
 const tracker=new VoiceTracker(fake,()=>0);await tracker.join('g','u',false,0);
 await assert.rejects(tracker.snapshot('g','u',1000));await assert.rejects(tracker.setRate('g',1000,2000));
 assert.equal(credits,1);assert.equal(rateWrites,0);
});
