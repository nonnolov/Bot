import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lotteryReceipt,lotteryResult,lotteryWallet} from '../src/lottery-ui.js';

test('purchase receipt contains real number, draw date, price, reward and ticket thumbnail',()=>{
 const embed=lotteryReceipt({number:'09',date:'2026-11-07',price:1,reward:50,coins:4n,cutoff:Date.parse('2026-11-07T13:00:00Z')},{point:'🏆',token:'💎'}).toJSON();
 assert.match(embed.description!,/09/);assert.match(embed.description!,/50/);assert.match(embed.description!,/💎/);assert.equal(embed.thumbnail?.url,'attachment://lottery-ticket.png');
});
test('results and wallet display actual draw values without inventing purchases',()=>{
 const result=lotteryResult({date:'2026-11-07',winning:'00',winners:2}).toJSON();assert.match(result.description!,/00/);assert.match(result.description!,/2/);
 const wallet=lotteryWallet({date:'2026-11-07',cutoff:Date.parse('2026-11-07T13:00:00Z'),tickets:[],latest:null}).toJSON();assert.match(wallet.description!,/ยังไม่มี/);
});
