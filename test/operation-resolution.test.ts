import {test} from 'node:test';import assert from 'node:assert/strict';
import {roleResolutionMode} from '../src/operation-resolution.js';
test('expired uncertain roles are recorded as history only',()=>{
 assert.equal(roleResolutionMode(100,200,true),'history');assert.equal(roleResolutionMode(100,200,false),'history');assert.equal(roleResolutionMode(100,200,null),'history');
});
test('active uncertain roles require the current member to hold the role',()=>{
 assert.throws(()=>roleResolutionMode(300,200,false));assert.equal(roleResolutionMode(300,200,true),'active');assert.equal(roleResolutionMode(null,200,null),'active');
});
