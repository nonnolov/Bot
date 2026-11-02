import {test} from 'node:test';import assert from 'node:assert/strict';import {planRegistration} from '../src/register-plan.js';
test('updates only named bot commands and preserves other guild commands',()=>{
 const result=planRegistration([{id:'1',name:'existing',type:1},{id:'2',name:'unrelated',type:1}],[{name:'existing'},{name:'new'}]);
 assert.deepEqual(result,[{name:'existing',id:'1'},{name:'new',id:null}]);
});
test('rejects ambiguous existing command names',()=>{
 assert.throws(()=>planRegistration([{id:'1',name:'x',type:1},{id:'2',name:'x',type:1}],[{name:'x'}]));
});
