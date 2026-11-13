import {performance} from 'node:perf_hooks';
import type {VoiceTracker} from './voice-tracker.js';

type VoiceMember={id:string;connected:boolean;bot?:boolean;media?:boolean};
type Observed={members:Map<string,VoiceMember>};
export class VoicePresence{
 private readonly guilds=new Map<string,Observed>();
 private readonly lookups=new Map<string,Promise<boolean>>();
 private readonly lookupQueue:(()=>void)[]=[];
 private activeLookups=0;
 constructor(private readonly tracker:Pick<VoiceTracker,'join'|'leave'|'stopGuild'>,private readonly resolveBot:(guild:string,user:string)=>Promise<boolean>,private readonly clock:()=>number=()=>performance.now()){}
 private lookup(guild:string,user:string):Promise<boolean>{
  const key=JSON.stringify([guild,user]);const existing=this.lookups.get(key);if(existing)return existing;
  let resolve!:(bot:boolean)=>void,reject!:(error:unknown)=>void;const pending=new Promise<boolean>((ok,fail)=>{resolve=ok;reject=fail;});this.lookups.set(key,pending);
  this.lookupQueue.push(()=>{void Promise.resolve().then(()=>this.resolveBot(guild,user)).then(resolve,reject).finally(()=>{this.activeLookups--;if(this.lookups.get(key)===pending)this.lookups.delete(key);this.pumpLookups();});});
  this.pumpLookups();return pending;
 }
 private pumpLookups(){while(this.activeLookups<4&&this.lookupQueue.length){this.activeLookups++;this.lookupQueue.shift()!();}}
 async observeGuild(guild:string,members:VoiceMember[],at=this.clock()){
  if(this.guilds.has(guild))return;this.guilds.set(guild,{members:new Map()});
  await Promise.all(members.map(member=>this.update(guild,member,at)));
 }
 async update(guild:string,member:VoiceMember,at=this.clock()){
  const observed=this.guilds.get(guild);if(!observed)return;
  if(!member.connected){observed.members.delete(member.id);await this.tracker.leave(guild,member.id,at);return;}
  const current={...member};observed.members.set(member.id,current);
  if(current.bot!==undefined){await this.tracker.join(guild,current.id,current.bot,at,current.media??false);return;}
  let bot:boolean;try{bot=await this.lookup(guild,current.id);}catch{return;}
  if(this.guilds.get(guild)!==observed||observed.members.get(current.id)!==current)return;
  current.bot=bot;await this.tracker.join(guild,current.id,bot,this.clock(),current.media??false);
 }
 async pauseGuild(guild:string,at=this.clock()){
  if(!this.guilds.delete(guild))return;await this.tracker.stopGuild(guild,at);
 }
 async retryUnknown(){
  const tasks:Promise<void>[]=[];for(const [guild,observed] of this.guilds)for(const member of observed.members.values())if(member.bot===undefined)tasks.push(this.update(guild,member));
  await Promise.all(tasks);
 }
}
