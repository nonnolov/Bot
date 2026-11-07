import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lotteryRound,lotteryNumber} from '../src/lottery-time.js';

test('purchase cutoff uses Bangkok 20:00 and advances on the boundary',()=>{
 assert.deepEqual(lotteryRound(Date.parse('2026-11-07T12:59:59.999Z')),{date:'2026-11-07',cutoff:Date.parse('2026-11-07T13:00:00Z')});
 assert.deepEqual(lotteryRound(Date.parse('2026-11-07T13:00:00Z')),{date:'2026-11-08',cutoff:Date.parse('2026-11-08T13:00:00Z')});
 assert.equal(lotteryRound(Date.parse('2028-02-29T13:00:00Z')).date,'2028-03-01');
});
test('lottery numbers are exactly two digits including leading zero',()=>{
 assert.equal(lotteryNumber('00'),'00');assert.equal(lotteryNumber('09'),'09');assert.equal(lotteryNumber('99'),'99');
 for(const value of ['1','100','-1',' 01','ab','０１'])assert.throws(()=>lotteryNumber(value));
});
