import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summonsModal} from '../src/summons-ui.js';
import {commands} from '../src/commands.js';
import {embed} from '../src/embed.js';
import {discordTime} from '../src/timestamps.js';
test('summons command selects user and form requests details, deadline, consequence',()=>{
 const cmd=commands.find(c=>c.name==='เรียก')!.toJSON();assert.deepEqual(cmd.options?.map(o=>o.name),['ผู้ใช้']);
 const modal=summonsModal('123','456').toJSON();
 const ids=modal.components.map(c=>c.type===18 && (c.component.type===4||c.component.type===8)?c.component.custom_id:null);
 assert.deepEqual(ids,['details','voice','deadline','consequence']);
 assert.equal(modal.components[3].type===18?modal.components[3].label:undefined,'หากไม่มาตามกำหนด');
});
test('summons embed renders the form values',()=>{
 const data=embed('summons',{user:'<@123>',username:'abc',moderator:'<@456>',reason:'เหตุผล',voice:'<#789>',deadline:'10 นาที',consequence:'ใบเหลือง',issued:discordTime(1700000000000)}).toJSON();
 assert.ok(data.description?.includes('<#789>'));assert.ok(data.description?.includes('10 นาที'));assert.ok(data.description?.includes('ใบเหลือง'));
 assert.equal(data.color,15548997);
 assert.ok(data.description?.includes('หากไม่มาตามกำหนด: **ใบเหลือง**'));
 assert.ok(data.description?.includes('🗓️ วันที่หมายเรียก: 15 พฤศจิกายน 2566 เวลา 05:13 น.'));
 assert.ok(data.description?.includes('📜 หมายเรียกจาก Admin <:warn:1566472146249719968>'));
 assert.ok(data.description?.includes('👮 ผู้เรียก: **<@456>**'));
 assert.ok(data.description?.includes('📍 มาที่ห้อง: **<#789>**'));
});
test('summons preparation button preserves target and requester',async()=>{
 const {summonsButton}=await import('../src/summons-ui.js');
 const button=summonsButton('123','456').components[0].toJSON().components[0];
 if(!('custom_id' in button))throw new Error('expected interactive button');
 assert.equal(button.custom_id,'summons-open:123:456');
});
