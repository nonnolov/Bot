import {quizPointEmoji} from './quiz-emoji.js';
import {ChannelType,EmbedBuilder,PermissionFlagsBits,type Client,type Guild,type GuildMember} from 'discord.js';
import {quizUnsafePermissions} from './quiz-role-safety.js';
import {quizWeek} from './quiz-time.js';
import type {QuizStanding} from './quiz-leaderboard.js';

export type QuizRewardSpec={points:number;permanentRole?:string;weeklyRole?:string};
export type QuizRewardRound={guild:string;week:number;end:number;channel:string|null;standings:QuizStanding[];rewards:Record<string,QuizRewardSpec>;announcement:'pending'|'sending'|'sent'|'review'};
export type QuizRewardTask={id:string;guild:string;week:number;user:string;rank:number;reward:QuizRewardSpec;pointsPaid:boolean;permanentState:'pending'|'done';weeklyState:'pending'|'done'};
export type QuizRoleOperation={id:string;guild:string;user:string;role:string;kind:'permanent'|'weekly'|'remove';week:number;jobId:string|null;state:'pending'|'review'};
/** All claims and completion methods must be transactional. A successful role completion
 * also updates weekly ownership / the corresponding reward job in the same transaction. */
export interface QuizRewardStore {
 sweep(now?:number):Promise<void>;
 settlements():Promise<QuizRewardRound[]>;
 rewardJobs(guild?:string,week?:number):Promise<QuizRewardTask[]>;
 payReward(id:string):Promise<unknown>;
 finishRewardRole(id:string,kind:'permanent'|'weekly'):Promise<unknown>;
 weeklyRoles(guild:string):Promise<{user:string;role:string;week:number}[]>;
 ownWeeklyRole(guild:string,user:string,role:string,week:number):Promise<unknown>;
 forgetWeeklyRole(guild:string,user:string,role:string):Promise<unknown>;
 protectedPermanentRoles(guild:string):Promise<{user:string;role:string}[]>;
 roleOperations(guild?:string):Promise<QuizRoleOperation[]>;
 beginRoleOperation(id:string,guild:string,user:string,role:string,kind:QuizRoleOperation['kind'],week:number,jobId:string|null):Promise<boolean>;
 finishRoleOperation(id:string,outcome:'done'|'review'):Promise<unknown>;
 claimAnnouncement(guild:string,week:number):Promise<boolean>;
 finishAnnouncement(guild:string,week:number,status:'sent'|'review'):Promise<unknown>;
}

const running=new WeakSet<object>();
const pair=(user:string,role:string)=>JSON.stringify([user,role]);
const opId=(kind:string,guild:string,week:number,user:string,role:string)=>JSON.stringify(['quiz',kind,guild,week,user,role]);
function missingMember(error:unknown){return (error as {code?:number})?.code===10007;}


async function safeMember(guild:Guild,user:string){try{return await guild.members.fetch({user,force:true});}catch(error){if(missingMember(error))return null;throw error;}}
async function roleTarget(guild:Guild,user:string,roleId:string,removing=false){
 const [bot,role,member]=await Promise.all([guild.members.fetchMe({force:true}),guild.roles.fetch(roleId,{force:true}),safeMember(guild,user)]);
 if(!role||role.id===guild.id||role.managed||(!removing&&quizUnsafePermissions(role.permissions.bitfield))||!bot.permissions.has(PermissionFlagsBits.ManageRoles)||bot.roles.highest.comparePositionTo(role)<=0)throw new Error('Quiz reward role is unsafe or above the bot');
 // A role can grant dangerous permissions through channel overwrites as well.
 const channels=removing?new Map():await guild.channels.fetch();
 for(const channel of channels.values())if(channel&&'permissionOverwrites' in channel){const overwrite=channel.permissionOverwrites.cache.get(roleId);if(overwrite&&quizUnsafePermissions(overwrite.allow.bitfield))throw new Error('Quiz reward role has unsafe channel permissions');}
 return member;
}
function rewardLabel(reward:QuizRewardSpec|undefined,pointEmoji:string){if(!reward)return '';return [reward.points?`${reward.points.toLocaleString('en-US')} แต้มปันสุข ${pointEmoji}`:'',reward.permanentRole?`ยศถาวร <@&${reward.permanentRole}>`:'',reward.weeklyRole?`ยศประจำสัปดาห์ <@&${reward.weeklyRole}>`:''].filter(Boolean).join(' • ');}
export function quizResultsMessage(round:QuizRewardRound,pointEmoji='🏆'){
 const body=round.standings.map((row,index)=>`${index+1}. <@${row.user}> — **${row.score.toLocaleString('en-US')} คะแนน**${rewardLabel(round.rewards[String(index+1)],pointEmoji)?`\n🎁 ${rewardLabel(round.rewards[String(index+1)],pointEmoji)}`:''}`).join('\n\n')||'ไม่มีผู้เล่นในรอบนี้';
 return {embeds:[new EmbedBuilder().setColor(0xffd348).setTitle('🏆 ผลเกมตอบคำถามปันสุขประจำสัปดาห์').setDescription(`ปิดรอบ <t:${Math.floor(round.end/1000)}:F>\n\n${body}`).setFooter({text:'รางวัลตามการตั้งค่าของรอบนี้ • ยศที่ส่งไม่สำเร็จรอผู้ดูแลตรวจสอบ'})],allowedMentions:{parse:[] as []}};
}

/** Settles every elapsed Bangkok week, pays points once in the database, and only
 * reconciles temporary roles for the newest elapsed week. Never retries an uncertain
 * Discord mutation or message send without an explicit operator resolution. */
export async function sweep(client:Pick<Client,'guilds'>,store:QuizRewardStore,now=Date.now(),report:(message:string,error:unknown)=>void=console.error){
 if(running.has(store))return;
 running.add(store);
 try{
  await store.sweep(now);
  const rounds=(await store.settlements()).sort((a,b)=>a.week-b.week||a.guild.localeCompare(b.guild));
  const eligibleWeek=quizWeek(now).start-604_800_000;
  const latest=new Map<string,QuizRewardRound>();for(const round of rounds)latest.set(round.guild,round);
  // Pending operations from a crashed process are ambiguous. Never infer ownership
  // merely because a role is present after restart.
  const blocked=new Map<string,Set<string>>();
  for(const operation of await store.roleOperations()){
   const set=blocked.get(operation.guild)??new Set<string>();set.add(pair(operation.user,operation.role));blocked.set(operation.guild,set);
   if(operation.state==='pending')try{await store.finishRoleOperation(operation.id,'review');}catch(error){report('Quiz operation review failed',error);}
  }
  const jobs=(await store.rewardJobs()).sort((a,b)=>a.week-b.week||a.rank-b.rank||a.id.localeCompare(b.id));
  for(const job of jobs)if(!job.pointsPaid)try{await store.payReward(job.id);}catch(error){report(`Quiz points failed: ${job.id}`,error);}
  for(const [guildId,current] of latest){
   try{
    const guild=await client.guilds.fetch(guildId),owned=await store.weeklyRoles(guildId);
    const ownership=new Map(owned.map(row=>[pair(row.user,row.role),row]));
    const protectedRoles=new Set((await store.protectedPermanentRoles(guildId)).map(row=>pair(row.user,row.role)));
    const desired=new Set(jobs.filter(job=>job.guild===guildId&&job.week===current.week&&job.week===eligibleWeek&&job.reward.weeklyRole).map(job=>pair(job.user,job.reward.weeklyRole!)));
    const isBlocked=(user:string,role:string)=>blocked.get(guildId)?.has(pair(user,role))??false;
    const mutate=async(member:GuildMember,user:string,role:string,kind:QuizRoleOperation['kind'],week:number,jobId:string|null)=>{
     const id=opId(kind,guildId,week,user,role);
     if(!await store.beginRoleOperation(id,guildId,user,role,kind,week,jobId))return;
     try{
      if(kind==='remove')await member.roles.remove(role,'หมดรอบยศเกมตอบคำถามปันสุข');else await member.roles.add(role,'รางวัลเกมตอบคำถามปันสุข');
      await store.finishRoleOperation(id,'done');
     }catch(error){
      const set=blocked.get(guildId)??new Set<string>();set.add(pair(user,role));blocked.set(guildId,set);
      try{await store.finishRoleOperation(id,'review');}catch(reviewError){report('Quiz role review persistence failed',reviewError);}
      report(`Quiz role operation requires review: ${id}`,error);
     }
    };
    for(const job of jobs.filter(job=>job.guild===guildId)){
     for(const kind of ['permanent','weekly'] as const){
      if((kind==='permanent'?job.permanentState:job.weeklyState)==='done')continue;
      const role=kind==='permanent'?job.reward.permanentRole:job.reward.weeklyRole;
      // Historical points and permanent rewards are delivered, temporary rewards expire.
      if(!role||(kind==='weekly'&&(job.week!==current.week||job.week!==eligibleWeek))){await store.finishRewardRole(job.id,kind);continue;}
      if(isBlocked(job.user,role))continue;
      try{
       const member=await roleTarget(guild,job.user,role);
       if(!member){await store.finishRewardRole(job.id,kind);continue;}
       if(member.roles.cache.has(role)){
        if(kind==='weekly'&&ownership.has(pair(job.user,role))&&!protectedRoles.has(pair(job.user,role)))await store.ownWeeklyRole(guildId,job.user,role,current.week);
        await store.finishRewardRole(job.id,kind);continue;
       }
       await mutate(member,job.user,role,kind,job.week,job.id);
      }catch(error){report(`Quiz role preflight failed: ${job.id}/${kind}`,error);}
     }
    }
    for(const row of owned){
     const key=pair(row.user,row.role);
     if(isBlocked(row.user,row.role))continue;
     if(protectedRoles.has(key)){await store.forgetWeeklyRole(guildId,row.user,row.role);continue;}
     if(desired.has(key))continue;
     try{
      const member=await roleTarget(guild,row.user,row.role,true);
      if(!member||!member.roles.cache.has(row.role)){await store.forgetWeeklyRole(guildId,row.user,row.role);continue;}
      await mutate(member,row.user,row.role,'remove',current.week,null);
     }catch(error){report('Quiz weekly role removal preflight failed',error);}
    }
   }catch(error){report(`Quiz guild reconciliation failed: ${guildId}`,error);}
  }
  for(const round of rounds){
   if(round.announcement==='sending'){try{await store.finishAnnouncement(round.guild,round.week,'review');}catch(error){report('Quiz announcement review failed',error);}continue;}
   if(round.announcement!=='pending'||!round.channel)continue;
   try{
    const guild=await client.guilds.fetch(round.guild),channel=await guild.channels.fetch(round.channel,{force:true}),bot=await guild.members.fetchMe({force:true});
    if(!channel||channel.type!==ChannelType.GuildText||!channel.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new Error('Quiz result channel is unavailable');
    if(!await store.claimAnnouncement(round.guild,round.week))continue;
    try{await channel.send(quizResultsMessage(round,quizPointEmoji(guild,channel.permissionsFor(bot).has(PermissionFlagsBits.UseExternalEmojis))));await store.finishAnnouncement(round.guild,round.week,'sent');}
    catch(error){try{await store.finishAnnouncement(round.guild,round.week,'review');}catch(reviewError){report('Quiz announcement review persistence failed',reviewError);}report('Quiz announcement requires review',error);}
   }catch(error){report('Quiz announcement preflight failed',error);}
  }
 }finally{running.delete(store);}
}
