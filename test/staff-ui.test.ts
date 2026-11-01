import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PermissionFlagsBits} from 'discord.js';
import {eligibleStaffRole, staffPicker} from '../src/staff-ui.js';
test('eligibility requires moderation or administrator permissions and excludes everyone',()=>{
 assert.equal(eligibleStaffRole('guild','guild',PermissionFlagsBits.Administrator),false);
 assert.equal(eligibleStaffRole('guild','r',PermissionFlagsBits.KickMembers),true);
 assert.equal(eligibleStaffRole('guild','r',PermissionFlagsBits.Administrator),true);
 assert.equal(eligibleStaffRole('guild','r',PermissionFlagsBits.SendMessages),false);
});
test('staff picker supports pagination without dropping roles',()=>{
 const roles=Array.from({length:26},(_,i)=>({id:String(i+100),name:`Role ${i}`}));
 const first=staffPicker('add','123',0,roles),second=staffPicker('add','123',1,roles);
 assert.equal(first.components[0].toJSON().components[0].type,3);
 assert.equal(first.components.length,2);assert.equal(second.components.length,2);
 assert.throws(()=>staffPicker('add','123',0,[]));
});
