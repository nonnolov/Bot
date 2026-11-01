import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/store.js';
import { render } from '../src/embed.js';
test('active roles survive rejoin, are isolated by guild and overlap until all expire', () => {
 const db = new Store(':memory:');
 db.add('g1','u','r','m','first',100,200); db.add('g1','u','r','m','second',100,300); db.add('g2','u','s','m','else',100,null);
 assert.deepEqual(db.active('g1','u',250).map(x=>x.reason), ['second']);
 assert.deepEqual(db.active('g2','u',250).map(x=>x.role_id), ['s']);
 assert.equal(db.due(250).length,1); db.finish(db.due(250)[0].id);
 assert.equal(db.active('g1','u',250).length,1); assert.equal(db.due(301).length,1);
 db.close();
});
test('render replaces known placeholders without rewriting inserted content',()=>{
 const result = render({title:'{user}', description:'{reason}'}, {user:'<@42>',reason:'{user}'});
 assert.equal(result.title,'<@42>'); assert.equal(result.description,'{user}');
});
test('configuration uses one log channel and retains permitted roles', () => {
 const db = new Store(':memory:');
 db.configure('guild','logs',['role']);
 assert.deepEqual(db.config('guild'),{log_channel:'logs',roles:['role']});
 db.close();
});
test('expiration channel is separate, defaults to log, and survives other updates', () => {
 const db = new Store(':memory:');
 db.configure('g','main',['r']);
 assert.equal(db.expiryChannel('g'),'main');
 db.configureExpiryChannel('g','expiry');
 assert.equal(db.expiryChannel('g'),'expiry');
 db.configure('g','new-main',['r','r2']);
 assert.equal(db.expiryChannel('g'),'expiry');
 assert.equal(db.config('g').log_channel,'new-main');
 db.close();
});

test('role and log settings can be changed independently',()=>{
 const db=new Store(':memory:');
 db.addPunishmentRole('g','r1');
 assert.deepEqual(db.config('g'),{log_channel:null,roles:['r1']});
 db.setLogChannel('g','logs');
 db.configureExpiryChannel('g','expiry');
 db.addPunishmentRole('g','r2');db.addPunishmentRole('g','r2');
 assert.deepEqual(db.config('g'),{log_channel:'logs',roles:['r1','r2']});
 assert.equal(db.expiryChannel('g'),'expiry');
 db.close();
});
test('timeout history retains its expiry timestamp',()=>{
 const db=new Store(':memory:');
 db.event('g','u','หมดเวลา','m','reason',1700003600000);
 assert.equal(db.history('g','u')[0].expires_at,1700003600000);
 db.close();
});
test('staff roles are guild-specific and can be added or removed without touching punishment roles',()=>{
 const db=new Store(':memory:');
 db.addPunishmentRole('g','punishment');db.addStaffRole('g','staff');db.addStaffRole('g','staff');db.addStaffRole('other','other-staff');
 assert.deepEqual(db.staffRoles('g'),['staff']);assert.deepEqual(db.config('g').roles,['punishment']);
 db.removeStaffRole('g','staff');assert.deepEqual(db.staffRoles('g'),[]);assert.deepEqual(db.staffRoles('other'),['other-staff']);db.close();
});
