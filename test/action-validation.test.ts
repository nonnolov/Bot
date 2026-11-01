import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validatePunishment} from '../src/action-validation.js';
test('validates action-specific role and duration',()=>{
 assert.equal(validatePunishment('role','','r'),null);assert.throws(()=>validatePunishment('role','',undefined));
 assert.equal(validatePunishment('timeout','28d',undefined),40320);assert.throws(()=>validatePunishment('timeout','',undefined));assert.throws(()=>validatePunishment('timeout','29d',undefined));
 assert.equal(validatePunishment('ban','',undefined),null);assert.equal(validatePunishment('ban','1d',undefined),1440);assert.throws(()=>validatePunishment('other','',undefined));
});
