import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gachaPanel,gachaResult,gachaBalance,gachaExchangeModal,gachaExchangeSuccess,gachaList} from '../src/gacha-ui.js';
test('gacha panel links to configured role-list channel and uses chosen banner',()=>{
 const panel=gachaPanel('123','456',5);const buttons=panel.components[0].toJSON().components;
 assert.equal(buttons[0].style,3);assert.equal(buttons[1].style,1);assert.equal(buttons[2].style,4);
 assert.ok('url' in buttons[3]);assert.equal('url' in buttons[3]&&buttons[3].url,'https://discord.com/channels/123/456');assert.equal(panel.embeds[0].toJSON().image?.url,'attachment://pansuk-gacha.png');
});
test('role list displays configured tiers in rarity order with the banner and guarantee',()=>{
 const result=gachaList({price:5,limit:5,minimumRank:4,guaranteeTier:'Epic',tiers:[{id:'Epic',weight:800,rank:4,roles:[]},{id:'Common',weight:4400,rank:1,roles:['123']}]}).toJSON();
 assert.equal(result.title,'🎁 คลังรางวัลปันสุข');assert.equal(result.image?.url,'attachment://pansuk-gacha.png');
 assert.match(result.fields![0].name,/COMMON/);assert.match(result.fields![0].value,/<@&123>/);assert.match(result.fields![1].value,/ยังไม่มียศ/);
 assert.ok(result.fields?.some(f=>f.value.includes('Epic')&&f.value.includes('5')));
});
test('role list displays each role on its own line',()=>{
 const result=gachaList({price:5,limit:5,minimumRank:4,tiers:[{id:'Common',weight:4400,rank:1,roles:['123','456','789']}]}).toJSON();
 assert.equal(result.fields![0].value,' 🌱ยศเริ่มต้นสำหรับชาวหมู่บ้าน\n\n<@&123>\n<@&456>\n<@&789>\n');
});
test('balance and exchange modal show the agreed fields and request a whole amount',()=>{
 const e=gachaBalance({user:'123',avatar:'https://cdn.discordapp.com/embed/avatars/0.png',points:30600000000n,coins:10n,price:5,remaining:4}).toJSON();
 assert.ok(e.description?.includes('<@123>'));assert.ok(e.fields?.some(f=>f.value==='**8.5 แต้ม**'));assert.ok(e.fields?.some(f=>f.value==='**2 ครั้ง**'));
 const m=gachaExchangeModal().toJSON();assert.equal(m.custom_id,'gacha_exchange_form');assert.equal(m.components.length,1);
});
test('gacha embeds use supplied accessible emoji and safe fallbacks',()=>{
 const data={user:'123',avatar:'https://cdn.discordapp.com/embed/avatars/0.png',points:0n,coins:0n,price:5,remaining:4};
 const fallback=gachaBalance(data).toJSON();assert.ok(fallback.fields?.every(f=>!f.name.includes('<:')));
 const emojis={point:'<:uang:1223563908409720884>',token:'💎',roll:'🎲',guarantee:'🌸',tier:'💠',status:'✅'};
 assert.ok(gachaBalance(data,emojis).toJSON().fields?.[0].name.startsWith(emojis.point));
 assert.ok(gachaExchangeSuccess(1,0n,1n,emojis).toJSON().fields?.[0].name.startsWith(emojis.point));
 const result=gachaResult({user:'123',avatar:data.avatar,tier:'Epic',role:'456',rate:1500,remaining:5,coins:5n,price:5,duplicate:true,guaranteed:true},emojis).toJSON();
 assert.ok(result.fields?.some(f=>f.name.startsWith('🌸')));
});
test('result displays the tier rate, member avatar, pity and duplicate status',()=>{
 const e=gachaResult({user:'123',avatar:'https://cdn.discordapp.com/embed/avatars/0.png',tier:'Epic',role:'456',rate:1500,remaining:5,coins:5n,price:5,duplicate:true,guaranteed:true}).toJSON();
 assert.match(e.description!,/การันตี/);assert.equal(e.thumbnail?.url,'https://cdn.discordapp.com/embed/avatars/0.png');assert.ok(e.fields?.some(f=>f.value==='**15%**'));assert.ok(e.fields?.some(f=>f.value.includes('มีอยู่แล้ว')));
});
test('Eclipse describes its special benefits without changing other tiers',()=>{
 const e=gachaList({price:5,limit:5,minimumRank:1,tiers:[{id:'Eclipse',weight:20,rank:2,roles:['123']},{id:'Other',weight:9980,rank:1,roles:['456']}]}).toJSON();
 const eclipse=e.fields!.find(f=>f.name.includes('ECLIPSE'))!;assert.match(eclipse.value,/ปิดไมค์สมาชิก/);assert.match(eclipse.value,/ไม่ติดเวลารอ/);assert.match(eclipse.value,/<@&123>/);
 assert.match(e.fields!.find(f=>f.name.includes('OTHER'))!.value,/รางวัลจากตู้กาชาปันสุข/);
});
test('role list distinguishes exact guarantee tier selections from legacy minimum tiers',()=>{const e=gachaList({price:1,limit:5,minimumRank:1,guaranteeTier:'Rare',guaranteeTiers:['Rare','Epic'],tiers:[{id:'Rare',weight:6000,rank:1,roles:['a']},{id:'Epic',weight:4000,rank:2,roles:['b']}]}).toJSON();const text=e.fields!.at(-1)!.value;assert.match(text,/การันตีเฉพาะ Rare \/ Epic ภายใน 5 ครั้ง/);assert.doesNotMatch(text,/ขึ้นไป/);});
