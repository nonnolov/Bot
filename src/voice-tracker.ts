import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {KeyLock} from './role-lock.js';
import {VoicePointsStore} from './voice-points-store.js';

export class VoiceEventError extends Error {}
type Session={id:string;seq:number;startedAt:number;lastAt:number;media:boolean};
export class VoiceTracker{
 private readonly sessions=new Map<string,Map<string,Session>>();
 private readonly rates=new Map<string,number>();
 private readonly events=new Map<string,{multiplier:number;mediaMultiplier:number;end:number}>();
 private readonly lock=new KeyLock();
 private failure:Error|undefined;
 constructor(private readonly store:Pick<VoicePointsStore,'rate'|'begin'|'credit'|'setRate'|'account'> & Partial<Pick<VoicePointsStore,'event'|'setEvent'|'stopEvent'>>,private readonly clock:()=>number=()=>Math.floor(performance.now()),private readonly maxGapMs=45000,private readonly wallClock:()=>number=()=>Date.now()){}
 private run<T>(guild:string,work:()=>Promise<T>):Promise<T>{
  return this.lock.run(guild,async()=>{if(this.failure)throw this.failure;try{return await work();}catch(error){if(error instanceof VoiceEventError)throw error;this.failure=error instanceof Error?error:new Error('Voice tracking failed');throw this.failure;}});
 }
 private async rate(guild:string){let value=this.rates.get(guild);if(value===undefined){value=await this.store.rate(guild);this.rates.set(guild,value);const event=await this.store.event?.(guild);if(event?.endsAt&&event.endsAt>this.wallClock())this.events.set(guild,{multiplier:event.multiplier,mediaMultiplier:event.mediaMultiplier,end:this.clock()+event.endsAt-this.wallClock()});}return value;}
 private async flush(guild:string,user:string,session:Session,at:number){
  const elapsed=Math.floor(at-session.lastAt);if(elapsed<=0)return;
  // A long scheduler gap can mean the PC slept or the gateway was unobserved.
  if(elapsed>this.maxGapMs){session.lastAt=at;return;}
  const rate=await this.rate(guild);const event=this.events.get(guild);const boosted=event?Math.max(0,Math.min(elapsed,Math.floor(event.end-session.lastAt))):0;
  if(boosted){const eventCenti=Math.round(event!.multiplier*100),mediaCenti=session.media?Math.round(event!.mediaMultiplier*100):100;await this.store.credit(guild,user,session.id,session.seq+1,boosted,rate*eventCenti*mediaCenti,10000);session.seq++;session.lastAt+=boosted;}
  const rest=elapsed-boosted;if(rest){await this.store.credit(guild,user,session.id,session.seq+1,rest,rate);session.seq++;session.lastAt+=rest;}

 }
 private async flushMembers(guild:string,members:Map<string,Session>,at:number){
  const results=await Promise.allSettled([...members].map(([user,session])=>this.flush(guild,user,session,at)));
  const failed=results.find(result=>result.status==='rejected');if(failed?.status==='rejected')throw failed.reason;
 }
 async join(guild:string,user:string,bot:boolean,at=this.clock(),media=false){
  if(bot)return;
  await this.run(guild,async()=>{let members=this.sessions.get(guild);const existing=members?.get(user);if(existing){if(existing.media!==media){await this.flush(guild,user,existing,at);existing.media=media;}return;}
   await this.rate(guild);const id=randomUUID();await this.store.begin(guild,user,id);
   if(!members){members=new Map();this.sessions.set(guild,members);}members.set(user,{id,seq:0,startedAt:at,lastAt:at,media});
  });
 }
 async setMedia(guild:string,user:string,media:boolean,at=this.clock()){await this.run(guild,async()=>{const session=this.sessions.get(guild)?.get(user);if(session&&session.media!==media){await this.flush(guild,user,session,at);session.media=media;}});}
 async leave(guild:string,user:string,at=this.clock()){
  await this.run(guild,async()=>{const members=this.sessions.get(guild),session=members?.get(user);if(!session)return;
   await this.flush(guild,user,session,at);members!.delete(user);if(!members!.size)this.sessions.delete(guild);
  });
 }
 async stopGuild(guild:string,at=this.clock()){
  await this.run(guild,async()=>{const members=this.sessions.get(guild);if(!members)return;
   await this.flushMembers(guild,members,at);this.sessions.delete(guild);
  });
 }
 async checkpointAll(at=this.clock()){
  for(const guild of [...this.sessions.keys()])await this.run(guild,async()=>{const members=this.sessions.get(guild);if(members)await this.flushMembers(guild,members,at);});
 }
 async startEvent(guild:string,multiplier:number,durationMs:number,at=this.clock(),mediaMultiplier=1.25,channel:string|null=null){
  if(!Number.isFinite(multiplier)||multiplier<1||multiplier>10||Math.abs(multiplier*100-Math.round(multiplier*100))>1e-7||!Number.isFinite(mediaMultiplier)||mediaMultiplier<1||mediaMultiplier>10||Math.abs(mediaMultiplier*100-Math.round(mediaMultiplier*100))>1e-7||!Number.isSafeInteger(durationMs)||durationMs<60000||durationMs>30*86400000)throw new VoiceEventError('ตัวคูณต้องอยู่ระหว่าง 1–10 ทศนิยมไม่เกิน 2 ตำแหน่ง และระยะเวลา 1 นาทีถึง 30 วัน');
  return await this.run(guild,async()=>{const rate=await this.rate(guild);const previous=this.events.get(guild);const replaced=!!previous&&previous.end>at;if(rate*multiplier*mediaMultiplier>1000000)throw new VoiceEventError('อัตราหลังคูณเกิน 1000 แต้มต่อชั่วโมง');const members=this.sessions.get(guild);if(members)await this.flushMembers(guild,members,at);if(!this.store.setEvent)throw new Error('ไม่สามารถบันทึกอีเวนต์');const endsAt=this.wallClock()+durationMs;await this.store.setEvent(guild,multiplier,endsAt,mediaMultiplier,channel);this.events.set(guild,{multiplier,mediaMultiplier,end:this.clock()+endsAt-this.wallClock()});return {endsAt,base:rate/1000,replaced};});
 }
 async stopEvent(guild:string,at=this.clock()){await this.run(guild,async()=>{await this.rate(guild);const members=this.sessions.get(guild);if(members)await this.flushMembers(guild,members,at);if(!this.store.stopEvent)throw new Error('ไม่สามารถบันทึกอีเวนต์');await this.store.stopEvent(guild,this.wallClock());this.events.delete(guild);});}
 async setRate(guild:string,rateMilli:number,at=this.clock()){
  await this.run(guild,async()=>{await this.rate(guild);const event=this.events.get(guild);if(event&&event.end>at&&rateMilli*event.multiplier*event.mediaMultiplier>1000000)throw new VoiceEventError('อัตราหลังคูณเกิน 1000 แต้มต่อชั่วโมง');const members=this.sessions.get(guild);if(members)await this.flushMembers(guild,members,at);
   await this.store.setRate(guild,rateMilli);this.rates.set(guild,rateMilli);
  });
 }
 async snapshot(guild:string,user:string,at=this.clock()){
  return this.run(guild,async()=>{const session=this.sessions.get(guild)?.get(user);if(session)await this.flush(guild,user,session,at);
   const base=await this.rate(guild),event=this.events.get(guild);return {account:await this.store.account(guild,user),rateMilli:base*(event&&event.end>at?event.multiplier*(session?.media?event.mediaMultiplier:1):1),event:event&&event.end>at?{multiplier:event.multiplier,mediaMultiplier:event.mediaMultiplier,endsAt:Math.floor(this.wallClock()+event.end-at)}:null,sessionMs:session?Math.max(0,Math.floor(at-session.startedAt)):null};
  });
 }
}
