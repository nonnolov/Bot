import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {PostgresStore} from '../src/postgres-store.js';
test('event announcement channel is isolated by guild and can be changed',async()=>{
 const sql=new PGlite();try{const db=await PostgresStore.create(sql);assert.equal(await db.eventChannel('g'),null);await db.configureEventChannel('g','a');await db.configureEventChannel('h','b');await db.configureEventChannel('g','c');assert.equal(await db.eventChannel('g'),'c');assert.equal(await db.eventChannel('h'),'b');}finally{await sql.close();}
});
test('summons channel is stored per guild and can be updated',async()=>{
 const sql=new PGlite();const db=await PostgresStore.create(sql);
 assert.equal(await db.summonsChannel('a'),null);
 await db.configureSummonsChannel('a','one');await db.configureSummonsChannel('b','other');await db.configureSummonsChannel('a','two');
 assert.equal(await db.summonsChannel('a'),'two');assert.equal(await db.summonsChannel('b'),'other');await sql.close();
});
test('Postgres stores roles, punishments, timed bans and audit records without crossing guilds',async()=>{
 const sql=new PGlite();const db=await PostgresStore.create(sql);
 await db.setLogChannel('g1','log');await db.configureExpiryChannel('g1','expiry');await db.addStaffRole('g1','staff');await db.addPunishmentRole('g1','role');
 await db.add('g1','user','role','admin','reason',100,200);await db.add('g2','user','other','admin','other',100,null);
 assert.equal((await db.active('g1','user',150)).length,1);assert.equal((await db.due(201)).length,1);assert.equal(await db.expiryChannel('g1'),'expiry');assert.deepEqual(await db.staffRoles('g1'),['staff']);
 await db.addTimedBan('ban','g1','user','admin','reason',100,200);assert.equal((await db.dueBans(200))[0].id,'ban');await db.finishTimedBan('ban','finished');assert.equal((await db.dueBans(201)).length,0);
 assert.equal(await db.recordAudit('audit','g1','user','เตะ','admin','reason',100,null),true);assert.equal(await db.recordAudit('audit','g1','user','เตะ','admin','reason',100,null),false);assert.equal((await db.pendingAudits()).length,1);
 await db.finishAudit('audit');assert.equal((await db.pendingAudits()).length,0);await sql.close();
});
test('moderation intent is durable until outcome is recorded',async()=>{
 const sql=new PGlite();const db=await PostgresStore.create(sql);
 await db.beginOperation('i1','g','u','m','role','reason',100,200,'role-id');
 assert.equal((await db.pendingOperations()).length,1);
 await db.completeOperation('i1');assert.equal((await db.pendingOperations()).length,0);assert.equal((await db.active('g','u',150)).length,1);await db.completeOperation('i1');assert.equal((await db.active('g','u',150)).length,1);
 await sql.close();
});
test('concurrent role additions preserve all roles and pending operations appear in history',async()=>{
 const sql=new PGlite();const db=await PostgresStore.create(sql);
 await Promise.all([db.addPunishmentRole('g','r1'),db.addPunishmentRole('g','r2')]);
 assert.deepEqual(new Set((await db.config('g')).roles),new Set(['r1','r2']));
 await db.beginOperation('uncertain','g','user','admin','timeout','reason',100,200);
 assert.match((await db.history('g','user'))[0].kind,/รอตรวจสอบ/);
 await sql.close();
});
test('uncertain role operation blocks role expiry until administrator resolves it',async()=>{
 const sql=new PGlite();const db=await PostgresStore.create(sql);
 await db.beginOperation('i','g','u','m','role','reason',100,200,'r');
 assert.equal(await db.hasUnresolvedRole('g','u','r'),true);
 await db.markOperationForReview('i');assert.equal(await db.hasUnresolvedRole('g','u','r'),true);
 await db.cancelOperation('i');assert.equal(await db.hasUnresolvedRole('g','u','r'),false);
 await sql.close();
});
test('cancelling an uncertain timed ban also cancels its scheduled unban',async()=>{
 const sql=new PGlite();const db=await PostgresStore.create(sql);
 await db.beginOperation('ban-id','g','u','m','ban','reason',100,200);
 await db.addTimedBan('ban-id','g','u','m','reason',100,200);
 await db.cancelOperation('ban-id');assert.equal((await db.dueBans(201)).length,0);
 await sql.close();
});
test('a cancelled timed ban is no longer available to an expiry worker',async()=>{
 const sql=new PGlite();const db=await PostgresStore.create(sql);
 await db.beginOperation('id','g','u','m','ban','reason',100,200);await db.addTimedBan('id','g','u','m','reason',100,200);
 assert.equal((await db.pendingTimedBan('id'))?.id,'id');await db.cancelOperation('id');assert.equal(await db.pendingTimedBan('id'),null);
 await sql.close();
});
test('confirmed expired role is recorded as history and never scheduled for removal',async()=>{
 const sql=new PGlite();const db=await PostgresStore.create(sql);
 await db.add('g','u','r','m','earlier',50,150);
 await db.beginOperation('id','g','u','m','role','reason',100,200,'r');await db.completeOperation('id',true,201);
 assert.equal((await db.due(201)).length,0);assert.equal((await db.history('g','u')).length,2);
 await sql.close();
});
