import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gachaPanel,gachaResult,gachaBalance,gachaExchangeModal} from '../src/gacha-ui.js';
test('gacha panel links to configured role-list channel and uses chosen banner',()=>{
 const panel=gachaPanel('123','456',5);const buttons=panel.components[0].toJSON().components;
 assert.equal(buttons[0].style,3);assert.equal(buttons[1].style,1);assert.equal(buttons[2].style,4);
 assert.ok('url' in buttons[3]);assert.equal('url' in buttons[3]&&buttons[3].url,'https://discord.com/channels/123/456');assert.equal(panel.embeds[0].toJSON().image?.url,'attachment://pansuk-gacha.png');
});
test('balance and exchange modal show the agreed fields and request a whole amount',()=>{
 const e=gachaBalance({user:'123',avatar:'https://cdn.discordapp.com/embed/avatars/0.png',points:30600000000n,coins:10n,price:5,remaining:4}).toJSON();
 assert.ok(e.description?.includes('<@123>'));assert.ok(e.fields?.some(f=>f.value==='**8.5 แต้ม**'));assert.ok(e.fields?.some(f=>f.value==='**2 ครั้ง**'));
 const m=gachaExchangeModal().toJSON();assert.equal(m.custom_id,'gacha_exchange_form');assert.equal(m.components.length,1);
});
test('result displays the tier rate, member avatar, pity and duplicate status',()=>{
 const e=gachaResult({user:'123',avatar:'https://cdn.discordapp.com/embed/avatars/0.png',tier:'Epic',role:'456',rate:1500,remaining:5,coins:5n,price:5,duplicate:true,guaranteed:true}).toJSON();
 assert.match(e.description!,/การันตี/);assert.equal(e.thumbnail?.url,'https://cdn.discordapp.com/embed/avatars/0.png');assert.ok(e.fields?.some(f=>f.value==='**15%**'));assert.ok(e.fields?.some(f=>f.value.includes('มีอยู่แล้ว')));
});
