import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lotteryReceipt,lotteryResult,lotteryWallet,lotteryPanel,lotteryBuyModal,isCurrentLotteryPanel} from '../src/lottery-ui.js';

test('lottery panel shows the configured price and thumbnail in a single embed',()=>{
 const panel=lotteryPanel(3,'💎');assert.equal(panel.embeds.length,1);assert.equal(panel.embeds[0].toJSON().thumbnail?.url,'attachment://lottery-ticket.png');
 assert.match(panel.embeds[0].toJSON().title!,/ลอตเตอรี่/);assert.match(panel.embeds[0].toJSON().description!,/💎.*3 เหรียญ/);const buttons=panel.components[0].toJSON().components;
 assert.ok(buttons.some(button=>'custom_id' in button&&button.custom_id==='lottery_panel_buy'));assert.ok(buttons.some(button=>'custom_id' in button&&button.custom_id==='lottery_panel_wallet'));
 const modal=lotteryBuyModal(1,50).toJSON();assert.equal(modal.custom_id,'lottery_buy:1:50');
 const field=modal.components[0];assert.ok('components' in field);if('components' in field){const input=field.components[0];assert.ok('required' in input&&input.required===false);}
});
test('previously tracked panels cannot buy after a replacement is set',()=>{
 assert.equal(isCurrentLotteryPanel({panelChannel:null,panelMessage:null},'c','old'),true);
 assert.equal(isCurrentLotteryPanel({panelChannel:'c',panelMessage:'new'},'c','new'),true);
 assert.equal(isCurrentLotteryPanel({panelChannel:'c',panelMessage:'new'},'c','old'),false);
 assert.equal(isCurrentLotteryPanel({panelChannel:'c',panelMessage:'new'},'other','new'),false);
});

test('purchase receipt contains real number, draw date, price, reward and ticket thumbnail',()=>{
 const embed=lotteryReceipt({number:'09',date:'2026-11-07',price:1,reward:50,coins:4n,cutoff:Date.parse('2026-11-07T13:00:00Z')},{point:'🏆',token:'💎'}).toJSON();
 assert.match(embed.description!,/09/);assert.match(embed.description!,/50/);assert.match(embed.description!,/💎/);assert.equal(embed.thumbnail?.url,'attachment://lottery-ticket.png');
});
test('results and wallet display actual draw values without inventing purchases',()=>{
 const result=lotteryResult({date:'2026-11-07',winning:'00',winners:2}).toJSON();assert.match(result.description!,/00/);assert.match(result.description!,/2/);
 const wallet=lotteryWallet({date:'2026-11-07',cutoff:Date.parse('2026-11-07T13:00:00Z'),tickets:[],latest:null}).toJSON();assert.match(wallet.description!,/ยังไม่มี/);
});
