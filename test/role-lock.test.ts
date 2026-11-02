import {test} from 'node:test';import assert from 'node:assert/strict';import {KeyLock} from '../src/role-lock.js';
test('serializes work for the same role even when earlier work fails',async()=>{
 const lock=new KeyLock();const order:string[]=[];
 const first=lock.run('k',async()=>{order.push('first-start');await new Promise(r=>setTimeout(r,10));order.push('first-end');throw new Error('failure');});
 const second=lock.run('k',async()=>{order.push('second');});
 await assert.rejects(first);await second;assert.deepEqual(order,['first-start','first-end','second']);
});
