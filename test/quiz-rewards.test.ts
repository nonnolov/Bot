import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChannelType,PermissionFlagsBits,type Client} from 'discord.js';
import {sweep,quizResultsMessage,type QuizRewardStore,type QuizRewardRound,type QuizRewardTask,type QuizRoleOperation} from '../src/quiz-rewards.js';
import {quizUnsafePermissions} from '../src/quiz-role-safety.js';

function fixture(){
 const round:QuizRewardRound={guild:'g',week:Date.UTC(2026,10,8,13),end:Date.UTC(2026,10,15,13),channel:'c',standings:[{user:'u',score:150,achievedAt:1}],rewards:{'1':{points:50,weeklyRole:'r'}},announcement:'pending'};
 const job:QuizRewardTask={id:'j',guild:'g',week:round.week,user:'u',rank:1,reward:round.rewards['1'],pointsPaid:false,permanentState:'pending',weeklyState:'pending'};
 const rounds=[round],jobs=[job],owned:{user:string;role:string;week:number}[]=[],permanent:{user:string;role:string}[]=[],operations:QuizRoleOperation[]=[],roleSet=new Set<string>(),removed:string[]=[],added:string[]=[];
 let sends=0,payments=0,failAdd=false,failSend=false,missing=false,unsafe=false,overwriteUnsafe=false,botAbove=true,failCompletion=false;
 const member={roles:{cache:{has:(id:string)=>roleSet.has(id)},add:async(id:string)=>{added.push(id);roleSet.add(id);if(failAdd)throw new Error('network response lost');},remove:async(id:string)=>{removed.push(id);roleSet.delete(id);}}};
 const bot={permissions:{has:()=>true},roles:{highest:{comparePositionTo:()=>botAbove?1:0}}};
 const channel={type:ChannelType.GuildText,permissionsFor:()=>({has:()=>true}),send:async()=>{sends++;if(failSend)throw new Error('network response lost');}};
 const guild={id:'g',members:{fetchMe:async()=>bot,fetch:async()=>{if(missing)throw {code:10007};return member;}},roles:{fetch:async(id:string)=>({id,managed:false,permissions:{bitfield:unsafe?PermissionFlagsBits.Administrator:PermissionFlagsBits.SendMessages}})},channels:{fetch:async(id?:string)=>id?channel:new Map([['c',{permissionOverwrites:{cache:new Map(overwriteUnsafe?[['r',{allow:{bitfield:PermissionFlagsBits.ManageRoles}}]]:[])}}]])}};
 const store:QuizRewardStore={
  sweep:async()=>{},settlements:async()=>rounds,rewardJobs:async()=>jobs,payReward:async id=>{const j=jobs.find(j=>j.id===id)!;if(!j.pointsPaid){payments++;j.pointsPaid=true;}},
  finishRewardRole:async(id,kind)=>{jobs.find(j=>j.id===id)![kind==='weekly'?'weeklyState':'permanentState']='done';},
  weeklyRoles:async()=>owned,ownWeeklyRole:async(_g,user,role,week)=>{const row=owned.find(r=>r.user===user&&r.role===role);if(row)row.week=week;else owned.push({user,role,week});},
  forgetWeeklyRole:async(_g,user,role)=>{const i=owned.findIndex(r=>r.user===user&&r.role===role);if(i>=0)owned.splice(i,1);},
  protectedPermanentRoles:async()=>[...permanent,...jobs.filter(j=>j.reward.permanentRole).map(j=>({user:j.user,role:j.reward.permanentRole!}))],
  roleOperations:async()=>operations.filter(op=>op.state==='pending'||op.state==='review'),
  beginRoleOperation:async(id,guild,user,role,kind,week,jobId)=>{if(operations.some(op=>op.id===id))return false;operations.push({id,guild,user,role,kind,week,jobId,state:'pending'});return true;},
  finishRoleOperation:async(id,outcome)=>{const op=operations.find(op=>op.id===id)!;if(outcome==='review'){op.state='review';return;}if(failCompletion)throw new Error('database disconnected');if(op.kind==='weekly')await store.ownWeeklyRole(op.guild,op.user,op.role,op.week);if(op.kind==='remove')await store.forgetWeeklyRole(op.guild,op.user,op.role);if(op.jobId)await store.finishRewardRole(op.jobId,op.kind as 'permanent'|'weekly');operations.splice(operations.indexOf(op),1);},
  claimAnnouncement:async(_g,week)=>{const r=rounds.find(r=>r.week===week)!;if(r.announcement!=='pending')return false;r.announcement='sending';return true;},
  finishAnnouncement:async(_g,week,status)=>{rounds.find(r=>r.week===week)!.announcement=status;}
 };
 return {round,rounds,job,jobs,store,owned,permanent,operations,roleSet,removed,added,run:(offset=0)=>sweep({guilds:{fetch:async()=>guild}} as unknown as Pick<Client,'guilds'>,store,Math.max(...rounds.map(r=>r.end))+offset,()=>{}),get sends(){return sends;},get payments(){return payments;},failAdd:()=>{failAdd=true;},failSend:()=>{failSend=true;},missing:()=>{missing=true;},unsafe:()=>{unsafe=true;},overwriteUnsafe:()=>{overwriteUnsafe=true;},botNotAbove:()=>{botAbove=false;},failCompletion:()=>{failCompletion=true;}};
}

test('weekly reward is owned only after successful addition; points and announcement are once',async()=>{const f=fixture();await f.run();await f.run();assert.deepEqual(f.added,['r']);assert.deepEqual(f.owned,[{user:'u',role:'r',week:f.round.week}]);assert.equal(f.payments,1);assert.equal(f.sends,1);assert.equal(f.round.announcement,'sent');});
test('preexisting weekly role is never claimed or later removed',async()=>{const f=fixture();f.roleSet.add('r');await f.run();assert.deepEqual(f.owned,[]);f.rounds.push({...f.round,week:f.round.week+604800000,end:f.round.end+604800000,standings:[],rewards:{},announcement:'sent'});await f.run();assert.deepEqual(f.removed,[]);assert.equal(f.roleSet.has('r'),true);});
test('same weekly winner retains role and advances ownership without add/remove calls',async()=>{const f=fixture();f.roleSet.add('r');f.owned.push({user:'u',role:'r',week:0});await f.run();assert.equal(f.owned[0].week,f.round.week);assert.deepEqual(f.added,[]);assert.deepEqual(f.removed,[]);});
test('expired system role is removed but permanent overlap remains protected',async()=>{const f=fixture();f.owned.push({user:'v',role:'old',week:0},{user:'u',role:'permanent',week:0});f.roleSet.add('old');f.roleSet.add('permanent');f.permanent.push({user:'u',role:'permanent'});await f.run();assert.deepEqual(f.removed,['old']);assert.equal(f.roleSet.has('permanent'),true);});
test('catch-up skips historical weekly roles while delivering all permanent rewards and points',async()=>{const f=fixture();f.job.reward={points:50,permanentRole:'p',weeklyRole:'historical'};f.rounds.push({...f.round,week:f.round.week+604800000,end:f.round.end+604800000,rewards:{},standings:[],announcement:'sent'});await f.run();assert.deepEqual(f.added,['p']);assert.equal(f.job.weeklyState,'done');assert.equal(f.payments,1);});
test('uncertain addition is durable review and presence on retry does not claim ownership',async()=>{const f=fixture();f.failAdd();await f.run();await f.run();assert.deepEqual(f.added,['r']);assert.equal(f.operations[0].state,'review');assert.deepEqual(f.owned,[]);assert.equal(f.job.weeklyState,'pending');assert.equal(f.payments,1);});
test('failed completion after role addition also requires review',async()=>{const f=fixture();f.failCompletion();await f.run();await f.run();assert.deepEqual(f.added,['r']);assert.equal(f.operations[0].state,'review');assert.deepEqual(f.owned,[]);});
test('crash pending role operation becomes review without Discord replay',async()=>{const f=fixture();f.operations.push({id:'old',guild:'g',user:'u',role:'r',kind:'weekly',week:f.round.week,jobId:'j',state:'pending'});await f.run();assert.equal(f.operations[0].state,'review');assert.deepEqual(f.added,[]);});
test('uncertain announcement is not resent',async()=>{const f=fixture();f.failSend();await f.run();await f.run();assert.equal(f.sends,1);assert.equal(f.round.announcement,'review');});
test('interrupted announcement claim becomes review without duplicate send',async()=>{const f=fixture();f.round.announcement='sending';await f.run();assert.equal(f.sends,0);assert.equal(f.round.announcement,'review');});
test('dangerous permissions, channel overwrites and bot hierarchy prevent mutation',async()=>{for(const mode of ['unsafe','overwriteUnsafe','botNotAbove'] as const){const f=fixture();f[mode]();await f.run();assert.deepEqual(f.added,[]);assert.deepEqual(f.operations,[]);assert.equal(f.job.weeklyState,'pending');}});
test('member left guild is skipped without unsafe retries',async()=>{const f=fixture();f.missing();await f.run();assert.deepEqual(f.added,[]);assert.equal(f.job.weeklyState,'done');});
test('benign role permissions are allowed, dangerous staff powers are rejected',()=>{assert.equal(quizUnsafePermissions(PermissionFlagsBits.ViewChannel|PermissionFlagsBits.SendMessages|PermissionFlagsBits.Connect),false);for(const permission of [PermissionFlagsBits.Administrator,PermissionFlagsBits.ManageRoles,PermissionFlagsBits.ManageMessages,PermissionFlagsBits.MentionEveryone])assert.equal(quizUnsafePermissions(permission),true);});
test('results suppress mentions and show only configured rank rewards',()=>{const f=fixture();const message=quizResultsMessage(f.round);assert.deepEqual(message.allowedMentions,{parse:[]});assert.match(message.embeds[0].data.description!,/50 แต้ม/);});

test('a partial catch-up cannot grant a temporary reward from an older eligible week',async()=>{const f=fixture();await f.run(604800000);assert.deepEqual(f.added,[]);assert.equal(f.job.weeklyState,'done');assert.equal(f.payments,1);});
test('overlapping sweep calls share one in-process worker',async()=>{const f=fixture();await Promise.all([f.run(),f.run(),f.run()]);assert.deepEqual(f.added,['r']);assert.equal(f.payments,1);assert.equal(f.sends,1);});

test('expiry removes an owned role even after its permissions become dangerous',async()=>{for(const mode of ['unsafe','overwriteUnsafe'] as const){const f=fixture();f[mode]();f.owned.push({user:'v',role:'old',week:0});f.roleSet.add('old');await f.run();assert.deepEqual(f.removed,['old']);assert.deepEqual(f.added,[]);}});
