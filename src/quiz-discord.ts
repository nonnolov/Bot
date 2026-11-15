import {quizPointEmoji} from './quiz-emoji.js';
import {ChannelType,MessageFlags,PermissionFlagsBits,EmbedBuilder,type Client,type Guild,type GuildMember,type Interaction,type ChatInputCommandInteraction} from 'discord.js';
import {KeyLock} from './role-lock.js';
import type {QuizStore,QuizSettings} from './quiz-store.js';
import {loadQuizBank,type QuizBankEntry} from './quiz-bank.js';
import {quizPanel,quizAnswerMessage,quizLeaderboard,quizRewardLabels,quizNextButton} from './quiz-ui.js';
import {quizUnsafePermissions} from './quiz-role-safety.js';

const adminCommands=new Set(['ปิดควิซ','เปิดควิซ','ตั้งค่าควิซ','รางวัลควิซ','คำถามควิซ','รายการควิซค้าง','จัดการยศควิซค้าง','จัดการประกาศควิซค้าง']);
const playerCommands=new Set(['ควิซ','คะแนนควิซ']);
const noMentions={parse:[] as []};
export function createQuizIntegration(client:Client,store:QuizStore,options:{checkBotAdmin:(member:GuildMember)=>Promise<void>;gachaRoleCount:(guild:string)=>Promise<number>}){
 const locks=new KeyLock();
 const renderedPanels=new Map<string,{message:string;channel:string;signature:string}>();
 let refreshing=false;
 async function channel(guild:Guild,id:string){const result=await guild.channels.fetch(id);if(!result||result.type!==ChannelType.GuildText)throw new Error('ไม่พบห้องข้อความควิซ');const me=await guild.members.fetchMe();if(!result.permissionsFor(me).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks,PermissionFlagsBits.AttachFiles,PermissionFlagsBits.ReadMessageHistory]))throw new Error('บอทต้องมีสิทธิ์ดูห้อง ส่งข้อความ ฝังลิงก์ แนบไฟล์ และอ่านประวัติข้อความ');return result;}
 async function updatePanel(guild:Guild,settings:QuizSettings,kind:'game'|'leaderboard'){
  const channelId=kind==='game'?settings.gameChannel:settings.leaderboardChannel;if(!channelId)return;
  const ch=await channel(guild,channelId);const messageId=kind==='game'?settings.gameMessage:settings.leaderboardMessage;
  const pending=kind==='game'?settings.gamePending:settings.leaderboardPending;
  const finalRound=kind==='leaderboard'&&settings.closeAt&&Date.now()>=settings.closeAt?(await store.settlements()).find(round=>round.guild===guild.id&&round.week===settings.closeAt!-604800000):undefined;
  const payload=kind==='game'?quizPanel(settings.enabled!==false&&(!settings.closeAt||Date.now()<settings.closeAt),settings.closeAt):quizLeaderboard(await store.standings(guild.id),quizRewardLabels(finalRound?.rewards??settings.rewards,quizPointEmoji(guild,ch.permissionsFor(await guild.members.fetchMe()).has(PermissionFlagsBits.UseExternalEmojis))),settings.closeAt);
  const renderKey=`${guild.id}:${kind}`,signature=JSON.stringify(payload);
  if(messageId){try{const message=await ch.messages.fetch({message:messageId,force:true});if(message.author.id!==client.user?.id)throw new Error('ข้อความควิซไม่ใช่ของบอท');const rendered=renderedPanels.get(renderKey);if(rendered?.message===messageId&&rendered.channel===channelId&&rendered.signature===signature)return;await message.edit({...payload,attachments:[]});renderedPanels.set(renderKey,{message:messageId,channel:channelId,signature});return;}catch(error){if((error as {code?:number}).code!==10008)throw error;renderedPanels.delete(renderKey);}}
  let recovered; if(pending){let before:string|undefined;let complete=false;const found=[];for(let page=0;page<10;page++){const messages=await ch.messages.fetch({limit:100,...(before?{before}:{})});for(const message of messages.values())if(message.author.id===client.user?.id&&message.components.some(row=>'components' in row&&row.components.some(component=>'customId' in component&&component.customId===(kind==='game'?'quiz_start':'quiz_view_my_score'))))found.push(message);if(messages.size<100){complete=true;break;}before=messages.last()!.id;}if(!complete||found.length>1)throw new Error('ตรวจสอบข้อความควิซเดิมไม่ได้ กรุณาลบข้อความซ้ำหรือใช้ห้องใหม่');recovered=found[0];}
  await store.configure(guild.id,kind==='game'?{gamePending:true}:{leaderboardPending:true});
  const message=recovered?await recovered.edit({...payload,attachments:[]}):await ch.send(payload);
  await store.configure(guild.id,kind==='game'?{gameMessage:message.id,gamePending:false}:{leaderboardMessage:message.id,leaderboardPending:false});
  renderedPanels.set(renderKey,{message:message.id,channel:channelId,signature});
 }
 async function refreshGuild(guild:Guild){await locks.run(guild.id,async()=>{const settings=await store.settings(guild.id);if(!settings)return;await updatePanel(guild,settings,'game');await updatePanel(guild,settings,'leaderboard');});}
 async function refreshAll(){if(refreshing)return;refreshing=true;try{for(const id of await store.guilds())try{await refreshGuild(await client.guilds.fetch(id));}catch(error){console.error(`Quiz panel refresh failed for ${id}:`,error);}}finally{refreshing=false;}}
 async function validateRole(guild:Guild,actor:GuildMember,id:string){const role=await guild.roles.fetch(id);const me=await guild.members.fetchMe({force:true});if(!role||role.id===guild.id||role.managed)throw new Error('ยศรางวัลไม่ถูกต้องหรือจัดการโดยแอปอื่น');if(!me.permissions.has(PermissionFlagsBits.ManageRoles)||me.roles.highest.comparePositionTo(role)<=0)throw new Error('บอทต้องมีสิทธิ์จัดการยศและอยู่สูงกว่ายศรางวัล');if(actor.id!==guild.ownerId&&actor.roles.highest.comparePositionTo(role)<=0)throw new Error('ยศรางวัลต้องอยู่ต่ำกว่ายศผู้ตั้งค่า');let unsafe=quizUnsafePermissions(role.permissions.bitfield);for(const ch of (await guild.channels.fetch()).values())if(ch&&'permissionOverwrites' in ch){const overwrite=ch.permissionOverwrites.cache.get(id);if(overwrite&&quizUnsafePermissions(overwrite.allow.bitfield))unsafe=true;}if(unsafe)throw new Error('ไม่สามารถตั้งยศรางวัลที่ให้สิทธิ์จัดการเซิร์ฟเวอร์ สมาชิก หรือยศ');if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator เพื่อตั้งยศรางวัล');}
 async function configure(i:ChatInputCommandInteraction<'cached'>){
  const diagnostic=i.commandName==='ตั้งค่าควิซ';const started=Date.now();let phase='member';
  const stage=(next:string)=>{phase=next;if(diagnostic)console.info(`[Quiz setup ${i.id}] ${phase} (${Date.now()-started}ms)`);};
  const watchdog=diagnostic?setInterval(()=>console.warn(`[Quiz setup ${i.id}] still waiting: ${phase} (${Date.now()-started}ms)`),15000):undefined;watchdog?.unref();
  try{stage('member');const actor=await i.guild.members.fetch({user:i.user.id,force:true});stage('authorization');await options.checkBotAdmin(actor);stage('guild lock');
  await locks.run(i.guild.id,async()=>{stage('lock acquired');
   if(['รายการควิซค้าง','จัดการยศควิซค้าง','จัดการประกาศควิซค้าง'].includes(i.commandName)){
    if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator');
    if(i.commandName==='รายการควิซค้าง'){const operations=await store.roleOperations(i.guild.id),rounds=(await store.settlements()).filter(r=>r.guild===i.guild.id&&(r.announcement==='review'||r.announcement==='sending'));const lines=[...operations.map(op=>`ยศ: ${op.id} | ${op.kind} | สมาชิก ${op.user} | ยศ ${op.role} | ${op.state}`),...rounds.map(r=>`ประกาศ: ${r.week} | ห้อง ${r.channel} | ${r.announcement}`)];const page=i.options.getInteger('หน้า')??1;await i.editReply({content:`หน้า ${page}/${Math.max(1,Math.ceil(lines.length/5))}\n${lines.slice((page-1)*5,page*5).join('\n')||'ไม่มีรายการค้าง'}`,allowedMentions:noMentions});return;}
    if(i.commandName==='จัดการยศควิซค้าง'){const id=i.options.getString('รหัส',true),op=(await store.roleOperations(i.guild.id)).find(r=>r.id===id);if(!op||op.state!=='review')throw new Error('ไม่พบรายการที่รอตรวจสอบ หรือรายการยังทำงานอยู่');const decision=i.options.getString('ผล',true);if(decision!=='done'&&decision!=='retry')throw new Error('ผลไม่ถูกต้อง');await store.resolveRoleOperation(id,decision);await i.editReply('บันทึกผลตรวจสอบยศแล้ว');return;}
    const week=Number(i.options.getString('รอบ',true)),decision=i.options.getString('ผล',true);const round=(await store.settlements()).find(r=>r.guild===i.guild.id&&r.week===week);if(!Number.isSafeInteger(week)||!round||round.announcement!=='review')throw new Error('ไม่พบประกาศที่รอตรวจสอบ หรือประกาศยังทำงานอยู่');if(decision!=='sent'&&decision!=='retry')throw new Error('ผลไม่ถูกต้อง');await store.resolveAnnouncement(i.guild.id,week,decision);await i.editReply('บันทึกผลตรวจสอบประกาศแล้ว');return;
   }
   if(i.commandName==='ปิดควิซ'||i.commandName==='เปิดควิซ'){
    const current=await store.settings(i.guild.id);if(!current?.gameChannel)throw new Error('ยังไม่ได้ตั้งค่าควิซ');const enabled=i.commandName==='เปิดควิซ';const updated=enabled?await store.reopen(i.guild.id):await store.scheduleClose(i.guild.id);let panelUpdated=true;try{await updatePanel(i.guild,updated,'game');}catch(error){panelUpdated=false;console.error('Quiz status saved but panel refresh failed:',error);}await i.editReply((enabled?'เปิดระบบควิซแล้ว และยกเลิกการตั้งเวลาปิดเดิม':`ตั้งเวลาปิดระบบหลังจบรอบ <t:${Math.floor(updated.closeAt!/1000)}:F> แล้ว สมาชิกยังเล่นได้จนถึงเวลานั้น ระบบจะสรุปอันดับ แจกรางวัลรอบสุดท้าย และไม่เริ่มรอบใหม่`)+(panelUpdated?'':'\nบันทึกสถานะแล้ว แต่ปรับแผงไม่สำเร็จ กรุณาตรวจสิทธิ์บอทในห้องตู้'));return;
   }
   if(i.commandName==='ตั้งค่าควิซ'){
    const game=i.options.getChannel('ห้องตู้',true).id,board=i.options.getChannel('ห้องอันดับ',true).id,result=i.options.getChannel('ห้องผล',true).id;
    stage('game channel');await channel(i.guild,game);stage('leaderboard channel');await channel(i.guild,board);stage('result channel');await channel(i.guild,result);
    stage('read settings');const old=await store.settings(i.guild.id);
    let retiredPending=false;
    // A real administrator can retire an uncertain panel by moving to a new channel.
    // Unknown old messages remain untouched and their buttons fail the persisted-ID check.
    for(const [oldChannel,oldMessage,newChannel,pending] of [[old?.gameChannel,old?.gameMessage,game,old?.gamePending],[old?.leaderboardChannel,old?.leaderboardMessage,board,old?.leaderboardPending]] as const)if(oldChannel&&oldChannel!==newChannel){
     if(pending){if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator เพื่อย้ายห้องที่มีข้อความรอตรวจสอบ');retiredPending=true;continue;}
     if(oldMessage)try{const ch=await channel(i.guild,oldChannel);const message=await ch.messages.fetch(oldMessage);if(message.author.id!==client.user?.id)throw new Error('ข้อความเดิมไม่ใช่ของบอท');await message.delete();}catch(error){if(![10003,10008].includes((error as {code?:number}).code??0))throw error;}
    }
    stage('save settings');const settings=await store.configure(i.guild.id,{gameChannel:game,leaderboardChannel:board,resultChannel:result,banner:'assets/quiz-leaderboard.png',...(old?.gameChannel!==game?{gameMessage:null,gamePending:false}:{}),...(old?.leaderboardChannel!==board?{leaderboardMessage:null,leaderboardPending:false}:{})});
    stage('game panel');await updatePanel(i.guild,settings,'game');stage('leaderboard panel');await updatePanel(i.guild,settings,'leaderboard');stage('reply');await i.editReply('ตั้งค่าควิซและอัปเดตตู้เกมกับตารางคะแนนแล้ว'+(retiredPending?'\nข้อความในห้องเดิมที่รอตรวจสอบถูกเลิกใช้งานแล้ว กรุณาตรวจสอบและลบข้อความเก่าด้วยตนเอง':''));return;
   }
   if(i.commandName==='รางวัลควิซ'){
    const settings=await store.settings(i.guild.id);if(!settings)throw new Error('กรุณาใช้ /ตั้งค่าควิซ ก่อน');const rank=i.options.getInteger('อันดับ',true),rewards={...settings.rewards};
    if(i.options.getSubcommand()==='ลบ')delete rewards[String(rank)];else{const points=i.options.getNumber('แต้ม')??0,permanentRole=i.options.getRole('ยศถาวร')?.id,weeklyRole=i.options.getRole('ยศสัปดาห์')?.id;if(!Number.isFinite(points)||points<0||points>1000000||Math.abs(points*1000-Math.round(points*1000))>1e-7)throw new Error('แต้มต้องมีทศนิยมไม่เกิน 3 ตำแหน่ง');if(points===0&&!permanentRole&&!weeklyRole)throw new Error('ระบุแต้ม หรือยศรางวัลอย่างน้อยหนึ่งอย่าง');for(const id of new Set([permanentRole,weeklyRole].filter((id):id is string=>!!id)))await validateRole(i.guild,actor,id);rewards[String(rank)]={points,...(permanentRole?{permanentRole}:{}),...(weeklyRole?{weeklyRole}:{})};}
    const updated=await store.configure(i.guild.id,{rewards});await updatePanel(i.guild,updated,'leaderboard');await i.editReply(`บันทึกรางวัลอันดับ ${rank} แล้ว`);return;
   }
   const sub=i.options.getSubcommand(),questions=await store.questions(i.guild.id),id=i.options.getString('รหัส')?.trim();
   if(sub==='รายการ'){if(id){const entry=questions.find(q=>q.id===id);if(!entry)throw new Error('ไม่พบรหัสคำถาม');await i.editReply({embeds:[new EmbedBuilder().setTitle(`คำถาม ${entry.id}`).setDescription(`${entry.category}\n${entry.text}\n\n${'kind' in entry?'เฉลย: จำนวนยศกาชาปัจจุบัน (บันทึกเมื่อเริ่มคำถาม)':entry.answers.map((a,n)=>`${'ABCD'[n]}. ${a}${n===entry.correct?' ✅':''}`).join('\n')}`)],allowedMentions:noMentions});return;}const page=i.options.getInteger('หน้า')??1;const rows=questions.slice((page-1)*10,page*10);await i.editReply({content:`คลังคำถาม ${questions.length} ข้อ • หน้า ${page}/${Math.max(1,Math.ceil(questions.length/10))}\n${rows.map(q=>`\`${q.id}\` [${q.category.slice(0,25)}] ${q.text.slice(0,65)}`).join('\n')||'ไม่มีคำถามในหน้านี้'}`,allowedMentions:noMentions});return;}
   if(!id)throw new Error('กรุณาระบุรหัสคำถาม');const exists=questions.some(q=>q.id===id);if(sub==='ลบ'){if(!exists)throw new Error('ไม่พบรหัสคำถาม');await store.deleteQuestion(i.guild.id,id);await i.editReply('ลบคำถามแล้ว');return;}
   if(sub==='เพิ่ม'&&exists)throw new Error('รหัสนี้มีอยู่แล้ว กรุณาใช้แก้ไข');if(sub==='แก้ไข'&&!exists)throw new Error('ไม่พบรหัสคำถาม');
   const entry:QuizBankEntry={id,category:i.options.getString('หมวด',true).trim(),text:i.options.getString('คำถาม',true).trim(),answers:['a','b','c','d'].map(v=>i.options.getString(v,true).trim()) as [string,string,string,string],correct:'abcd'.indexOf(i.options.getString('เฉลย',true)) as 0|1|2|3};loadQuizBank(JSON.stringify([entry]));await store.putQuestion(i.guild.id,entry);await i.editReply('บันทึกคำถามแล้ว คำถามที่กำลังเล่นยังใช้ข้อมูลเดิม');
  });stage('complete');}finally{if(watchdog)clearInterval(watchdog);}
 }
 async function handle(interaction:Interaction):Promise<boolean>{
  if(!interaction.inCachedGuild())return false;
  const isCommand=interaction.isChatInputCommand()&&(adminCommands.has(interaction.commandName)||playerCommands.has(interaction.commandName));
  const isButton=interaction.isButton()&&(interaction.customId==='quiz_start'||interaction.customId==='quiz_view_my_score'||interaction.customId.startsWith('quiz_answer:'));
  if(!isCommand&&!isButton)return false;
  if(!interaction.isChatInputCommand()&&!interaction.isButton())return false;
  const i=interaction;
  try{
   // All player views, including answers and personal rank, remain ephemeral.
   await i.deferReply({flags:MessageFlags.Ephemeral});
   if(i.isChatInputCommand()&&adminCommands.has(i.commandName)){await configure(i);return true;}
   if(i.user.bot)throw new Error('บอทไม่สามารถเล่นควิซได้');
   if(i.isButton()&&!i.message.flags.has(MessageFlags.Ephemeral)){
    const settings=await store.settings(i.guild.id);
    const current=i.customId==='quiz_start'?settings?.gameChannel===i.channelId&&settings?.gameMessage===i.message.id:i.customId==='quiz_view_my_score'?settings?.leaderboardChannel===i.channelId&&settings?.leaderboardMessage===i.message.id:false;
    if(!current)throw new Error('ข้อความควิซนี้เลิกใช้งานแล้ว กรุณาใช้ตู้เกมหรือตารางคะแนนปัจจุบัน');
   }

   if((i.isButton()&&i.customId==='quiz_view_my_score')||(i.isChatInputCommand()&&i.commandName==='คะแนนควิซ')){const score=await store.personalScore(i.guild.id,i.user.id);await i.editReply({content:`📊 คะแนนสัปดาห์นี้: **${score.score.toLocaleString('en-US')}**\nอันดับ: **${score.rank??'ยังไม่มีอันดับ'}**\nเล่นวันนี้: **${score.playedToday}/10 ข้อ** (เวลาไทย)`,allowedMentions:noMentions});return true;}
   if(i.isButton()&&i.customId.startsWith('quiz_answer:')){const match=/^quiz_answer:([^:]+):([0-3])$/.exec(i.customId);if(!match)throw new Error('ปุ่มคำตอบไม่ถูกต้อง');const session=await store.answerQuestion(i.guild.id,i.user.id,match[1],Number(match[2]),i.createdTimestamp);const expired=(session.answeredAt??Date.now())-session.startedAt>30000;await i.editReply({content:`${expired?'⌛ หมดเวลา':session.selected===session.question.correct?'✅ ตอบถูก!':'❌ ตอบผิด'} ได้ **${session.score??0} คะแนน**\nเฉลย: **${session.question.answers[session.question.correct]}**`,components:quizNextButton(),allowedMentions:noMentions});if(i.message.flags.has(MessageFlags.Ephemeral))await i.message.edit({components:[]}).catch(()=>{});return true;}
   const settings=await store.settings(i.guild.id);if(!settings?.gameChannel)throw new Error('ยังไม่ได้ตั้งค่าควิซ กรุณาแจ้งผู้ดูแล');if(settings.closeAt&&Date.now()>=settings.closeAt)throw new Error('ระบบควิซปิดหลังจบรอบแล้ว');if(settings.enabled===false)throw new Error('ควิซปิดชั่วคราว กรุณารอผู้ดูแลเปิดอีกครั้ง');const session=await store.startQuestion(i.guild.id,i.user.id,await options.gachaRoleCount(i.guild.id));await i.editReply(quizAnswerMessage(session.question,session.id,session.armed?Math.max(0,Math.ceil((session.startedAt+30000-Date.now())/1000)):30));await store.armQuestion(i.guild.id,i.user.id,session.id);return true;
  }catch(error){console.error('Quiz interaction failed:',error);const content=`ไม่สามารถดำเนินการได้: ${error instanceof Error?error.message:'กรุณาลองใหม่'}`;try{if(i.deferred||i.replied)await i.editReply({content,embeds:[],components:[],allowedMentions:noMentions});else await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:noMentions});}catch(replyError){console.error('Quiz error reply failed:',replyError);}return true;}
 }
 return {handle,refreshGuild,refreshAll};
}
