import {test} from 'node:test';
import assert from 'node:assert/strict';
import {voicePointsEmbed,formatVoiceDuration} from '../src/voice-points-ui.js';

test('renders the selected point-card layout, current channel and credited time',()=>{
 const result=voicePointsEmbed({userId:'123',username:'saya',avatar:'https://cdn.discordapp.com/embed/avatars/0.png',channelId:'456',sessionMs:1530000,totalMs:24000000n,points:12000000000n,tokens:2n,rateMilli:500}).toJSON();
 assert.ok(result.description?.includes('กำลังอยู่ในห้อง <#456>'));assert.ok(result.description?.includes('25 นาที 30 วินาที'));
 assert.ok(result.fields?.some(field=>field.value.includes('3.333')));assert.ok(result.fields?.some(field=>field.value.includes('6 ชั่วโมง 40 นาที')));
 assert.ok(result.footer?.text.includes('0.5'));assert.equal(result.thumbnail?.url,'https://cdn.discordapp.com/embed/avatars/0.png');
});
test('renders offline and untracked sessions without inventing a session time',()=>{
 assert.equal(formatVoiceDuration(0n),'0 วินาที');
 const result=voicePointsEmbed({userId:'123',username:'saya',avatar:'https://cdn.discordapp.com/embed/avatars/0.png',channelId:null,sessionMs:null,totalMs:0n,points:0n,tokens:0n,rateMilli:500}).toJSON();
 assert.ok(result.description?.includes('ไม่ได้อยู่ในห้องเสียง'));assert.ok(!result.description?.includes('รอบนี้'));
});
test('point card shows active event and its multipliers',()=>{const e=voicePointsEmbed({userId:'1',username:'test',avatar:'https://cdn.discordapp.com/embed/avatars/0.png',channelId:null,sessionMs:null,totalMs:0n,points:0n,tokens:0n,rateMilli:3125,event:{multiplier:2,mediaMultiplier:1.25,endsAt:1700000000000}}).toJSON();assert.match(e.description!,/อีเวนต์ ×2/);assert.match(e.description!,/×1.25/);assert.match(e.description!,/<t:1700000000:R>/);});
