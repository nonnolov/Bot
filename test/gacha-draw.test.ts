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
test('secure random generator supplies values usable for a draw',async()=>{
 const {secureGachaRandom}=await import('../src/gacha-draw.js');
 for(let i=0;i<30;i++){const value=secureGachaRandom();assert.ok(value>=0&&value<1);}
 const result=drawGacha(tiers,0,5,2,secureGachaRandom);assert.ok(result.tierId);
});
test('full tiers are excluded as a whole and remaining weights report effective rates',()=>{const full=new Set(['common']);assert.equal(drawGacha(tiers,0,5,2,()=>0,full).tierId,'rare');assert.equal(drawGacha(tiers,0,5,2,()=>0,full).rate,6000);const guaranteed=drawGacha(tiers,4,5,2,()=>0,new Set(['epic']));assert.equal(guaranteed.tierId,'legendary');assert.equal(guaranteed.rate,10000);assert.throws(()=>drawGacha(tiers,4,5,2,()=>0,new Set(['epic','legendary'])),/ที่ว่าง/);assert.throws(()=>drawGacha(tiers,0,5,2,()=>0,new Set(tiers.map(t=>t.id))),/ที่ว่าง/);});
test('tier member limits accept zero and reject malformed caps',()=>{assert.equal(drawGacha(tiers.map(t=>({...t,maxMembers:0})),0,5,2,()=>0).rate,5000);for(const maxMembers of [-1,1.5,NaN])assert.throws(()=>drawGacha(tiers.map(t=>({...t,maxMembers})),0,5,2,()=>0),/ตั้งค่า/);});
test('explicit guarantees use exactly the selected tiers with original relative weights',()=>{const selected=new Set(['common','epic']);const common=drawGacha(tiers,4,5,2,()=>0.76,new Set(),selected);assert.equal(common.tierId,'common');assert.equal(common.rate,7692);const epic=drawGacha(tiers,4,5,2,()=>0.77,new Set(),selected);assert.equal(epic.tierId,'epic');assert.equal(epic.rate,2308);assert.equal(drawGacha(tiers,4,5,2,()=>0,new Set(['common']),selected).tierId,'epic');assert.throws(()=>drawGacha(tiers,4,5,2,()=>0,new Set(['common','epic']),selected),/ที่ว่าง/);});
test('only explicit selected natural hits reset pity, including selected low ranks',()=>{const selected=new Set(['common','epic']);assert.equal(drawGacha(tiers,2,5,2,()=>0,new Set(),selected).misses,0);const unselectedRare=drawGacha(tiers,2,5,2,()=>0.99,new Set(),selected);assert.equal(unselectedRare.tierId,'legendary');assert.equal(unselectedRare.misses,3);assert.equal(unselectedRare.rate,500);assert.equal(drawGacha(tiers,2,5,2,()=>0.99).misses,0,'legacy rank reset remains unchanged');for(const set of [new Set<string>(),new Set(['unknown'])])assert.throws(()=>drawGacha(tiers,4,5,2,()=>0,new Set(),set),/ตั้งค่า/);});
