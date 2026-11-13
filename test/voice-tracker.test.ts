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
test('event multiplier starts and ends at exact boundaries without changing base rate',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);let wall=1000000;const tracker=new VoiceTracker(store,()=>wall-1000000,4000000,()=>wall);await tracker.join('g','u',false,0);wall+=1000;await tracker.startEvent('g',2,120000,1000);wall+=180000;await tracker.leave('g','u',181000);const account=await store.account('g','u');assert.equal(account.points,150500000n);assert.equal(account.timeMs,181000n);assert.equal(await store.rate('g'),500);}finally{await sql.close();}
});
test('event survives restart and rate changes only affect future time',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);let mono=0,wall=1000000;const tracker=new VoiceTracker(store,()=>mono,4000000,()=>wall);
 await tracker.startEvent('g',2,120000,mono);await tracker.join('g','u',false,mono);
 mono=60000;wall+=60000;await tracker.setRate('g',1000,mono);mono=100000;wall+=40000;await tracker.stopEvent('g',mono);mono=130000;wall+=30000;await tracker.leave('g','u',mono);
 assert.equal((await store.account('g','u')).points,170000000n);assert.equal((await store.account('g','u')).timeMs,130000n);
 mono=140000;wall+=10000;await tracker.startEvent('g',3,120000,mono);mono=150000;wall+=10000;const restarted=new VoiceTracker(store,()=>mono,4000000,()=>wall);
 await restarted.join('g','v',false,mono);assert.equal((await restarted.snapshot('g','v',mono)).rateMilli,3000);mono=280000;wall+=130000;await restarted.leave('g','v',mono);assert.equal((await store.account('g','v')).points,350000000n);
 }finally{await sql.close();}
});
test('rejects excessive rate after restart while event is active without disabling tracker',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);let now=1000000;await store.setEvent('g',10,now+120000);const tracker=new VoiceTracker(store,()=>0,45000,()=>now);
 await assert.rejects(tracker.setRate('g',200000),/เกิน/);await tracker.setRate('g',80000);assert.equal(await store.rate('g'),80000);
 }finally{await sql.close();}
});
test('camera or stream bonus applies only to observed event time once',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);let now=0;const tracker=new VoiceTracker(store,()=>now,120000,()=>1000000+now);await tracker.startEvent('g',2,120000);await tracker.join('g','u',false,0,false);now=10000;await tracker.setMedia('g','u',true,now);now=20000;await tracker.setMedia('g','u',true,now);now=30000;await tracker.setMedia('g','u',false,now);now=40000;await tracker.stopEvent('g',now);assert.equal((await store.account('g','u')).points,45000000n);now=50000;await tracker.setMedia('g','u',true,now);now=60000;await tracker.leave('g','u',now);assert.equal((await store.account('g','u')).points,55000000n);}finally{await sql.close();}
});

test('fractional event and configurable media multipliers apply together',async()=>{const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);let now=0;const tracker=new VoiceTracker(store,()=>now,120000,()=>1000000+now);await tracker.startEvent('g',1.5,120000,0,1.25);await tracker.join('g','u',false,0,true);now=8000;await tracker.leave('g','u',now);assert.equal((await store.account('g','u')).points,7500000n);}finally{await sql.close();}});
test('starting another event replaces the first without stacking',async()=>{const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);let now=0;const tracker=new VoiceTracker(store,()=>now,200000,()=>1000000+now);await tracker.join('g','u',false,0);await tracker.startEvent('g',2,120000);now=60000;const result=await tracker.startEvent('g',3,120000);assert.equal(result.replaced,true);now=120000;await tracker.leave('g','u',now);assert.equal((await store.account('g','u')).points,150000000n);assert.equal((await store.event('g')).multiplier,3);}finally{await sql.close();}});
