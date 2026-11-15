import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MessageFlags,type Interaction,type Client} from 'discord.js';
import {createQuizIntegration} from '../src/quiz-discord.js';
import type {QuizStore} from '../src/quiz-store.js';
const question={id:'q',text:'2+2?',answers:['4','3','2','1'],correct:0};
function fakeInteraction(kind:'start'|'score'|'answer'|'other'='start'){
 const calls:{method:string;data:unknown}[]=[];
 return {calls,interaction:{inCachedGuild:()=>true,isChatInputCommand:()=>false,isButton:()=>true,customId:kind==='start'?'quiz_start':kind==='score'?'quiz_view_my_score':kind==='answer'?'quiz_answer:s:0':'unrelated',guild:{id:'g'},user:{id:'u',bot:false},createdTimestamp:12345,deferred:false,replied:false,message:{flags:{has:()=>true},edit:async(data:unknown)=>{calls.push({method:'messageEdit',data});}},deferReply:async function(this:{deferred:boolean},data:unknown){this.deferred=true;calls.push({method:'defer',data});},editReply:async(data:unknown)=>{calls.push({method:'edit',data});}} as unknown as Interaction};
}
function integration(store:Partial<QuizStore>){return createQuizIntegration({} as Client,store as QuizStore,{checkBotAdmin:async()=>{},gachaRoleCount:async()=>7});}
test('quiz starts privately and arms only after Discord displays snapshot',async()=>{
 const i=fakeInteraction();const api=integration({settings:async()=>({gameChannel:'game'} as never),startQuestion:async(g,u,count)=>{assert.equal(count,7);return {id:'s',question,armed:false} as never;},armQuestion:async()=>{assert.equal(i.calls.at(-1)?.method,'edit');return {} as never;}});
 assert.equal(await api.handle(i.interaction),true);assert.deepEqual(i.calls[0],{method:'defer',data:{flags:MessageFlags.Ephemeral}});assert.match(JSON.stringify(i.calls),/quiz_answer:s:0/);assert.doesNotMatch(JSON.stringify(i.calls),/correct/);
});
test('personal score is private and shows rank outside top ten',async()=>{
 const i=fakeInteraction('score');await integration({personalScore:async()=>({score:150,rank:22,playedToday:3,achievedAt:1})}).handle(i.interaction);assert.equal((i.calls[0].data as {flags:number}).flags,MessageFlags.Ephemeral);assert.match(JSON.stringify(i.calls),/22/);assert.match(JSON.stringify(i.calls),/3\/10/);
});
test('answer uses Discord interaction timestamp and disables old private buttons',async()=>{
 const i=fakeInteraction('answer');await integration({answerQuestion:async(g,u,id,selected,now)=>{assert.deepEqual([g,u,id,selected,now],['g','u','s',0,12345]);return {id,question,selected,startedAt:12300,answeredAt:12345,score:150} as never;}}).handle(i.interaction);assert.match(JSON.stringify(i.calls),/150/);assert.equal(i.calls.at(-1)?.method,'messageEdit');
});
test('unrelated interactions are ignored without responding',async()=>{const i=fakeInteraction('other');assert.equal(await integration({}).handle(i.interaction),false);assert.deepEqual(i.calls,[]);});
test('store failures produce a private handled error',async()=>{const i=fakeInteraction('score');const old=console.error;console.error=()=>{};try{assert.equal(await integration({personalScore:async()=>{throw new Error('not available');}}).handle(i.interaction),true);assert.match(JSON.stringify(i.calls),/not available/);}finally{console.error=old;}});
test('recovery commands require actual Discord Administrator permission',async()=>{
 const calls:unknown[]=[];const i={inCachedGuild:()=>true,isChatInputCommand:()=>true,isButton:()=>false,commandName:'รายการควิซค้าง',guild:{id:'g',members:{fetch:async()=>({permissions:{has:()=>false}})}},user:{id:'u'},deferred:false,replied:false,deferReply:async function(this:{deferred:boolean},data:unknown){this.deferred=true;calls.push(data);},editReply:async(data:unknown)=>{calls.push(data);}} as unknown as Interaction;const old=console.error;console.error=()=>{};try{assert.equal(await integration({roleOperations:async()=>{throw new Error('must not read');}}).handle(i),true);assert.match(JSON.stringify(calls),/Administrator/);assert.doesNotMatch(JSON.stringify(calls),/must not read/);}finally{console.error=old;}
});
function adminCommand(name:string,actorAdmin:boolean,channels:Record<string,string>={}){
 const calls:unknown[]=[];const guild={id:'g',members:{fetch:async()=>({permissions:{has:()=>actorAdmin}})}};
 const interaction={inCachedGuild:()=>true,isChatInputCommand:()=>true,isButton:()=>false,commandName:name,guild,user:{id:'admin'},deferred:false,replied:false,options:{getChannel:(key:string)=>({id:channels[key]}),getSubcommand:()=> 'รายการ',getInteger:()=>null,getString:()=>null},deferReply:async function(this:{deferred:boolean}){this.deferred=true;},editReply:async(data:unknown)=>{calls.push(data);}} as unknown as Interaction;
 return {calls,guild,interaction};
}
test('administrator can retire uncertain panels by moving channels without touching old messages',async()=>{
 const i=adminCommand('ตั้งค่าควิซ',true,{'ห้องตู้':'new-game','ห้องอันดับ':'new-board','ห้องผล':'results'});
 let state={gameChannel:'old-game',leaderboardChannel:'old-board',gameMessage:null,leaderboardMessage:null,gamePending:true,leaderboardPending:true,rewards:{}};
 Object.assign(i.guild,{channels:{fetch:async(id:string)=>{assert.ok(!id.startsWith('old-'),'old uncertain channels must remain untouched');return {id,type:0,permissionsFor:()=>({has:()=>true}),send:async()=>({id:`message-${id}`})};}},members:{fetch:async()=>({permissions:{has:()=>true}}),fetchMe:async()=>({})}});
 const store={settings:async()=>state,configure:async(_g:string,patch:object)=>{state={...state,...patch};return state;},standings:async()=>[]} as unknown as QuizStore;
 await createQuizIntegration({user:{id:'bot'}} as Client,store,{checkBotAdmin:async()=>{},gachaRoleCount:async()=>1}).handle(i.interaction);
 assert.equal(state.gameChannel,'new-game');assert.equal(state.gameMessage,'message-new-game');assert.equal(state.gamePending,false);assert.equal(state.leaderboardPending,false);assert.match(JSON.stringify(i.calls),/ลบข้อความเก่าด้วยตนเอง/);
});
test('delegated administrator cannot retire an uncertain panel',async()=>{
 const i=adminCommand('ตั้งค่าควิซ',false,{'ห้องตู้':'new-game','ห้องอันดับ':'new-board','ห้องผล':'results'});Object.assign(i.guild,{channels:{fetch:async()=>({type:0,permissionsFor:()=>({has:()=>true})})},members:{fetch:async()=>({permissions:{has:()=>false}}),fetchMe:async()=>({})}});let writes=0;
 const old=console.error;console.error=()=>{};try{await integration({settings:async()=>({gameChannel:'old',gamePending:true} as never),configure:async()=>{writes++;return {} as never;}}).handle(i.interaction);}finally{console.error=old;}assert.equal(writes,0);assert.match(JSON.stringify(i.calls),/Administrator/);
});
test('retired public panel cannot start another quiz',async()=>{
 const i=fakeInteraction();Object.assign(i.interaction,{channelId:'old-game',message:{id:'old-message',flags:{has:()=>false}}});let starts=0;const old=console.error;console.error=()=>{};try{await integration({settings:async()=>({gameChannel:'new-game',gameMessage:'new-message'} as never),startQuestion:async()=>{starts++;return {} as never;}}).handle(i.interaction);}finally{console.error=old;}assert.equal(starts,0);assert.match(JSON.stringify(i.calls),/เลิกใช้งานแล้ว/);
});
test('question list stays within Discord content limit with maximum length entries',async()=>{
 const i=adminCommand('คำถามควิซ',true);const questions=Array.from({length:10},(_,n)=>({id:String(n).padEnd(64,'i'),category:'c'.repeat(60),text:'q'.repeat(500),answers:['a','b','c','d'],correct:0}));await integration({questions:async()=>questions as never}).handle(i.interaction);const content=(i.calls.at(-1) as {content:string}).content;assert.ok(content.length<=2000,`content had ${content.length} characters`);for(const q of questions)assert.ok(content.includes(q.id));
});
test('same-channel uncertain panel still requires complete history scan before sending',async()=>{
 const i=adminCommand('ตั้งค่าควิซ',true,{'ห้องตู้':'game','ห้องอันดับ':'board','ห้องผล':'results'});let state={gameChannel:'game',leaderboardChannel:'board',gameMessage:null,leaderboardMessage:null,gamePending:true,leaderboardPending:true,rewards:{}};let scans=0,sends=0;
 const history=Object.assign(new Map(Array.from({length:100},(_,n)=>[String(n),{id:String(n),author:{id:'other'},components:[]}])),{last:()=>({id:'last'})});Object.assign(i.guild,{channels:{fetch:async()=>({type:0,permissionsFor:()=>({has:()=>true}),messages:{fetch:async()=>{scans++;return history;}},send:async()=>{sends++;return {id:'unexpected'};}})},members:{fetch:async()=>({permissions:{has:()=>true}}),fetchMe:async()=>({})}});
 const store={settings:async()=>state,configure:async(_g:string,patch:object)=>{state={...state,...patch};return state;}} as unknown as QuizStore;const old=console.error;console.error=()=>{};try{await createQuizIntegration({user:{id:'bot'}} as Client,store,{checkBotAdmin:async()=>{},gachaRoleCount:async()=>1}).handle(i.interaction);}finally{console.error=old;}assert.equal(scans,10);assert.equal(sends,0);assert.equal(state.gamePending,true);assert.match(JSON.stringify(i.calls),/ตรวจสอบข้อความควิซเดิมไม่ได้/);
});
test('unchanged panels are fetched but do not edit or reupload on refresh',async()=>{
 let score=150,fetches=0,edits=0,uploads=0,failNext=false;
 const message={id:'board-message',author:{id:'bot'},edit:async(data:{files?:unknown[]})=>{if(failNext){failNext=false;throw new Error('network');}edits++;uploads+=(data.files?.length??0);}};
 const guild={id:'g',members:{fetchMe:async()=>({})},channels:{fetch:async()=>({type:0,permissionsFor:()=>({has:()=>true}),messages:{fetch:async(options:{force?:boolean})=>{assert.equal(options.force,true);fetches++;return message;}}})}};
 const api=createQuizIntegration({user:{id:'bot'}} as Client,{settings:async()=>({gameChannel:null,leaderboardChannel:'board',leaderboardMessage:'board-message',rewards:{}}),standings:async()=>[{user:'u',score,achievedAt:1}]} as unknown as QuizStore,{checkBotAdmin:async()=>{},gachaRoleCount:async()=>1});
 await api.refreshGuild(guild as never);await api.refreshGuild(guild as never);assert.equal(fetches,2);assert.equal(edits,1);assert.equal(uploads,1);
 score=300;await api.refreshGuild(guild as never);assert.equal(edits,2);assert.equal(uploads,2);
 score=450;failNext=true;await assert.rejects(api.refreshGuild(guild as never),/network/);await api.refreshGuild(guild as never);assert.equal(edits,3,'failed renders must retry rather than enter the cache');
});
test('paused quiz rejects old private next buttons before requesting a new question',async()=>{const i=fakeInteraction();let starts=0;const old=console.error;console.error=()=>{};try{await integration({settings:async()=>({gameChannel:'game',enabled:false} as never),startQuestion:async()=>{starts++;throw new Error('should not start');}}).handle(i.interaction);}finally{console.error=old;}assert.equal(starts,0);assert.match(JSON.stringify(i.calls),/ปิดชั่วคราว/);});
test('closing stores cutoff schedule even when Discord panel is unavailable',async()=>{const i=adminCommand('ปิดควิซ',true);let saved:unknown;const old=console.error;console.error=()=>{};try{await integration({settings:async()=>({gameChannel:'game'} as never),scheduleClose:async()=>{saved='scheduled';return {gameChannel:'game',enabled:true,closeAt:2208988800000} as never;}}).handle(i.interaction);}finally{console.error=old;}assert.equal(saved,'scheduled');assert.match(JSON.stringify(i.calls),/ตั้งเวลาปิดระบบหลังจบรอบ/);assert.match(JSON.stringify(i.calls),/บันทึกสถานะแล้ว/);});
test('only configured administrators can change quiz enabled state',async()=>{const i=adminCommand('ปิดควิซ',false);let writes=0;const old=console.error;console.error=()=>{};try{await createQuizIntegration({} as Client,{configure:async()=>{writes++;return {} as never;}} as unknown as QuizStore,{checkBotAdmin:async()=>{throw new Error('ไม่มีสิทธิ์');},gachaRoleCount:async()=>0}).handle(i.interaction);}finally{console.error=old;}assert.equal(writes,0);assert.match(JSON.stringify(i.calls),/ไม่มีสิทธิ์/);});
test('closed leaderboard shows saved final rewards rather than later configuration edits',async()=>{let rendered='';const cutoff=Date.now()-1000;const message={id:'board',author:{id:'bot'},edit:async(data:unknown)=>{rendered=JSON.stringify(data);}};const guild={id:'g',members:{fetchMe:async()=>({})},channels:{fetch:async()=>({type:0,permissionsFor:()=>({has:()=>true}),messages:{fetch:async()=>message}})}};const api=createQuizIntegration({user:{id:'bot'}} as Client,{settings:async()=>({gameChannel:null,leaderboardChannel:'board',leaderboardMessage:'board',closeAt:cutoff,rewards:{'1':{points:999}}}),standings:async()=>[{user:'u',score:150,achievedAt:1}],settlements:async()=>[{guild:'g',week:cutoff-604800000,rewards:{'1':{points:30}}}]} as unknown as QuizStore,{checkBotAdmin:async()=>{},gachaRoleCount:async()=>0});await api.refreshGuild(guild as never);assert.match(rendered,/30 แต้มปันสุข/);assert.doesNotMatch(rendered,/999 แต้มปันสุข/);});
