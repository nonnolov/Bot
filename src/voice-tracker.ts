import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {KeyLock} from './role-lock.js';
import {VoicePointsStore} from './voice-points-store.js';

type Session={id:string;seq:number;startedAt:number;lastAt:number};
export class VoiceTracker{
 private readonly sessions=new Map<string,Map<string,Session>>();
 private readonly rates=new Map<string,number>();
 private readonly lock=new KeyLock();
 private failure:Error|undefined;
 constructor(private readonly store:Pick<VoicePointsStore,'rate'|'begin'|'credit'|'setRate'|'account'>,private readonly clock:()=>number=()=>Math.floor(performance.now()),private readonly maxGapMs=45000){}
 private run<T>(guild:string,work:()=>Promise<T>):Promise<T>{
  return this.lock.run(guild,async()=>{if(this.failure)throw this.failure;try{return await work();}catch(error){this.failure=error instanceof Error?error:new Error('Voice tracking failed');throw this.failure;}});
 }
 private async rate(guild:string){let value=this.rates.get(guild);if(value===undefined){value=await this.store.rate(guild);this.rates.set(guild,value);}return value;}
 private async flush(guild:string,user:string,session:Session,at:number){
  const elapsed=Math.floor(at-session.lastAt);if(elapsed<=0)return;
  // A long scheduler gap can mean the PC slept or the gateway was unobserved.
  if(elapsed>this.maxGapMs){session.lastAt=at;return;}
  const rate=await this.rate(guild);await this.store.credit(guild,user,session.id,session.seq+1,elapsed,rate);session.seq++;session.lastAt+=elapsed;
 }
 private async flushMembers(guild:string,members:Map<string,Session>,at:number){
  const results=await Promise.allSettled([...members].map(([user,session])=>this.flush(guild,user,session,at)));
  const failed=results.find(result=>result.status==='rejected');if(failed?.status==='rejected')throw failed.reason;
 }
 async join(guild:string,user:string,bot:boolean,at=this.clock()){
  if(bot)return;
  await this.run(guild,async()=>{let members=this.sessions.get(guild);if(members?.has(user))return;
   await this.rate(guild);const id=randomUUID();await this.store.begin(guild,user,id);
   if(!members){members=new Map();this.sessions.set(guild,members);}members.set(user,{id,seq:0,startedAt:at,lastAt:at});
  });
 }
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
 async setRate(guild:string,rateMilli:number,at=this.clock()){
  await this.run(guild,async()=>{const members=this.sessions.get(guild);if(members)await this.flushMembers(guild,members,at);
   await this.store.setRate(guild,rateMilli);this.rates.set(guild,rateMilli);
  });
 }
 async snapshot(guild:string,user:string,at=this.clock()){
  return this.run(guild,async()=>{const session=this.sessions.get(guild)?.get(user);if(session)await this.flush(guild,user,session,at);
   return {account:await this.store.account(guild,user),rateMilli:await this.rate(guild),sessionMs:session?Math.max(0,Math.floor(at-session.startedAt)):null};
  });
 }
}
