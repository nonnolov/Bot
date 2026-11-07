import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {PostgresStore} from '../src/postgres-store.js';
import {LotteryStore} from '../src/lottery-store.js';
const freshId=(n:number)=>String(((BigInt(Date.now())-1420070400000n)<<22n)+BigInt(n));

test('panel location survives changing the lottery price',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new LotteryStore(fn=>sql.transaction(fn));await store.configure('g','result',1,50);
  await store.setPanel('g','panel','message');await store.configure('g','result',3,50);const settings=await store.settings('g');
  assert.equal(settings?.price,3);assert.equal(settings?.panelChannel,'panel');assert.equal(settings?.panelMessage,'message');
 }finally{await sql.close();}
});

test('purchases are atomic, idempotent and unique per member and round',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);
  await sql.query("INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','channel',1,50)");
  await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,tokens,session_id) VALUES('g','u',12,'s'),('g','v',1,'s')");
  const store=new LotteryStore(fn=>sql.transaction(fn));const id=freshId(1);
  const ticket=await store.buy(id,'g','u','09');assert.equal(ticket.number,'09');assert.deepEqual(await store.buy(id,'g','u','09'),ticket);
  await assert.rejects(store.buy(freshId(2),'g','u','09'),/ซื้อเลขนี้ไปแล้ว/);assert.equal((await store.buy(freshId(3),'g','v','09')).number,'09');
  for(let n=10;n<19;n++)await store.buy(freshId(n),'g','u',String(n));
  await assert.rejects(store.buy(freshId(30),'g','u','50'),/10/);
  const balance=(await sql.query<{tokens:string}>("SELECT tokens FROM bot_private.voice_accounts WHERE guild_id='g' AND user_id='u'")).rows[0];assert.equal(BigInt(balance.tokens),2n);
 }finally{await sql.close();}
});
test('settlement credits winners once and preserves voice time',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);
  await sql.query("INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','channel',1,50)");
  await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,tokens,time_ms,session_id) VALUES('g','u',1,1234,'s'),('g','v',1,1234,'s')");
  const store=new LotteryStore(fn=>sql.transaction(fn));const a=await store.buy(freshId(40),'g','u','31');await store.buy(freshId(41),'g','v','01');
  await sql.query('UPDATE bot_private.lottery_rounds SET cutoff=$3 WHERE guild_id=$1 AND draw_date=$2',['g',a.date,1]);
  const result=await store.settle('g',a.date,()=>31);assert.equal(result.number,'31');assert.equal(result.winners,1);assert.deepEqual(await store.settle('g',a.date,()=>99),result);
  const rows=(await sql.query<{user_id:string;point_units:string;time_ms:string}>("SELECT user_id,point_units,time_ms FROM bot_private.voice_accounts ORDER BY user_id")).rows;
  assert.equal(BigInt(rows[0].point_units),180000000000n);assert.equal(BigInt(rows[1].point_units),0n);assert.equal(BigInt(rows[0].time_ms),1234n);
  const wallet=await store.tickets('g','u');assert.equal(wallet.latest?.winning,'31');assert.equal(wallet.latest?.wonPoints,50);assert.deepEqual(wallet.latest?.numbers,['31']);
  assert.equal((await store.tickets('g','v')).latest?.wonPoints,0);
 }finally{await sql.close();}
});
test('a failed payout keeps the originally drawn number for retry',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);await sql.query("INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','channel',1,50)");await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,tokens,point_units,session_id) VALUES('g','u',1,9223372036854775807,'s')");
  const store=new LotteryStore(fn=>sql.transaction(fn));const ticket=await store.buy(freshId(90),'g','u','31');await sql.query('UPDATE bot_private.lottery_rounds SET cutoff=1 WHERE guild_id=$1 AND draw_date=$2',['g',ticket.date]);
  await assert.rejects(store.settle('g',ticket.date,()=>31));const drawn=(await sql.query<{status:string;winning:string}>("SELECT status,winning FROM bot_private.lottery_rounds WHERE guild_id='g'")).rows[0];assert.equal(drawn.status,'drawn');assert.equal(drawn.winning,'31');
  await sql.query("UPDATE bot_private.voice_accounts SET point_units=0 WHERE guild_id='g' AND user_id='u'");assert.deepEqual(await store.settle('g',ticket.date,()=>99),{number:'31',winners:1});
 }finally{await sql.close();}
});
test('a stale announcement channel does not debit a buyer',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);await sql.query("INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','new',1,50)");await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,tokens,session_id) VALUES('g','u',1,'s')");const store=new LotteryStore(fn=>sql.transaction(fn));
  await assert.rejects(store.buy(freshId(95),'g','u','12',()=>0,'old'),/ห้องประกาศเปลี่ยน/);assert.equal(BigInt((await sql.query<{tokens:string}>("SELECT tokens FROM bot_private.voice_accounts WHERE guild_id='g'")).rows[0].tokens),1n);
 }finally{await sql.close();}
});
test('a changed price or reward invalidates a previously displayed purchase quote',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);await sql.query("INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','c',2,50)");await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,tokens,session_id) VALUES('g','u',5,'s')");const store=new LotteryStore(fn=>sql.transaction(fn));
  await assert.rejects(store.buy(freshId(105),'g','u','12',()=>0,'c',{price:1,reward:50}),/เปลี่ยน/);
  await assert.rejects(store.buy(freshId(106),'g','u','12',()=>0,'c',{price:2,reward:40}),/เปลี่ยน/);
  assert.equal(BigInt((await sql.query<{tokens:string}>("SELECT tokens FROM bot_private.voice_accounts WHERE guild_id='g'")).rows[0].tokens),5n);
 }finally{await sql.close();}
});
test('random selection samples only numbers not already bought by the member',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);await sql.query("INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','c',1,50)");await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,tokens,session_id) VALUES('g','u',2,'s')");
  const store=new LotteryStore(fn=>sql.transaction(fn));assert.equal((await store.buy(freshId(96),'g','u',null,()=>0)).number,'00');assert.equal((await store.buy(freshId(97),'g','u',null,()=>0)).number,'01');
 }finally{await sql.close();}
});
test('missed rounds settle on sweep and unresolved announcements can be redirected after review',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new LotteryStore(fn=>sql.transaction(fn));await store.configure('g','old');
  const cutoff=Date.now()-86400000;await sql.query("INSERT INTO bot_private.lottery_rounds(guild_id,draw_date,cutoff,channel_id) VALUES('g','2020-01-01',$1,'old')",[cutoff]);
  assert.ok((await store.sweep()).some(row=>row.guild_id==='g'&&row.draw_date==='2020-01-01'));assert.deepEqual(await store.settle('g','2020-01-01',()=>7),{number:'07',winners:0});
  assert.equal(await store.claimAnnouncement('g','2020-01-01'),true);assert.equal(await store.claimAnnouncement('g','2020-01-01'),false);await store.finishAnnouncement('g','2020-01-01','review');
  await store.configure('g','new');await store.resolveAnnouncement('g','2020-01-01','retry');const pending=await store.announcements();assert.equal(pending[0].channel_id,'new');assert.equal(pending[0].winning,'07');assert.equal(await store.claimAnnouncement('g','2020-01-01'),true);await store.finishAnnouncement('g','2020-01-01','sent');assert.equal((await store.announcements()).length,0);
 }finally{await sql.close();}
});
test('restored past rounds never redraw and require explicit confirmed number or refund',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);await sql.query("INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','c',1,50)");await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,tokens,session_id) VALUES('g','u',2,'s')");
  const store=new LotteryStore(fn=>sql.transaction(fn));const ticket=await store.buy(freshId(101),'g','u','31');await sql.query("UPDATE bot_private.lottery_rounds SET cutoff=1,status='recovery',announcement='review' WHERE guild_id='g'");
  await sql.query("UPDATE bot_private.lottery_rounds SET winning='31' WHERE guild_id='g'");await assert.rejects(store.settle('g',ticket.date,()=>99));assert.equal((await store.pendingAnnouncements('g'))[0].status,'recovery');await assert.rejects(store.recover('g',ticket.date,'confirm','99'),/ไม่ตรง/);
  await store.recover('g',ticket.date,'confirm','31');assert.deepEqual(await store.settle('g',ticket.date,()=>99),{number:'31',winners:1});await assert.rejects(store.recover('g',ticket.date,'refund'));
  assert.equal(BigInt((await sql.query<{point_units:string}>("SELECT point_units FROM bot_private.voice_accounts WHERE guild_id='g'")).rows[0].point_units),180000000000n);
 }finally{await sql.close();}
});
test('refund of a restored unresolved draw returns paid coins only once',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);await sql.query("INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','c',1,50)");await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,tokens,session_id) VALUES('g','u',2,'s')");
  const store=new LotteryStore(fn=>sql.transaction(fn));const ticket=await store.buy(freshId(102),'g','u','08');await sql.query("UPDATE bot_private.lottery_rounds SET status='recovery',announcement='review' WHERE guild_id='g'");await store.recover('g',ticket.date,'refund');await assert.rejects(store.recover('g',ticket.date,'refund'));
  assert.equal(BigInt((await sql.query<{tokens:string}>("SELECT tokens FROM bot_private.voice_accounts WHERE guild_id='g'")).rows[0].tokens),2n);
 }finally{await sql.close();}
});
test('a restored future draw reopens only after explicit review',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);await sql.query("INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES('g','c',1,50)");await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,tokens,session_id) VALUES('g','u',2,'s')");
  const store=new LotteryStore(fn=>sql.transaction(fn));const ticket=await store.buy(freshId(103),'g','u','08');await sql.query("UPDATE bot_private.lottery_rounds SET status='recovery',announcement='review' WHERE guild_id='g'");
  await assert.rejects(store.buy(freshId(104),'g','u','09'),/ปิดรับซื้อ/);await store.configure('g','new');await store.recover('g',ticket.date,'reopen');assert.equal((await sql.query<{channel_id:string}>("SELECT channel_id FROM bot_private.lottery_rounds WHERE guild_id='g'")).rows[0].channel_id,'new');assert.equal((await store.buy(freshId(104),'g','u','09')).number,'09');
 }finally{await sql.close();}
});
