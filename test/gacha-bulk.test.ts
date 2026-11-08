import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bulkRolePicker,bulkRoleConfirmation,planBulkRoles,applyBulkRoles} from '../src/gacha-bulk.js';
import {commands} from '../src/commands.js';
const config=()=>({price:5,limit:5,minimumRank:2,tiers:[{id:'Common',weight:5000,rank:1,roles:['1']},{id:'Epic',weight:5000,rank:2,roles:['2']}]});
test('bulk command asks for tier and picker permits up to 20 roles',()=>{
 assert.deepEqual(commands.find(c=>c.name==='ตั้งยศกาชา')!.toJSON().options?.map(o=>o.name),['เทียร์']);
 const picker=bulkRolePicker('123','Common');const select=picker.components[0].toJSON().components[0];
 assert.equal(select.type,6);assert.equal('max_values' in select&&select.max_values,20);
});
test('bulk confirmation identifies roles moving tiers and does not mutate configuration',()=>{
 const c=config();const plan=planBulkRoles(c,'Common',['1','2','3']);
 assert.deepEqual(plan.moves,[{id:'2',from:'Epic'}]);assert.deepEqual(c.tiers[0].roles,['1']);
 assert.match(bulkRoleConfirmation('123','Common',plan).content,/Epic/);
 const result=applyBulkRoles(c,'Common',plan);assert.deepEqual(result.tiers[0].roles,['1','2','3']);assert.deepEqual(result.tiers[1].roles,[]);
});
test('bulk changes fail when state changes or role limits would be exceeded',()=>{
 const c=config();const plan=planBulkRoles(c,'Common',['2']);c.tiers[1].roles=[];
 assert.throws(()=>applyBulkRoles(c,'Common',plan),/เปลี่ยน/);
 assert.throws(()=>planBulkRoles(config(),'Common',Array.from({length:21},(_,i)=>String(i+10))),/20/);
});
