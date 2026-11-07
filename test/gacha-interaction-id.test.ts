import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertFreshInteraction} from '../src/gacha-interaction-id.js';
const id=(time:number)=>String((BigInt(time)-1420070400000n)<<22n);
test('rejects malformed, old, and far-future interaction ids',()=>{
 const now=1800000000000;assert.doesNotThrow(()=>assertFreshInteraction(id(now),now));
 assert.throws(()=>assertFreshInteraction(id(now-86400001),now));assert.throws(()=>assertFreshInteraction(id(now+300001),now));assert.throws(()=>assertFreshInteraction('1',now));
});
