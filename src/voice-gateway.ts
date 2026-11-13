import {Events,type Client,type Guild} from 'discord.js';
import {performance} from 'node:perf_hooks';
import {VoicePresence} from './voice-presence.js';

export function installVoiceGateway(client:Client,presence:VoicePresence,report:(task:Promise<unknown>)=>void,clock:()=>number=()=>Math.floor(performance.now())){
 const pausedShards=new Set<number>();let started=false,stopping=false;
 function observe(guild:Guild){if(!started||stopping||!guild.available||pausedShards.has(guild.shardId))return;const members=[...guild.voiceStates.cache.values()].filter(state=>state.channelId).map(state=>({id:state.id,connected:true,media:!!(state.selfVideo||state.streaming),bot:(state.member?.user ?? client.users.cache.get(state.id))?.bot}));report(presence.observeGuild(guild.id,members,clock()));}
 function pauseShard(id:number){pausedShards.add(id);const at=clock();for(const guild of client.guilds.cache.values())if(guild.shardId===id)report(presence.pauseGuild(guild.id,at));}
 function resumeShard(id:number){pausedShards.delete(id);for(const guild of client.guilds.cache.values())if(guild.shardId===id)observe(guild);}
 client.on(Events.VoiceStateUpdate,(oldState,newState)=>{if(!started||stopping)return;const user=newState.member?.user ?? oldState.member?.user ?? client.users.cache.get(newState.id);report(presence.update(newState.guild.id,{id:newState.id,connected:!!newState.channelId,media:!!(newState.selfVideo||newState.streaming),bot:user?.bot},clock()));});
 client.on(Events.GuildCreate,guild=>{if(client.isReady())observe(guild);});
 client.on(Events.GuildAvailable,guild=>{if(client.isReady())observe(guild);});
 client.on(Events.GuildUnavailable,guild=>report(presence.pauseGuild(guild.id,clock())));
 client.on(Events.GuildDelete,guild=>report(presence.pauseGuild(guild.id,clock())));
 client.on(Events.ShardDisconnect,(_event,id)=>pauseShard(id));
 client.on(Events.ShardReconnecting,id=>pauseShard(id));
 client.on(Events.ShardResume,id=>resumeShard(id));
 client.on(Events.ShardReady,id=>resumeShard(id));
 return {
  start(){if(started)return;started=true;for(const guild of client.guilds.cache.values())observe(guild);},
  stop(at=clock()){stopping=true;return Promise.all([...client.guilds.cache.values()].map(guild=>presence.pauseGuild(guild.id,at)));}
 };
}
