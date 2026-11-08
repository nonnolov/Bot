import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGuildRegistrar, registerGuildCommands} from '../src/auto-register.js';

test('registers existing and new guilds once while permitting retry after failure', async()=>{
 const calls:string[]=[]; let fail=true;
 const registrar=createGuildRegistrar(async id=>{calls.push(id);if(id==='bad'&&fail){fail=false;throw new Error('failed');}});
 await Promise.all([registrar('existing'),registrar('existing')]);
 await assert.rejects(registrar('bad')); await registrar('bad'); await registrar('new');
 assert.deepEqual(calls,['existing','bad','bad','new']);
});

test('updates and creates desired commands without removing unrelated commands',async()=>{
 const writes:string[]=[];
 await registerGuildCommands({
  get:async()=>[{id:'one',name:'existing'},{id:'other',name:'unrelated'}],
  patch:async path=>{writes.push('patch '+path);},
  post:async path=>{writes.push('post '+path);},
  delete:async path=>{writes.push('delete '+path);},
 },'app','guild',[{name:'existing'},{name:'new'}]);
 assert.deepEqual(writes,['patch /applications/app/guilds/guild/commands/one','post /applications/app/guilds/guild/commands']);
});

test('removes only retired slash commands from existing guilds',async()=>{
 const deleted:string[]=[];
 await registerGuildCommands({
  get:async()=>[{id:'a',name:'ซื้อลอตเตอรี่',type:1},{id:'b',name:'เตะ',type:1},{id:'c',name:'แบน',type:1},{id:'d',name:'แบน',type:2},{id:'e',name:'other',type:1}],
  patch:async()=>{},post:async()=>{},delete:async path=>{deleted.push(path);}
 },'app','guild',[]);
 assert.deepEqual(deleted,['/applications/app/guilds/guild/commands/a','/applications/app/guilds/guild/commands/b','/applications/app/guilds/guild/commands/c']);
});
