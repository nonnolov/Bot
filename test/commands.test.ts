import {test} from 'node:test';
import assert from 'node:assert/strict';
import {commands} from '../src/commands.js';
test('event announcement channel is configured separately',()=>{
 assert.deepEqual(commands.find(c=>c.name==='ตั้งห้องประกาศอีเว้น')?.toJSON().options?.map(o=>o.name),['ห้อง']);
 assert.deepEqual(commands.find(c=>c.name==='อีเว้น')?.toJSON().options?.map(o=>o.name),['ตัวคูณ','คูณกล้อง','ระยะเวลา','ยศแจ้งเตือน']);
});
test('retired slash commands are absent and summons channel can be configured',()=>{
 for(const name of ['ซื้อลอตเตอรี่','เตะ','แบน'])assert.equal(commands.some(c=>c.name===name),false);
 assert.deepEqual(commands.find(c=>c.name==='ตั้งห้องเรียกตัว')?.toJSON().options?.map(o=>o.name),['ห้อง']);
});
test('setup command asks for one log channel',()=>{
 const command=commands.find(c=>c.name==='ตั้งค่า')!.toJSON();
 assert.deepEqual(command.options?.map(o=>o.name),['ห้องล็อก']);
});
test('punish command only requires the user',()=>{
 const command=commands.find(c=>c.name==='ลงโทษ')!.toJSON();
 assert.deepEqual(command.options?.map(o=>o.name),['ผู้ใช้']);
});
test('expiration log has its own channel setting',()=>{
 const command=commands.find(c=>c.name==='ตั้งค่าห้องหมดโทษ')!.toJSON();
 assert.deepEqual(command.options?.map(o=>o.name),['ห้อง']);
});

test('punishment roles have their own setup command',()=>{
 const command=commands.find(c=>c.name==='ตั้งยศลงโทษ')!.toJSON();
 assert.deepEqual(command.options?.map(o=>o.name),['ยศ']);
});
test('staff role configuration supports adding and removing roles',()=>{
 for(const name of ['ตั้งยศทีมงาน','ลบยศทีมงาน']){
  const command=commands.find(c=>c.name===name)!.toJSON();assert.deepEqual(command.options ?? [],[]);
 }
 const command=commands.find(c=>c.name==='ลงโทษ')!.toJSON();assert.equal(command.default_member_permissions,null);
});

test('voice invite setup chooses panel channel, announcement channel and role',()=>{const command=commands.find(c=>c.name==='ตั้งค่าชวนลงห้อง')!.toJSON();assert.deepEqual(command.options?.map(o=>o.name),['ห้องปุ่ม','ห้องชวน','ยศแจ้งเตือน']);});
test('staff application setup selects panel, category, staff role and optional archive',()=>{const command=commands.find(c=>c.name==='ตั้งค่ารับสมัครทีมงาน')!.toJSON();assert.deepEqual(command.options?.map(o=>o.name),['ห้องปุ่ม','หมวดสมัคร','ยศทีมงาน','หมวดเก็บ','ห้องประกาศผล','ยศทีมงาน2','ยศทีมงาน3','ยศทีมงาน4','ยศทีมงาน5']);});

test('tier setup exposes an optional role-permission switch',()=>{const c=commands.find(c=>c.name==='ตั้งค่าทียร์')!.toJSON();const option=c.options?.find(o=>o.name==='อนุญาตสิทธิ์');assert.ok(option);assert.equal(option.type,5);assert.notEqual(option.required,true);});
test('quiz config has three independent channels and commands expose reward and question management',()=>{const config=commands.find(c=>c.name==='ตั้งค่าควิซ')!.toJSON();assert.deepEqual(config.options?.map(o=>o.name),['ห้องตู้','ห้องอันดับ','ห้องผล']);assert.equal(config.default_member_permissions,null);assert.deepEqual(commands.find(c=>c.name==='รางวัลควิซ')!.toJSON().options?.map(o=>o.name),['ตั้งค่า','ลบ']);assert.deepEqual(commands.find(c=>c.name==='คำถามควิซ')!.toJSON().options?.map(o=>o.name),['รายการ','เพิ่ม','แก้ไข','ลบ']);for(const command of commands)assert.doesNotThrow(()=>command.toJSON());});
test('tier setup supports a member limit with zero meaning unlimited',()=>{const c=commands.find(c=>c.name==='ตั้งค่าทียร์')!.toJSON();const option=c.options?.find(o=>o.name==='จำกัดคน');assert.ok(option&&option.type===4);assert.notEqual(option.required,true);assert.equal(option.min_value,0);});
test('guarantee setup asks attempts then uses a multi-tier picker',()=>{const c=commands.find(c=>c.name==='ตั้งการันตีกาชา')!.toJSON();assert.deepEqual(c.options?.map(o=>o.name),['ครั้ง']);});
