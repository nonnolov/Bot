import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDuration} from '../src/duration.js';
test('parses minutes, hours and days, with empty input as permanent',()=>{
 assert.equal(parseDuration(''),null);assert.equal(parseDuration('30'),30);assert.equal(parseDuration('2h'),120);assert.equal(parseDuration('7d'),10080);assert.equal(parseDuration('30m'),30);
});
test('rejects invalid, negative, zero and overly long durations',()=>{
 for (const input of ['-1','0','2x','1.5h','99999999d']) assert.throws(()=>parseDuration(input));
});
