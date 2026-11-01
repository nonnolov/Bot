import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discordTime, punishmentTimes } from '../src/timestamps.js';
test('punishment times use Thai date and Bangkok time for both boundaries',()=>{
 assert.deepEqual(punishmentTimes({created_at:1700000000123,expires_at:1700003600456}),{started:'15 พฤศจิกายน 2566 เวลา 05:13 น.',expires:'15 พฤศจิกายน 2566 เวลา 06:13 น.'});
 assert.equal(discordTime(null),'ถาวร');
});
