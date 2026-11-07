import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawGacha} from '../src/gacha-draw.js';

const tiers=[{id:'common',weight:5000,rank:0,roles:['a','b','c','d','e']},{id:'rare',weight:3000,rank:1,roles:['f']},{id:'epic',weight:1500,rank:2,roles:['g','h']},{id:'legendary',weight:500,rank:3,roles:['i']}];
test('draws tier and role with separate random choices',()=>{
 const values=[0.49,0.99];const result=drawGacha(tiers,0,5,2,()=>values.shift()!);
 assert.deepEqual(result,{tierId:'common',roleId:'e',guaranteed:false,misses:1,rate:5000});
});
test('fifth draw guarantees epic or higher using relative weights',()=>{
 const values=[0.74,0.9];const result=drawGacha(tiers,4,5,2,()=>values.shift()!);
 assert.deepEqual(result,{tierId:'epic',roleId:'h',guaranteed:true,misses:0,rate:1500});
 const more=[0.76,0];assert.equal(drawGacha(tiers,4,5,2,()=>more.shift()!).tierId,'legendary');
});
test('early epic resets misses and invalid configurations fail closed',()=>{
 const values=[0.85,0];assert.equal(drawGacha(tiers,3,5,2,()=>values.shift()!).misses,0);
 assert.throws(()=>drawGacha(tiers.slice(0,3),0,5,2,()=>0));
 assert.throws(()=>drawGacha(tiers.map(t=>({...t,roles:[]})),0,5,2,()=>0));
 assert.throws(()=>drawGacha([...tiers,{...tiers[0]}],0,5,2,()=>0));
 assert.throws(()=>drawGacha(tiers.map((t,i)=>i===1?{...t,roles:['a']}:t),0,5,2,()=>0));
});
