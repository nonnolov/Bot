import {test} from 'node:test';
import assert from 'node:assert/strict';
import {embed} from '../src/embed.js';

test('expiration embed shows requested fields and user avatar',()=>{
 const result=embed('expired',{user:'<@123>',username:'alice',role:'<@&456>',moderator:'<@789>',reason:'เหตุผล',expires:'เวลาสิ้นสุด',avatar:'https://cdn.discordapp.com/test.png'}).toJSON();
 for(const value of ['<@123>','alice','<@&456>','<@789>','เหตุผล','เวลาสิ้นสุด','<:megaphoneee:1566471941055979540>','<:crimson:1566472019510435961>']) assert.ok(result.description?.includes(value));
 assert.ok(result.description?.startsWith('# __<:megaphoneee:1566471941055979540> แจ้งหมดโทษสมาชิก!!!__'));
 assert.equal(result.color,0xffcc00);
 assert.equal(result.thumbnail?.url,'https://cdn.discordapp.com/test.png');
 assert.equal(embed('expired',{}).toJSON().thumbnail,undefined);
});
