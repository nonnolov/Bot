import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {messagePanel, messageModal, publicMessage, deliverMessage, validateMessageRecipient} from '../src/message-board.js';
test('panel and form do not contain sender identity and survive restarts',()=>{
 const panel=messagePanel('123','456'); const json=JSON.stringify(panel);
 assert.match(json,/message-open:123:456/);
 assert.match(JSON.stringify(messageModal('123','456').toJSON()),/message-submit:123:456/);
 assert.ok(!json.includes('user-id'));
});
test('panel displays the requested message and attached banner inside its embed',()=>{
 const panel=messagePanel('123','456');const embed=panel.embeds[0].toJSON();
 assert.equal(embed.description,'💌 **กล่องจดหมายฝากบอก**\nมีข้อความอยากส่งถึงใครสักคนไหม?\n──────────────────\n✍️ เขียนข้อความและนามแฝงของคุณ\n💖 เลือกผู้รับที่ต้องการฝากบอกได้\n\nกดปุ่มด้านล่างเพื่อเขียนจดหมาย');
 assert.equal(embed.image?.url,'attachment://message-board-banner.png');
 assert.equal(panel.files[0].name,'message-board-banner.png');
 assert.ok(existsSync(panel.files[0].attachment));
});
test('public message hides sender and disables mentions',()=>{
 const post=publicMessage('hello @everyone','', 'request-id');
 const json=JSON.stringify(post);
 assert.ok(json.includes('ไม่ระบุนามแฝง'));
 assert.deepEqual(post.allowedMentions,{parse:[]});
 assert.ok(!json.includes('sender-id'));
});
test('form permits an optional recipient and notifies only the selected recipient',()=>{
 const form=JSON.stringify(messageModal('123','456').toJSON());
 assert.match(form,/recipient/);
 const post=publicMessage('hello @everyone','alias','request-id','123456789012345678');
 assert.equal(post.content,'จดหมายฝากบอกถึง **<@123456789012345678>**');
 assert.deepEqual(post.allowedMentions,{parse:[],users:['123456789012345678']});
 assert.equal(publicMessage('hello','','id').content,'จดหมายฝากบอก');
});
test('formats the letter with a pink embed and alias underneath the message',()=>{
 const embed=publicMessage('สวัสดี','เพื่อน','id').embeds[0].toJSON();
 assert.equal(embed.author?.name,'มีจดหมายมาถึงคุณ');
 assert.equal(embed.author?.icon_url,'https://cdn3.emoji.gg/emojis/41672-lovemail.gif');
 assert.equal(embed.image?.url,'https://cdn3.emoji.gg/emojis/41672-lovemail.gif');
 assert.equal(embed.description,'สวัสดี\n\n**───────────────────────**\n✍️ **จาก:** เพื่อน');
 assert.equal(embed.color,0xff8fab);
 assert.equal(embed.fields,undefined);
 assert.equal(embed.footer,undefined);
});
test('shows the selected recipient avatar and omits it when no recipient is selected',()=>{
 const avatar='https://cdn.discordapp.com/embed/avatars/0.png';
 assert.equal(publicMessage('hello','','id','123456789012345678',avatar).embeds[0].toJSON().thumbnail?.url,avatar);
 assert.equal(publicMessage('hello','','id').embeds[0].toJSON().thumbnail,undefined);
});
test('rejects bot recipients and accepts people or no recipient',()=>{
 assert.throws(()=>validateMessageRecipient({bot:true}),/บอท/);
 assert.doesNotThrow(()=>validateMessageRecipient({bot:false}));
 assert.doesNotThrow(()=>validateMessageRecipient(undefined));
});
test('publishes only after log succeeds and links the log to the message',async()=>{
 const events:string[]=[];
 await assert.rejects(deliverMessage(async()=>{events.push('log');throw Error('no permission');},async()=>{events.push('post');return 'url';},async()=>{}));
 assert.deepEqual(events,['log']);events.length=0;
 await deliverMessage(async()=>{events.push('log');},async()=>{events.push('post');return 'url';},async url=>{events.push(url);});
 assert.deepEqual(events,['log','post','url']);
});
