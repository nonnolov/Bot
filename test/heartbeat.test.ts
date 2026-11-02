import {test} from 'node:test';
import assert from 'node:assert/strict';
import {watchConnection} from '../src/heartbeat.js';
test('reports connection loss when heartbeat fails',async()=>{
 let failures=0;const watch=watchConnection(async()=>{throw new Error('disconnected')},()=>failures++,5,50);
 await new Promise(resolve=>setTimeout(resolve,30));watch.stop();assert.equal(failures,1);
});
test('reports connection loss when heartbeat hangs',async()=>{
 let failures=0;const watch=watchConnection(()=>new Promise(()=>{}),()=>failures++,5,10);
 await new Promise(resolve=>setTimeout(resolve,50));watch.stop();assert.equal(failures,1);
});
