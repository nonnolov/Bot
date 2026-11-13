import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Events,type Client} from 'discord.js';
import {PGlite} from '@electric-sql/pglite';
import {PostgresStore} from '../src/postgres-store.js';
import {VoicePointsStore} from '../src/voice-points-store.js';
import {VoiceTracker} from '../src/voice-tracker.js';
import {VoicePresence} from '../src/voice-presence.js';
import {installVoiceGateway} from '../src/voice-gateway.js';

test('normal gateway reconnect pauses credit until presence is observed again',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);let now=0;
  const tracker=new VoiceTracker(store,()=>now);const presence=new VoicePresence(tracker,async()=>false,()=>now);
  const guild={id:'g',available:true,shardId:0,voiceStates:{cache:new Map([['u',{id:'u',channelId:'voice',member:{user:{bot:false}}}]])}};
  const client=Object.assign(new EventEmitter(),{guilds:{cache:new Map([['g',guild]])},users:{cache:new Map()},isReady:()=>true}) as unknown as Client;
  const pending:Promise<unknown>[]=[];const gateway=installVoiceGateway(client,presence,task=>{pending.push(task);},()=>now);
  const drain=async()=>{while(pending.length)await Promise.all(pending.splice(0));};
  gateway.start();await drain();now=1000;client.emit(Events.ShardReconnecting,0);await drain();
  now=11000;await tracker.checkpointAll(now);client.emit(Events.ShardResume,0,0);await drain();
  now=12000;await tracker.checkpointAll(now);assert.equal((await store.account('g','u')).timeMs,2000n);
 }finally{await sql.close();}
});
test('video and screen sharing enable one event bonus and stop when both turn off',async()=>{
 const sql=new PGlite();try{await PostgresStore.create(sql);const store=new VoicePointsStore(sql);let now=0;
 const tracker=new VoiceTracker(store,()=>now,120000,()=>1000000+now);const presence=new VoicePresence(tracker,async()=>false,()=>now);
 const state={id:'u',channelId:'voice',member:{user:{bot:false}},selfVideo:false,streaming:false};const guild={id:'g',available:true,shardId:0,voiceStates:{cache:new Map([['u',state]])}};const client=Object.assign(new EventEmitter(),{guilds:{cache:new Map([['g',guild]])},users:{cache:new Map()},isReady:()=>true}) as unknown as Client;const pending:Promise<unknown>[]=[];const gateway=installVoiceGateway(client,presence,task=>pending.push(task),()=>now);const drain=async()=>{while(pending.length)await Promise.all(pending.splice(0));};
 await tracker.startEvent('g',2,120000);gateway.start();await drain();now=10000;(client as unknown as EventEmitter).emit(Events.VoiceStateUpdate,{...state,guild},{...state,guild,selfVideo:true});await drain();now=20000;(client as unknown as EventEmitter).emit(Events.VoiceStateUpdate,{...state,guild,selfVideo:true},{...state,guild,selfVideo:true,streaming:true});await drain();now=30000;(client as unknown as EventEmitter).emit(Events.VoiceStateUpdate,{...state,guild,selfVideo:true,streaming:true},{...state,guild});await drain();now=40000;await tracker.leave('g','u',now);assert.equal((await store.account('g','u')).points,45000000n);
 }finally{await sql.close();}
});
