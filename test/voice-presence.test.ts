import {test} from 'node:test';
import assert from 'node:assert/strict';
import {VoicePresence} from '../src/voice-presence.js';

test('does not start a stale session when a member leaves while identity is resolving',async()=>{
 const calls:string[]=[];let resolve!:(bot:boolean)=>void;
 const presence=new VoicePresence({join:async()=>{calls.push('join');},leave:async()=>{calls.push('leave');},stopGuild:async()=>{calls.push('stop');}},()=>new Promise(r=>{resolve=r;}),()=>20);
 const pending=presence.observeGuild('g',[{id:'u',connected:true}],10);
 await presence.update('g',{id:'u',connected:false},15);resolve(false);await pending;
 assert.deepEqual(calls,['leave']);
});
test('ignores events while a guild is unavailable and restarts observation after resume',async()=>{
 const calls:string[]=[];const tracker={join:async(g:string,u:string,b:boolean)=>{calls.push(`join:${g}:${u}:${b}`);},leave:async()=>{calls.push('leave');},stopGuild:async()=>{calls.push('stop');}};
 const presence=new VoicePresence(tracker,async()=>false,()=>30);
 await presence.observeGuild('g',[{id:'u',connected:true,bot:false}],10);await presence.pauseGuild('g',15);
 await presence.update('g',{id:'u',connected:true,bot:false},20);await presence.observeGuild('g',[{id:'u',connected:true,bot:false}],30);
 assert.deepEqual(calls,['join:g:u:false','stop','join:g:u:false']);
});
test('limits concurrent identity lookups and processes every waiting user',async()=>{
 let calls=0;const resolvers:((bot:boolean)=>void)[]=[];const joined:string[]=[];
 const tracker={join:async(_g:string,u:string)=>{joined.push(u);},leave:async()=>{},stopGuild:async()=>{}};
 const presence=new VoicePresence(tracker,async()=>{calls++;if(calls>4)return false;return new Promise<boolean>(resolve=>resolvers.push(resolve));},()=>30);
 const pending=presence.observeGuild('g',Array.from({length:6},(_,i)=>({id:String(i),connected:true})),10);
 await Promise.resolve();assert.equal(calls,4);for(const resolve of resolvers)resolve(false);await pending;
 assert.equal(calls,6);assert.equal(joined.length,6);
});
test('failed identity lookups do not block later users',async()=>{
 const joined:string[]=[];const tracker={join:async(_g:string,u:string)=>{joined.push(u);},leave:async()=>{},stopGuild:async()=>{}};
 const presence=new VoicePresence(tracker,async(_g,id)=>{if(Number(id)<4)throw new Error('unknown user');return false;},()=>30);
 await presence.observeGuild('g',Array.from({length:5},(_,i)=>({id:String(i),connected:true})),10);
 assert.deepEqual(joined,['4']);
});
