import {test} from 'node:test';
import assert from 'node:assert/strict';
import {embed} from '../src/embed.js';

test('expiration embed preserves identifiers, reason, dates and existing emoji',()=>{
 const result=embed('expired',{user:'<@123>',username:'alice',role:'<@&456>',moderator:'<@789>',reason:'เหตุผล',started:'เวลาเริ่ม',expires:'เวลาสิ้นสุด'}).toJSON();
 for(const value of ['<@123>','alice','<@&456>','<@789>','เหตุผล','เวลาเริ่ม','เวลาสิ้นสุด','<:megaphoneee:1566471941055979540>','<:crimson:1566472019510435961>']) assert.ok(result.description?.includes(value));
 assert.ok(result.description?.startsWith('# __<:megaphoneee:1566471941055979540> แจ้งหมดโทษสมาชิก!!!__'));
 assert.equal(result.color,65407);
});
