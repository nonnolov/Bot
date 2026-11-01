import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/store.js';
import {banMatches} from '../src/timed-ban.js';
test('timed bans are persisted and only due bans are selected',()=>{
 const db=new Store(':memory:');
 db.addTimedBan('id','g','u','m','reason',100,200);
 assert.equal(db.dueBans(199).length,0);
 assert.equal(db.dueBans(200)[0].id,'id');
 db.finishTimedBan('id','finished');assert.equal(db.dueBans(201).length,0);
 db.close();
});
test('a changed or missing ban reason is never automatically lifted',()=>{
 assert.equal(banMatches('[timed-ban:abc] example','abc'),true);
 assert.equal(banMatches('[timed-ban:other] example','abc'),false);
 assert.equal(banMatches(null,'abc'),false);
});
