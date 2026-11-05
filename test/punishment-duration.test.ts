import {test} from 'node:test';
import assert from 'node:assert/strict';
import {punishmentDurationSuffix} from '../src/duration.js';
import {embed} from '../src/embed.js';

test('formats optional durations next to punishment without changing emoji',()=>{
 assert.equal(punishmentDurationSuffix(1),' (1นาที)');
 assert.equal(punishmentDurationSuffix(1501),' (1วัน 1ชั่วโมง 1นาที)');
 assert.equal(punishmentDurationSuffix(null),'');
 const result=embed('punishment',{role:'หมดเวลา',duration:punishmentDurationSuffix(1),avatar:'https://cdn.discordapp.com/example.png',judge_name:'judge',judge_avatar:'https://cdn.discordapp.com/judge.png'}).toJSON();
 assert.ok(result.description?.includes('⚖️ บทลงโทษ: **หมดเวลา** (1นาที)'));
 assert.equal(result.thumbnail?.url,'https://cdn.discordapp.com/example.png');
 assert.deepEqual(result.footer,{text:'judge',icon_url:'https://cdn.discordapp.com/judge.png'});
 assert.equal(result.color,15548997);
});
