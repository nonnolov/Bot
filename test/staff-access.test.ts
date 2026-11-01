import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hasStaffRole} from '../src/staff-access.js';
test('member must hold a configured staff role',()=>{
 assert.equal(hasStaffRole(['r1'],['r1','r2']),true);
 assert.equal(hasStaffRole(['r1'],['r2']),false);
 assert.equal(hasStaffRole([],['r1']),false);
});
test('server owner can use commands without a staff role',()=>{
 assert.equal(hasStaffRole([],[],true),true);
 assert.equal(hasStaffRole([],[],false),false);
});
