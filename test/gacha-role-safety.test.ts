import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hasUnsafeRoleOverwrite,hasUnsafeRolePermissions} from '../src/gacha-role-safety.js';
import {gachaRoleIssue} from '../src/gacha-role-safety.js';

test('reports the specific reason a role cannot be added to gacha',()=>{
 const valid={exists:true,everyone:false,managed:false,permissions:0n,channelGrant:false,punishment:false,botManageRoles:true,botAbove:true,actorAbove:true};
 assert.equal(gachaRoleIssue(valid),null);
 assert.match(gachaRoleIssue({...valid,channelGrant:true})!,/สิทธิ์.*ห้อง/);
 assert.match(gachaRoleIssue({...valid,permissions:1n})!,/สิทธิ์.*เซิร์ฟเวอร์/);
 assert.match(gachaRoleIssue({...valid,botAbove:false})!,/ยศบอท/);
 assert.match(gachaRoleIssue({...valid,actorAbove:false})!,/ยศผู้ตั้งค่า/);
});

test('allows ViewChannel while rejecting other server and channel permissions',()=>{
 assert.equal(hasUnsafeRoleOverwrite([0n,0n]),false);
 assert.equal(hasUnsafeRoleOverwrite([0n,1024n]),false);
 assert.equal(hasUnsafeRoleOverwrite([8192n]),true);
 assert.equal(hasUnsafeRoleOverwrite([1024n|8192n]),true);
 assert.equal(hasUnsafeRolePermissions(1024n),false);
 assert.equal(hasUnsafeRolePermissions(1024n|8192n),true);
});
test('only Eclipse permits mute members and manage messages at server and channel level',async()=>{
 const {PermissionFlagsBits:p}=await import('discord.js');const allowed=p.ViewChannel|p.MuteMembers|p.ManageMessages;
 assert.equal(hasUnsafeRolePermissions(allowed,'Eclipse'),false);
 assert.equal(hasUnsafeRoleOverwrite([allowed],'eclipse'),false);
 assert.equal(hasUnsafeRolePermissions(allowed,'Mythic'),true);
 assert.equal(hasUnsafeRoleOverwrite([allowed],'Mythic'),true);
 assert.equal(hasUnsafeRolePermissions(allowed|p.Administrator,'Eclipse'),true);
 assert.equal(hasUnsafeRoleOverwrite([allowed|p.ManageChannels],'Eclipse'),true);
});
test('role validation applies the Eclipse allowance without relaxing other checks',async()=>{
 const {PermissionFlagsBits:p}=await import('discord.js');const valid={exists:true,everyone:false,managed:false,permissions:p.MuteMembers|p.ManageMessages,channelGrant:false,punishment:false,botManageRoles:true,botAbove:true,actorAbove:true};
 assert.equal(gachaRoleIssue({...valid,tier:'Eclipse'}),null);assert.match(gachaRoleIssue({...valid,tier:'Mythic'})!,/สิทธิ์/);
 assert.match(gachaRoleIssue({...valid,tier:'Eclipse',punishment:true})!,/ลงโทษ/);
 assert.match(gachaRoleIssue({...valid,tier:'Eclipse',permissions:valid.permissions|p.Administrator})!,/สิทธิ์/);
});
test('tier permission setting explicitly allows or forbids all permissions while legacy Eclipse keeps its limited allowance',async()=>{
 const {tierPermissionMode}=await import('../src/gacha-role-safety.js');const {PermissionFlagsBits:p}=await import('discord.js');
 assert.equal(tierPermissionMode({id:'Eclipse'}),'eclipse');assert.equal(tierPermissionMode({id:'Rare'}),'none');
 assert.equal(tierPermissionMode({id:'Rare',allowPermissions:true}),'all');assert.equal(tierPermissionMode({id:'Eclipse',allowPermissions:false}),'none');
 assert.equal(hasUnsafeRolePermissions(p.Administrator,'all'),false);assert.equal(hasUnsafeRoleOverwrite([p.ManageChannels],'all'),false);
 assert.equal(hasUnsafeRolePermissions(p.Administrator,'none'),true);assert.equal(hasUnsafeRolePermissions(p.MuteMembers,'none'),true);
});
