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
