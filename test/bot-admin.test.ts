import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {PostgresStore} from '../src/postgres-store.js';
import {hasBotAdminRole} from '../src/staff-access.js';
import {commands} from '../src/commands.js';
import {PermissionFlagsBits} from 'discord.js';

test('Discord administrators and configured roles can manage bot settings',()=>{
 assert.equal(hasBotAdminRole(['a'],['a'],false),true);
 assert.equal(hasBotAdminRole(['a'],['b'],false),false);
 assert.equal(hasBotAdminRole([],[],true),true);
});
test('configuration commands are available to delegated roles while granting roles stays Discord-admin-only',()=>{
 for(const name of ['ตั้งค่า','ตั้งค่าฝากบอก','ตั้งยศลงโทษ','ตั้งยศทีมงาน','ลบยศทีมงาน','ตั้งค่าห้องหมดโทษ','ตั้งค่าอัตราแต้ม']){
  assert.equal(commands.find(c=>c.name===name)!.toJSON().default_member_permissions,null);
 }
 for(const name of ['ตั้งยศผู้ดูแล','ลบยศผู้ดูแล','รายการค้าง','จัดการรายการค้าง']){
  assert.equal(commands.find(c=>c.name===name)!.toJSON().default_member_permissions,String(PermissionFlagsBits.Administrator));
 }
});
test('bot administrator roles are isolated by guild and can be removed',async()=>{
 const sql=new PGlite();try{const db=await PostgresStore.create(sql);
  await db.addBotAdminRole('g1','r');assert.deepEqual(await db.botAdminRoles('g1'),['r']);assert.deepEqual(await db.botAdminRoles('g2'),[]);
  await assert.rejects(db.addBotAdminRole('g1','g1'),/@everyone/);
  await db.removeBotAdminRole('g1','r');assert.deepEqual(await db.botAdminRoles('g1'),[]);
 }finally{await sql.close();}
});
