import {guaranteePicker,guaranteeConfirmation,setGuaranteeTiers} from './gacha-guarantee.js';
import {currentGachaHolders} from './gacha-capacity.js';
import {removeMissingGachaRoles} from './gacha-role-cleanup.js';
import {CoinTransfer,CoinTransferError} from './coin-transfer.js';
import {createInteractionRouter} from './interaction-routing.js';
import {QuizStore} from './quiz-store.js';
import {createQuizIntegration} from './quiz-discord.js';
import {sweep as sweepQuizRewards} from './quiz-rewards.js';
import {publishPanelResult,privatePanelResult,validateResultChannels} from './gacha-panel-result.js';
import {secureGachaRandom} from './gacha-draw.js';
import { banMatches } from './timed-ban.js';
import { classifyAudit } from './audit.js';
import type { Guild, GuildMember, ChatInputCommandInteraction, ModalSubmitInteraction, ButtonInteraction, Interaction } from 'discord.js';
import type { Punishment } from './store.js';
import { connectDatabase } from './database.js';
import { createHealthServer } from './health.js';
import { configureProxy } from './proxy.js';
import { accountUsername } from './username.js';
import { discordTime as time, punishmentTimes } from './timestamps.js';
import { validatePunishment } from './action-validation.js';
import { hasStaffRole, hasBotAdminRole } from './staff-access.js';
import { KeyLock } from './role-lock.js';
import { roleResolutionMode } from './operation-resolution.js';
import {createGuildRegistrar, registerGuildCommands} from './auto-register.js';
import {commands} from './commands.js';
import {messagePanel,messageModal,publicMessage,deliverMessage,validateMessageRecipient} from './message-board.js';
import {MessageReplies,replyButton,replyModal,privateReply} from './message-reply.js';
import {VoiceInvite,invitePanel,inviteModal,inviteMessage} from './voice-invite.js';
import {StaffApplicationStore,applicationTopic,parseApplicationTopic,privateApplicationOverwrites,canCloseApplication,isOpenApplication} from './staff-application.js';
import {applicationPanel,applicationPositionPicker,applicationModal,applicationSubmission,applicationResult,applicationPositions,type ApplicationPosition} from './staff-application-ui.js';
import {punishmentDurationSuffix,parseDuration} from './duration.js';
import {eventStartMessage,eventEndEmbed} from './event-ui.js';
import {startBackupScheduler} from './backup-scheduler.js';
import {connectVoiceDatabase} from './voice-database.js';
import {VoiceTracker,VoiceEventError} from './voice-tracker.js';
import {VoicePresence} from './voice-presence.js';
import {installVoiceGateway} from './voice-gateway.js';
import {voicePointsEmbed} from './voice-points-ui.js';
import {gachaBalance,gachaExchangeModal,gachaExchangeSuccess,gachaPanel,gachaList,gachaResult} from './gacha-ui.js';
import {GachaExchange} from './gacha-exchange.js';
import {PointGrant} from './point-grant.js';
import {GachaStore,GachaExpectedError,type GachaConfig} from './gacha-store.js';
import {bulkRolePicker,bulkRoleConfirmation,planBulkRoles,applyBulkRoles,type BulkPlan} from './gacha-bulk.js';
import {hasUnsafeRoleOverwrite,hasUnsafeRolePermissions,gachaRoleIssue,tierPermissionMode} from './gacha-role-safety.js';
import {LotteryStore,LotteryExpectedError} from './lottery-store.js';
import {lotteryImage,lotteryReceipt,lotteryWallet,lotteryResult,lotteryPanel,lotteryBuyModal,isCurrentLotteryPanel} from './lottery-ui.js';
import {parseHourlyRate} from './voice-points-store.js';
import {performance} from 'node:perf_hooks';
import {randomInt,randomUUID} from 'node:crypto';
const token=process.env.DISCORD_TOKEN;if(!token) throw new Error('Set DISCORD_TOKEN');
const databaseUrl=process.env.DATABASE_URL;if(!databaseUrl)throw new Error('Set DATABASE_URL');
console.log('Connecting to database');
const connection=await connectDatabase(databaseUrl,()=>{console.error('Database connection lost; stopping bot');process.exit(1);});const db=connection.store;
console.log('Database connected and migration verified');
let voiceConnection:Awaited<ReturnType<typeof connectVoiceDatabase>>;
try{voiceConnection=await connectVoiceDatabase(databaseUrl,()=>{console.error('Voice points database connection lost; stopping bot');process.exit(1);});}catch(error){await connection.close();throw error;}
const proxyAgent=configureProxy(process.env.HTTPS_PROXY ?? process.env.https_proxy);
const { Client, GatewayIntentBits, Events, PermissionFlagsBits, ChannelType, Routes, MessageFlags, EmbedBuilder } = await import('discord.js');
const { embed } = await import('./embed.js');
const { punishmentModal, actionPicker } = await import('./punishment-ui.js');
const { summonsModal } = await import('./summons-ui.js');
const { eligibleStaffRole, staffPicker } = await import('./staff-ui.js');
const client=new Client({rest:proxyAgent?{agent:proxyAgent}:{},intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers,GatewayIntentBits.GuildModeration,GatewayIntentBits.GuildVoiceStates,GatewayIntentBits.GuildExpressions]});
const voiceTracker=new VoiceTracker(voiceConnection.store);
const gachaExchange=new GachaExchange(voiceConnection.transaction);
const pointGrant=new PointGrant(voiceConnection.transaction);
const coinTransfer=new CoinTransfer(voiceConnection.transaction);
const gachaStore=new GachaStore(voiceConnection.transaction);
const messageReplies=new MessageReplies(voiceConnection.transaction);
const voiceInvite=new VoiceInvite(voiceConnection.transaction);
const staffApplications=new StaffApplicationStore(voiceConnection.transaction);
const staffApplicationLocks=new KeyLock();
const lotteryStore=new LotteryStore(voiceConnection.transaction);
const quizStore=new QuizStore(voiceConnection.transaction);
const quiz=createQuizIntegration(client,quizStore,{checkBotAdmin,gachaRoleCount:async(guild:string)=>new Set((await gachaStore.settings(guild)).tiers.flatMap(t=>t.roles)).size});
let quizSweepRunning=false;
async function runQuiz(){if(quizSweepRunning||!client.isReady())return;quizSweepRunning=true;try{await sweepQuizRewards(client,quizStore);await quiz.refreshAll();}catch(error){console.error('Quiz sweep failed:',error);}finally{quizSweepRunning=false;}}
const activeLotteryAnnouncements=new Set<string>();
const activeGacha=new Set<string>();
const gachaAdminLocks=new KeyLock();
const voiceNow=()=>Math.floor(performance.now());
const voicePresence=new VoicePresence(voiceTracker,async(_guild,id)=>{const user=await client.rest.get(Routes.user(id),{signal:AbortSignal.timeout(8000)});if(!user||typeof user!=='object'||!('id' in user)||user.id!==id)throw new Error('Cannot identify voice member');return 'bot' in user && user.bot===true;},voiceNow);
let voiceTimer:NodeJS.Timeout|undefined;let stopping=false;
function voiceFatal(error:unknown):never{console.error('Voice points tracking failed; stopping bot:',error instanceof Error?error.message:'unknown error');process.exit(1);}
async function gachaSnapshot(guild:string,user:string){try{return await voiceTracker.snapshot(guild,user);}catch(error){voiceFatal(error);}}
function voiceTask(task:Promise<unknown>){void task.catch(voiceFatal);}
function pointsEmoji(guild:Guild,canUseExternal:boolean,id:string,fallback:string){const emoji=client.emojis.cache.get(id);if(!emoji||emoji.available===false||(emoji.guild.id!==guild.id&&!canUseExternal))return fallback;const me=emoji.guild.members.me;if(emoji.roles.cache.size&&(!me||!emoji.roles.cache.some(role=>me.roles.cache.has(role.id))))return fallback;return emoji.toString();}
function gachaEmojis(guild:Guild,external:boolean){return {point:pointsEmoji(guild,external,'1223563908409720884','🏆'),token:pointsEmoji(guild,external,'1223564487248842772','💎'),roll:pointsEmoji(guild,external,'1223546497199509534','🎲'),guarantee:pointsEmoji(guild,external,'1223544455773163560','🌸'),tier:pointsEmoji(guild,external,'1223546516900286565','💠'),status:pointsEmoji(guild,external,'1223546401103810580','✅')};}
const voiceGateway=installVoiceGateway(client,voicePresence,voiceTask,voiceNow);
const registerGuild=createGuildRegistrar(async id=>{if(!client.user)throw new Error('Discord client is not ready');await registerGuildCommands(client.rest,client.user.id,id,commands.map(command=>command.toJSON()));console.log(`Commands registered for guild ${id}`);});
function registerGuildSafely(id:string){void registerGuild(id).catch(error=>console.error(`Command registration failed for guild ${id}:`,error));}
client.on(Events.GuildCreate,guild=>registerGuildSafely(guild.id));
const values=(p:Punishment,username:string)=>({username,user:`<@${p.user_id}>`,role:`<@&${p.role_id}>`,moderator:`<@${p.moderator_id}>`,reason:p.reason,...punishmentTimes(p)});
async function send(guild:Guild,channelId:string|null,kind:string,v:Record<string,string>,mention?:string){if(!channelId) throw new Error('ยังไม่ได้ตั้งห้องแจ้งเตือน');const channel=await guild.channels.fetch(channelId);if(!channel?.isTextBased() || !('send' in channel))throw new Error('ไม่พบห้องแจ้งเตือน');await channel.send({embeds:[embed(kind,v)],allowedMentions:{parse:[],users:mention?[mention]:[]}});}
async function log(g:Guild,kind:string,v:Record<string,string>){try{await send(g,kind==='expired'?await db.expiryChannel(g.id):(await db.config(g.id)).log_channel,kind,v);}catch(e){console.error('Log failed:',e);return false;}return true;}
async function staffChoices(g:Guild,mode:'add'|'remove'){const selected=await db.staffRoles(g.id);return [...g.roles.cache.values()].filter(role=>mode==='add'?eligibleStaffRole(g.id,role.id,role.permissions.bitfield) && !selected.includes(role.id):selected.includes(role.id)).sort((a,b)=>b.position-a.position || a.id.localeCompare(b.id)).map(role=>({id:role.id,name:role.name}));}
async function checkStaff(member:GuildMember){if(!hasStaffRole(await db.staffRoles(member.guild.id),[...member.roles.cache.keys()],member.id===member.guild.ownerId))throw new Error('คุณไม่มียศทีมงานที่ได้รับอนุญาต กรุณาให้ผู้ดูแลใช้ /ตั้งยศทีมงาน');}
async function checkBotAdmin(member:GuildMember){if(member.permissions.has(PermissionFlagsBits.Administrator))return;if(!hasBotAdminRole(await db.botAdminRoles(member.guild.id),[...member.roles.cache.keys()],false))throw new Error('ต้องมียศผู้ดูแลบอทหรือสิทธิ์ Administrator');}
async function isPunishmentRole(guild:string,role:string){if((await db.config(guild)).roles.includes(role))return true;return voiceConnection.transaction(async sql=>(await sql.query("SELECT 1 FROM bot_private.punishments WHERE guild_id=$1 AND role_id=$2 AND finished=0 UNION ALL SELECT 1 FROM bot_private.moderation_operations WHERE guild_id=$1 AND role_id=$2 AND kind='role' AND status IN ('pending','review') LIMIT 1",[guild,role])).rows.length>0);}
async function hasRoleGrants(guild:Guild,roleId:string,tier:string){const channels=await guild.channels.fetch();const allowances:bigint[]=[];for(const channel of channels.values()){if(channel&&'permissionOverwrites' in channel){const overwrite=channel.permissionOverwrites.cache.get(roleId);if(overwrite)allowances.push(overwrite.allow.bitfield);}}return hasUnsafeRoleOverwrite(allowances,tier);}
async function textChannel(guild:Guild,id:string){const c=await guild.channels.fetch(id);if(!c||c.type!==ChannelType.GuildText)throw new Error('ไม่พบห้องข้อความที่ตั้งค่าไว้');return c;}
async function lotteryChannel(guild:Guild,id:string){const channel=await guild.channels.fetch(id,{force:true});if(!channel||channel.type!==ChannelType.GuildText)throw new LotteryExpectedError('ไม่พบห้องประกาศลอตเตอรี่');await guild.roles.fetch();const bot=await guild.members.fetchMe({force:true});if(!channel.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks,PermissionFlagsBits.AttachFiles]))throw new LotteryExpectedError('ห้องประกาศไม่พร้อมใช้งาน กรุณาแจ้งผู้ดูแล');return {channel,bot};}
async function purchaseLottery(i:ChatInputCommandInteraction<'cached'>|ModalSubmitInteraction<'cached'>,number:string|null,quote?:{price:number;reward:number}){let attempted=false;try{
 if(number!==null&&!/^\d{2}$/.test(number))throw new LotteryExpectedError('กรุณาระบุเลขสองหลัก 00–99');const settings=await lotteryStore.settings(i.guild.id);if(!settings)throw new LotteryExpectedError('ยังไม่ได้ตั้งค่าลอตเตอรี่');await lotteryChannel(i.guild,settings.channel);
 attempted=true;const ticket=await lotteryStore.buy(i.id,i.guild.id,i.user.id,number,randomInt,settings.channel,quote);const account=await voiceConnection.store.account(i.guild.id,i.user.id);const emoji=gachaEmojis(i.guild,i.appPermissions?.has(PermissionFlagsBits.UseExternalEmojis)??false);
 await i.editReply({embeds:[lotteryReceipt({...ticket,coins:account.tokens},emoji)],files:[lotteryImage],allowedMentions:{parse:[]}});
 }catch(error){console.error('Lottery purchase failed:',error);await i.editReply(error instanceof LotteryExpectedError?`ซื้อไม่ได้: ${error.message}`:attempted?'ยังยืนยันผลการซื้อไม่ได้ กรุณาใช้ /ลอตเตอรี่ ตรวจเลขและยอดก่อนซื้อซ้ำ':`ซื้อไม่ได้: ${error instanceof Error?error.message:'กรุณาลองใหม่'}`);}}
async function showLotteryWallet(i:ChatInputCommandInteraction<'cached'>|ButtonInteraction<'cached'>){try{const data=await lotteryStore.tickets(i.guild.id,i.user.id);const emoji=gachaEmojis(i.guild,i.appPermissions?.has(PermissionFlagsBits.UseExternalEmojis)??false);await i.editReply({embeds:[lotteryWallet({date:data.round.date,cutoff:data.round.cutoff,tickets:data.tickets as {number:string;reward:number}[],latest:data.latest},emoji.point)],files:[lotteryImage],allowedMentions:{parse:[]}});}catch(error){console.error('Lottery wallet failed:',error);await i.editReply('ไม่สามารถตรวจลอตเตอรี่ได้ กรุณาลองใหม่');}}
async function panelFor(guild:Guild,channel:Awaited<ReturnType<typeof textChannel>>,listChannel:string,price:number){const me=await guild.members.fetchMe();const external=channel.permissionsFor(me).has(PermissionFlagsBits.UseExternalEmojis);return gachaPanel(guild.id,listChannel,price,{roll:pointsEmoji(guild,external,'1223546497199509534','🎲'),token:pointsEmoji(guild,external,'1223564487248842772','💎'),point:pointsEmoji(guild,external,'1223563908409720884','💰')});}
async function lotteryPanelFor(guild:Guild,channel:Awaited<ReturnType<typeof textChannel>>,price:number){const me=await guild.members.fetchMe();return lotteryPanel(price,pointsEmoji(guild,channel.permissionsFor(me).has(PermissionFlagsBits.UseExternalEmojis),'1223564487248842772','💎'));}
async function refreshLotteryPanel(guild:Guild){const settings=await lotteryStore.settings(guild.id);if(!settings?.panelChannel||!settings.panelMessage)return;const channel=await textChannel(guild,settings.panelChannel);const message=await channel.messages.fetch(settings.panelMessage);if(message.author.id!==client.user?.id)throw new Error('ข้อความตู้ลอตเตอรี่ไม่ใช่ของบอท');await message.edit({...await lotteryPanelFor(guild,channel,settings.price),attachments:[]});}
async function findLotteryPanel(channel:Awaited<ReturnType<typeof textChannel>>){const bot=await channel.guild.members.fetchMe();if(!channel.permissionsFor(bot).has(PermissionFlagsBits.ReadMessageHistory))throw new Error('บอทต้องมีสิทธิ์ดูประวัติข้อความในห้องตู้ลอตเตอรี่');let before:string|undefined;for(let page=0;page<10;page++){const messages=await channel.messages.fetch({limit:100,...(before?{before}:{})});const panel=messages.find(message=>message.author.id===client.user?.id&&message.components.some(row=>'components' in row&&row.components.some(component=>'customId' in component&&component.customId==='lottery_panel_buy')));if(panel)return panel;if(messages.size<100)return null;before=messages.last()!.id;}return null;}
async function removeGachaMessage(guild:Guild,channelId?:string,messageId?:string){if(!channelId||!messageId)return;try{const channel=await textChannel(guild,channelId);const message=await channel.messages.fetch(messageId);if(message.author.id!==client.user?.id)throw new Error('ข้อความตู้กาชาไม่ใช่ของบอท');await message.delete();}catch(error){if(![10003,10008].includes((error as {code?:number}).code??0))throw error;}}
async function findGachaMessage(channel:Awaited<ReturnType<typeof textChannel>>,kind:'panel'|'list'){
 const member=await channel.guild.members.fetchMe();if(!channel.permissionsFor(member).has(PermissionFlagsBits.ReadMessageHistory))throw new Error('บอทต้องมีสิทธิ์ดูประวัติข้อความในห้องกาชา');
 let before:string|undefined;const matches=[];for(let page=0;page<10;page++){
  const messages=await channel.messages.fetch({limit:100,...(before?{before}:{})});for(const message of messages.values())if(message.author.id===client.user?.id&&(kind==='list'?message.embeds.some(e=>e.title==='🎁 รายการยศกาชาปันสุข'||e.title==='🎁 คลังรางวัลปันสุข'):message.components.some(row=>'components' in row&&row.components.some(component=>'customId' in component&&component.customId==='gacha_roll'))))matches.push(message);
  if(messages.size<100){if(matches.length>1)throw new Error('พบข้อความกาชาซ้ำ กรุณาลบให้เหลือหนึ่งข้อความ');return matches[0]??null;}before=messages.last()!.id;
 }throw new Error('ตรวจข้อความกาชาไม่ครบ กรุณาเลือกห้องใหม่หรือลดข้อความก่อน');
}
async function synchronizeGachaRoles(guild:Guild,refresh=false):Promise<GachaConfig>{
 const roles=await guild.roles.fetch();if(!roles.has(guild.id))throw new Error('ไม่สามารถตรวจสอบรายการยศทั้งหมดได้');const existing=new Set(roles.keys());let settings=await gachaStore.settings(guild.id);const missing=settings.tiers.some(tier=>tier.roles.some(id=>!existing.has(id)));if(missing)settings=await gachaStore.updateSettings(guild.id,current=>removeMissingGachaRoles(current,existing));
 if(missing||refresh){if(settings.listChannel&&settings.listMessage&&!settings.listPending)await refreshGachaList(guild,settings);if(settings.panelChannel&&settings.panelMessage&&!settings.panelPending)await refreshGachaPanel(guild,settings);}return settings;
}
async function refreshGachaList(guild:Guild,settings:GachaConfig){
 if(!settings.listChannel)return;const channel=await textChannel(guild,settings.listChannel);let updated=false;
 const payload={embeds:[gachaList(settings)],files:[{attachment:'assets/pansuk-gacha.png',name:'pansuk-gacha.png'}],allowedMentions:{parse:[] as []}};
 if(settings.listMessage){try{const message=await channel.messages.fetch(settings.listMessage);await message.edit({...payload,attachments:[]});updated=true;}catch(error){if((error as {code?:number}).code!==10008)throw error;}}
 if(!updated){let message=settings.listPending?await findGachaMessage(channel,'list'):null;if(!settings.listPending)await gachaStore.updateSettings(guild.id,c=>({...c,listPending:true}));if(message)await message.edit({...payload,attachments:[]});else message=await channel.send(payload);await gachaStore.updateSettings(guild.id,c=>({...c,listMessage:message!.id,listPending:false}));}
}
async function refreshGachaPanel(guild:Guild,settings:GachaConfig){
 if(!settings.panelChannel||!settings.listChannel)return;const channel=await textChannel(guild,settings.panelChannel);let updated=false;
 if(settings.panelMessage){try{const message=await channel.messages.fetch(settings.panelMessage);await message.edit(await panelFor(guild,channel,settings.listChannel,settings.price));updated=true;}catch(error){if((error as {code?:number}).code!==10008)throw error;}}
 if(!updated){let message=settings.panelPending?await findGachaMessage(channel,'panel'):null;if(!settings.panelPending)await gachaStore.updateSettings(guild.id,c=>({...c,panelPending:true}));if(message)await message.edit(await panelFor(guild,channel,settings.listChannel,settings.price));else message=await channel.send(await panelFor(guild,channel,settings.listChannel,settings.price));await gachaStore.updateSettings(guild.id,c=>({...c,panelMessage:message!.id,panelPending:false}));}
}
function checkTarget(actor:GuildMember,target:GuildMember){if(target.id===actor.guild.ownerId || (actor.id!==actor.guild.ownerId && actor.roles.highest.comparePositionTo(target.roles.highest)<=0))throw new Error('ไม่สามารถจัดการสมาชิกที่มียศเท่ากันหรือสูงกว่าได้');}
const activeOperations=new Set<string>();const roleLocks=new KeyLock();const banLocks=new KeyLock();const roleKey=(g:string,u:string,r:string)=>JSON.stringify([g,u,r]);
async function expire(){for(const p of await db.due(Date.now())){try{await roleLocks.run(roleKey(p.guild_id,p.user_id,p.role_id),async()=>{if(await db.hasUnresolvedRole(p.guild_id,p.user_id,p.role_id))return;const guild=await client.guilds.fetch(p.guild_id);let member:GuildMember|null;try{member=await guild.members.fetch({user:p.user_id,force:true});}catch(e:unknown){if((e as {code?:number}).code===10007) member=null;else throw e;}const stillActive=(await db.active(p.guild_id,p.user_id,Date.now())).some(x=>x.role_id===p.role_id);if(member && !stillActive && member.roles.cache.has(p.role_id))await member.roles.remove(p.role_id,'โทษหมดเวลา');await db.finish(p.id);const user=member?.user ?? await client.users.fetch(p.user_id).catch(()=>null);await log(guild,'expired',{...values(p,user?.username ?? p.user_id),...(user?{avatar:user.displayAvatarURL()}: {})});});}catch(e){console.error(`Expiry failed for ${p.id}:`,e);}}}
let processingEventNotices=false;
async function deliverEventNotices(){if(processingEventNotices)return;processingEventNotices=true;try{for(const item of await voiceConnection.store.dueEventNotices()){
 const end=Number(item.event_end);if(!await voiceConnection.store.claimEventNotice(item.guild_id,end))continue;
 try{const guild=await client.guilds.fetch(item.guild_id);const channel=await textChannel(guild,item.event_channel);await channel.send({embeds:[eventEndEmbed(Number(item.rate_milli)/1000,end)],allowedMentions:{parse:[]}});await voiceConnection.store.finishEventNotice(item.guild_id,end);}catch(error){console.error('Event end announcement requires review:',error);}
 }}catch(error){console.error('Event notice scan failed:',error);}finally{processingEventNotices=false;}}
async function expireBans(){for(const candidate of await db.dueBans(Date.now())){try{await banLocks.run(candidate.id,async()=>{const p=await db.pendingTimedBan(candidate.id);if(!p)return;const guild=await client.guilds.fetch(p.guild_id);let ban;try{ban=await guild.bans.fetch(p.user_id);}catch(e:unknown){if((e as {code?:number}).code===10026){await db.finishTimedBan(p.id,'changed');return;}throw e;}if(!banMatches(ban.reason ?? null,p.id)){await db.finishTimedBan(p.id,'changed');console.error(`Timed ban ${p.id} changed; automatic unban skipped`);return;}await guild.members.unban(p.user_id,'แบนชั่วคราวหมดเวลา');await db.finishTimedBan(p.id,'finished');await log(guild,'expired',{user:`<@${p.user_id}>`,username:ban.user.username,avatar:ban.user.displayAvatarURL(),role:'แบน',moderator:`<@${p.moderator_id}>`,reason:p.reason,started:time(p.created_at),expires:time(p.expires_at)});});}catch(e){console.error(`Timed ban expiry failed for ${candidate.id}:`,e);}}}
let expiring=false;async function runExpiry(){if(expiring)return;expiring=true;try{await expire();await expireBans();}finally{expiring=false;}}
let deliveringAudits=false;
async function deliverAudits(){if(deliveringAudits)return;deliveringAudits=true;try{for(const p of await db.pendingAudits()){try{const guild=await client.guilds.fetch(p.guild_id);const username=await accountUsername(null,p.user_id,id=>client.users.fetch(id));const sent=await log(guild,'manual_moderation',{user:`<@${p.user_id}>`,username,moderator:p.moderator_id?`<@${p.moderator_id}>`:'ไม่ทราบผู้ดำเนินการ',reason:p.reason,action:p.kind,started:time(p.created_at),expires:p.expires_at===null?'ไม่มี':time(p.expires_at)});if(sent)await db.finishAudit(p.id);}catch(e){console.error(`Audit delivery failed for ${p.id}:`,e);}}}finally{deliveringAudits=false;}}
let reviewingOperations=false;
let processingLottery=false;
async function runLottery(){if(processingLottery)return;processingLottery=true;try{
 for(const round of await lotteryStore.sweep()){try{await lotteryStore.settle(round.guild_id,round.draw_date);}catch(error){console.error('Lottery settlement failed:',error);}}
 for(const round of await lotteryStore.announcements()){const key=JSON.stringify([round.guild_id,round.draw_date]);if(activeLotteryAnnouncements.has(key))continue;activeLotteryAnnouncements.add(key);let claimed=false;try{
  claimed=await lotteryStore.claimAnnouncement(round.guild_id,round.draw_date);if(!claimed)continue;const guild=await client.guilds.fetch(round.guild_id);const {channel,bot}=await lotteryChannel(guild,round.channel_id);
  await channel.send({embeds:[lotteryResult({date:round.draw_date,winning:round.winning,winners:Number(round.winners)},gachaEmojis(guild,channel.permissionsFor(bot).has(PermissionFlagsBits.UseExternalEmojis)).point)],files:[lotteryImage],allowedMentions:{parse:[]}});
  await lotteryStore.finishAnnouncement(round.guild_id,round.draw_date,'sent');
 }catch(error){console.error('Lottery announcement failed; administrator review required:',error);if(claimed)await lotteryStore.finishAnnouncement(round.guild_id,round.draw_date,'review').catch(()=>{});}finally{activeLotteryAnnouncements.delete(key);}}
 }catch(error){console.error('Lottery scheduler failed:',error);}finally{processingLottery=false;}}
async function reportUncertainOperations(){if(reviewingOperations)return;reviewingOperations=true;try{for(const op of await db.pendingOperations()){if(activeOperations.has(op.id)||op.created_at>Date.now()-120_000)continue;try{const guild=await client.guilds.fetch(op.guild_id);
 if(op.status==='review')continue;const username=await accountUsername(null,op.user_id,id=>client.users.fetch(id));const sent=await log(guild,'manual_moderation',{user:`<@${op.user_id}>`,username,moderator:`<@${op.moderator_id}>`,action:'ต้องตรวจสอบการลงโทษ '+op.kind+' | รหัส '+op.id,reason:`${op.reason}${op.role_id ? ` | ยศ: <@&${op.role_id}>` : ''} — ผลลัพธ์ไม่แน่นอน โปรดตรวจสอบ Discord ก่อนทำซ้ำ`,started:time(op.created_at),expires:op.expires_at===null?'ไม่มี':time(op.expires_at)});if(sent)await db.markOperationForReview(op.id);}catch(e){console.error(`Pending operation reporting failed:`,e);}}}finally{reviewingOperations=false;}}
client.on(Events.GuildAuditLogEntryCreate,async (entry,guild)=>{try{if(entry.executorId===client.user?.id || !entry.targetId)return;const info=classifyAudit(entry.action,entry.changes,entry.createdTimestamp);if(!info)return;if(await db.recordAudit(entry.id,guild.id,entry.targetId,info.kind,entry.executorId ?? '',entry.reason ?? 'ไม่ได้ระบุเหตุผล',entry.createdTimestamp,info.expires))void deliverAudits();}catch(e){console.error('Audit event failed:',e);}});
const port=Number(process.env.PORT ?? 3000);if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid PORT');
const health=createHealthServer(async()=>client.isReady() && await connection.check());health.listen(port,'0.0.0.0',()=>console.log('Health server listening; waiting for Discord readiness'));
for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,()=>{if(stopping)return;stopping=true;if(voiceTimer)clearInterval(voiceTimer);const stop=voiceGateway.stop(voiceNow());health.close();client.destroy();void stop.catch(()=>console.error('Final voice checkpoint failed')).then(()=>Promise.allSettled([connection.close(),voiceConnection.close()])).finally(()=>process.exit(0));});
client.once(Events.ClientReady,()=>{console.log('Bot connected');void runQuiz();setInterval(()=>void runQuiz(),30_000).unref();startBackupScheduler(databaseUrl);voiceGateway.start();for(const guild of client.guilds.cache.values()){registerGuildSafely(guild.id);void gachaAdminLocks.run(guild.id,()=>refreshLotteryPanel(guild)).catch(error=>console.error('Lottery panel update failed:',error));void gachaAdminLocks.run(guild.id,()=>synchronizeGachaRoles(guild,true)).catch(error=>console.error('Gacha role synchronization failed:',error));if(!guild.members.me?.permissions.has(PermissionFlagsBits.ViewAuditLog))console.warn(`Missing View Audit Log permission in guild ${guild.id}`);}let checkingVoice=false,retryingVoice=false;voiceTimer=setInterval(()=>{if(checkingVoice)return;checkingVoice=true;voiceTask(voiceTracker.checkpointAll(voiceNow()).finally(()=>{checkingVoice=false;}));},15_000);voiceTimer.unref();setInterval(()=>{if(retryingVoice)return;retryingVoice=true;voiceTask(voicePresence.retryUnknown().finally(()=>{retryingVoice=false;}));},60_000).unref();void runExpiry();void deliverAudits();void reportUncertainOperations();void runLottery();void deliverEventNotices();setInterval(()=>{void runExpiry();void deliverAudits();void reportUncertainOperations();void runLottery();void deliverEventNotices();},30_000);});
client.on(Events.GuildRoleDelete,role=>{void gachaAdminLocks.run(role.guild.id,()=>synchronizeGachaRoles(role.guild)).catch(error=>console.error('Deleted gacha role cleanup failed:',error));});
client.on(Events.GuildMemberAdd,async member=>{try{for(const p of await db.active(member.guild.id,member.id,Date.now())){await roleLocks.run(roleKey(member.guild.id,member.id,p.role_id),async()=>{const active=(await db.active(member.guild.id,member.id,Date.now())).some(current=>current.id===p.id);if(!active)return;let status='คืนยศสำเร็จ';try{await member.roles.add(p.role_id,'คืนยศโทษที่ยังมีผล');}catch(e){status='คืนยศไม่สำเร็จ: ตรวจสิทธิ์และลำดับยศ';console.error(status,e);}try{await send(member.guild,(await db.config(member.guild.id)).log_channel,'rejoin',{...values(p,member.user.username),reason:`${p.reason}\n${status}`});}catch(e){console.error('Rejoin notification failed:',e);}});}}catch(e){console.error('Rejoin handling failed:',e);}});
const pendingGuarantees=new Map<string,{guild:string;actor:string;limit:number;selected?:string[]}>();
const pendingBulkRoles=new Map<string,{guild:string;actor:string;tier:string;plan?:BulkPlan}>();
const pendingForms=new Map<string,{guild:string;actor:string;target:string;roles:{id:string;name:string}[]}>();
const handleComponentInteraction=async(interaction:Interaction):Promise<void>=>{
 if (!interaction.inCachedGuild()) return;
 if((interaction.isStringSelectMenu()||interaction.isButton())&&interaction.customId.startsWith('gacha-guarantee:')){
  try{const [,action,id]=interaction.customId.split(':');const pending=pendingGuarantees.get(id);if(!pending||pending.guild!==interaction.guild.id||pending.actor!==interaction.user.id)throw new Error('เมนูหมดอายุหรือไม่ใช่ของคุณ กรุณาใช้ /ตั้งการันตีกาชา ใหม่');await interaction.deferUpdate();const actor=await interaction.guild.members.fetch({user:interaction.user.id,force:true});await checkBotAdmin(actor);
   if(action==='cancel'&&interaction.isButton()){pendingGuarantees.delete(id);await interaction.editReply({content:'ยกเลิกการตั้งการันตีแล้ว',components:[]});return;}
   if(action==='select'&&interaction.isStringSelectMenu()){const current=await gachaStore.settings(interaction.guild.id);setGuaranteeTiers(current,interaction.values,pending.limit);pending.selected=[...interaction.values];await interaction.editReply(guaranteeConfirmation(id,pending.selected,pending.limit));return;}
   if(action==='confirm'&&interaction.isButton()&&pending.selected){const selected=[...pending.selected];pendingGuarantees.delete(id);await gachaAdminLocks.run(interaction.guild.id,async()=>{const updated=await gachaStore.updateSettings(interaction.guild.id,c=>setGuaranteeTiers(c,selected,pending.limit));try{await refreshGachaList(interaction.guild,updated);await refreshGachaPanel(interaction.guild,updated);await interaction.editReply({content:`บันทึกการันตีเฉพาะ ${selected.join(' / ')} ภายใน ${pending.limit} ครั้งแล้ว`,components:[],allowedMentions:{parse:[]}});}catch(error){console.error('Guarantee saved but panel refresh failed:',error);await interaction.editReply({content:'บันทึกการันตีแล้ว แต่ปรับแผงไม่สำเร็จ กรุณาตรวจสิทธิ์บอท',components:[]});}});return;}
   throw new Error('เมนูไม่ถูกต้อง กรุณาเริ่มใหม่');
  }catch(error){const content=`ตั้งการันตีไม่ได้: ${error instanceof Error?error.message:'กรุณาลองใหม่'}`;if(interaction.deferred||interaction.replied)await interaction.editReply({content,components:[],allowedMentions:{parse:[]}});else await interaction.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});}return;
 }
 if(interaction.isButton()&&interaction.customId==='lottery_panel_buy'){
  try{const settings=await lotteryStore.settings(interaction.guild.id);if(!settings)throw new LotteryExpectedError('ยังไม่ได้ตั้งค่าลอตเตอรี่');if(!isCurrentLotteryPanel(settings,interaction.channelId,interaction.message.id))throw new LotteryExpectedError('ตู้ลอตเตอรี่เก่า กรุณาใช้ตู้ปัจจุบัน');await interaction.showModal(lotteryBuyModal(settings.price,settings.reward));}
  catch(error){console.error('Lottery form failed:',error);if(!interaction.replied&&!interaction.deferred)await interaction.reply({content:error instanceof LotteryExpectedError?error.message:'ไม่สามารถเปิดฟอร์มได้ กรุณาลองใหม่',flags:MessageFlags.Ephemeral});}return;
 }
 if(interaction.isButton()&&interaction.customId==='lottery_panel_wallet'){await interaction.deferReply({flags:MessageFlags.Ephemeral});await showLotteryWallet(interaction);return;}
 if(interaction.isModalSubmit()&&interaction.customId.startsWith('lottery_buy:')){
  await interaction.deferReply({flags:MessageFlags.Ephemeral});const match=/^lottery_buy:(\d{1,7}):(\d{1,7})$/.exec(interaction.customId);if(!match){await interaction.editReply('ฟอร์มไม่ถูกต้อง กรุณาเปิดใหม่');return;}
  const input=interaction.fields.fields.has('number')?(interaction.fields.getTextInputValue('number')??'').trim():'';await purchaseLottery(interaction,input||null,{price:Number(match[1]),reward:Number(match[2])});return;
 }
 if(interaction.isButton()&&['gacha_roll','gacha_balance','gacha_exchange'].includes(interaction.customId)){
  try{const settings=await gachaStore.settings(interaction.guild.id);if(settings.panelPending||settings.panelMessage!==interaction.message.id||settings.panelChannel!==interaction.channelId){await interaction.reply({content:'ตู้กาชานี้ไม่ได้ใช้งานแล้ว กรุณาใช้ตู้ปัจจุบัน',ephemeral:true});return;}}
  catch(error){console.error('Gacha panel validation failed:',error);await interaction.reply({content:'ไม่สามารถตรวจสอบตู้กาชาได้ กรุณาลองใหม่ภายหลัง',ephemeral:true});return;}
 }
 if(interaction.isButton()&&interaction.customId==='gacha_roll'){
  await interaction.deferUpdate();let reserveAttempted=false,claimed=false;activeGacha.add(interaction.id);
  try{await gachaAdminLocks.run(interaction.guild.id,async()=>{
   const config=await gachaStore.settings(interaction.guild.id);if(!config.resultChannel)throw new Error('ยังไม่ได้ตั้งห้องผลสุ่ม');validateResultChannels(interaction.channelId,config.resultChannel);
   const preflight=await textChannel(interaction.guild,config.resultChannel);const bot=await interaction.guild.members.fetchMe();if(!preflight.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new Error('บอทไม่มีสิทธิ์ส่งผลในห้องที่ตั้งค่า');
   const current=await synchronizeGachaRoles(interaction.guild);if(current.tiers.some(tier=>!tier.roles.length))throw new GachaExpectedError('มี Tier ที่ยังไม่มียศ กรุณาให้ผู้ดูแลเพิ่มยศก่อนสุ่ม เหรียญยังไม่ถูกหัก');
   let holders:Record<string,string[]>|undefined;if(current.tiers.some(tier=>(tier.maxMembers??0)>0)){const members=await interaction.guild.members.fetch({withPresences:false,time:15000});holders=currentGachaHolders(current.tiers,[...members.values()].map(member=>({id:member.id,bot:member.user.bot,roles:new Set(member.roles.cache.keys())})));}
   reserveAttempted=true;const result=await gachaStore.reserve(interaction.id,interaction.guild.id,interaction.user.id,secureGachaRandom,holders);
   claimed=await gachaStore.claim(interaction.id,interaction.guild.id);if(!claimed)return;
   const channel=await textChannel(interaction.guild,result.resultChannel);if(!channel.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new Error('บอทไม่มีสิทธิ์ส่งผลในห้องที่ตั้งค่า');
   const currentSettings=await gachaStore.settings(interaction.guild.id);const selectedTier=currentSettings.tiers.find(t=>t.id===result.tierId&&t.roles.includes(result.roleId));if(!selectedTier)throw new Error('Tier หรือยศเปลี่ยนไประหว่างการสุ่ม');const permissionMode=tierPermissionMode(selectedTier);await interaction.guild.roles.fetch();const role=await interaction.guild.roles.fetch(result.roleId,{force:true});if(!role||role.id===interaction.guild.id||role.managed||hasUnsafeRolePermissions(role.permissions.bitfield,permissionMode)||await hasRoleGrants(interaction.guild,result.roleId,permissionMode)||await isPunishmentRole(interaction.guild.id,result.roleId)||!bot.permissions.has(PermissionFlagsBits.ManageRoles)||bot.roles.highest.comparePositionTo(role)<=0)throw new Error('บอทไม่สามารถให้ยศนี้ได้ โปรดให้ผู้ดูแลตรวจสอบ');
   const member=await interaction.guild.members.fetch({user:interaction.user.id,force:true});const duplicate=member.roles.cache.has(role.id);
   if(!duplicate)await member.roles.add(role.id,`gacha:${interaction.id}`);
   const account=await voiceConnection.store.account(interaction.guild.id,interaction.user.id);
   const resultEmbed=gachaResult({user:interaction.user.id,avatar:interaction.user.displayAvatarURL(),tier:result.tierId,role:result.roleId,rate:result.rate,remaining:Math.max(1,result.limit-result.misses),coins:account.tokens,price:result.price,duplicate,guaranteed:result.guaranteed},gachaEmojis(interaction.guild,channel.permissionsFor(bot).has(PermissionFlagsBits.UseExternalEmojis)));
   await channel.send({embeds:[resultEmbed],allowedMentions:{parse:[]}});
   await gachaStore.finish(interaction.id,interaction.guild.id,'done');
   const published=await publishPanelResult(interaction.channelId,channel.id,()=>interaction.followUp(privatePanelResult(resultEmbed)));
   if(!published)await interaction.followUp({content:`สุ่มสำเร็จแล้ว ดูผลได้ที่ <#${channel.id}> แต่แสดงผลในห้องตู้ไม่สำเร็จ`,ephemeral:true,allowedMentions:{parse:[]}}).catch(()=>{});
   });
  }catch(error){console.error('Gacha draw failed:',error);if(claimed)await gachaStore.finish(interaction.id,interaction.guild.id,'review').catch(()=>{});const content=error instanceof GachaExpectedError?`สุ่มไม่ได้: ${error.message}`:reserveAttempted?'ยังยืนยันผลการสุ่มไม่ได้ กรุณาตรวจสอบยอดและให้ผู้ดูแลตรวจสอบรายการค้างก่อนสุ่มใหม่':`สุ่มไม่ได้: ${error instanceof Error?error.message:'กรุณาลองใหม่ภายหลัง'}`;await interaction.followUp({content,ephemeral:true}).catch(()=>{});}finally{activeGacha.delete(interaction.id);}return;
 }
 if(interaction.isButton()&&interaction.customId==='gacha_exchange'){
  await interaction.showModal(gachaExchangeModal());return;
 }
 if(interaction.isButton()&&interaction.customId==='gacha_balance'){
  await interaction.deferReply({ephemeral:true});
  try{
   const snapshot=await gachaSnapshot(interaction.guild.id,interaction.user.id);
   const state=await voiceConnection.transaction(async sql=>{const cfg=await sql.query('SELECT config FROM bot_private.gacha_settings WHERE guild_id=$1',[interaction.guild.id]);const p=await sql.query('SELECT misses FROM bot_private.gacha_pity WHERE guild_id=$1 AND user_id=$2',[interaction.guild.id,interaction.user.id]);const c=cfg.rows.length?JSON.parse(cfg.rows[0].config):{};return {price:c.price??5,limit:c.limit??5,misses:Number(p.rows[0]?.misses??0)};});
   if(!Number.isSafeInteger(state.price)||state.price<1||!Number.isSafeInteger(state.limit)||state.limit<1)throw new Error('การตั้งค่ากาชาไม่ถูกต้อง');
   await interaction.editReply({embeds:[gachaBalance({user:interaction.user.id,avatar:interaction.user.displayAvatarURL(),points:snapshot.account.points,coins:snapshot.account.tokens,price:state.price,remaining:Math.max(1,state.limit-state.misses)},gachaEmojis(interaction.guild,interaction.appPermissions?.has(PermissionFlagsBits.UseExternalEmojis)??false))],allowedMentions:{parse:[]}});
  }catch(error){console.error('Gacha balance failed:',error);await interaction.editReply('ไม่สามารถอ่านยอดได้ กรุณาลองใหม่ภายหลัง');}return;
 }
 if(interaction.isModalSubmit()&&interaction.customId==='gacha_exchange_form'){
  await interaction.deferReply({ephemeral:true});let exchangeAttempted=false;try{
   const raw=interaction.fields.getTextInputValue('exchange_amount').trim();if(!/^[1-9]\d{0,9}$/.test(raw))throw new Error('กรุณากรอกจำนวนเต็มอย่างน้อย 1 แต้ม');
   await gachaSnapshot(interaction.guild.id,interaction.user.id);const amount=Number(raw);
   exchangeAttempted=true;if(!await gachaExchange.exchange(interaction.id,interaction.guild.id,interaction.user.id,amount)){exchangeAttempted=false;throw new Error('แต้มปันสุขไม่เพียงพอ');}
   const account=await voiceConnection.store.account(interaction.guild.id,interaction.user.id);
   await interaction.editReply({embeds:[gachaExchangeSuccess(amount,account.points,account.tokens,gachaEmojis(interaction.guild,interaction.appPermissions?.has(PermissionFlagsBits.UseExternalEmojis)??false))],allowedMentions:{parse:[]}});
  }catch(error){console.error('Gacha exchange failed:',error);await interaction.editReply(exchangeAttempted?'ผลการแลกยังยืนยันไม่ได้ กรุณาตรวจสอบยอดก่อนทำซ้ำ':`ไม่สามารถแลกได้: ${error instanceof Error?error.message:'กรุณาลองใหม่ภายหลัง'}`);}return;
 }
 if(interaction.isButton()&&interaction.customId==='staff-apply-open'){
  try{const settings=await staffApplications.settings(interaction.guild.id);if(!settings||settings.panel!==interaction.channelId||settings.message!==interaction.message.id)throw new Error('แผงนี้ไม่ได้ใช้งานแล้ว กรุณาใช้แผงปัจจุบัน');await interaction.reply({...applicationPositionPicker(settings.message),ephemeral:true});}catch(error){if(!interaction.replied&&!interaction.deferred)await interaction.reply({content:`สมัครไม่ได้: ${error instanceof Error?error.message:'กรุณาลองใหม่'}`,ephemeral:true});}return;
 }
 if(interaction.isStringSelectMenu()&&interaction.customId.startsWith('staff-apply-position:')){
  try{const panel=interaction.customId.slice('staff-apply-position:'.length),position=interaction.values[0];const settings=await staffApplications.settings(interaction.guild.id);if(!settings||settings.message!==panel||settings.panel!==interaction.channelId||!applicationPositions.includes(position as ApplicationPosition))throw new Error('แผงหรือตำแหน่งไม่ถูกต้อง กรุณาเริ่มใหม่');await interaction.showModal(applicationModal(panel,interaction.user.id,position as ApplicationPosition));}catch(error){if(!interaction.replied&&!interaction.deferred)await interaction.reply({content:`สมัครไม่ได้: ${error instanceof Error?error.message:'กรุณาลองใหม่'}`,ephemeral:true});}return;
 }
 if(interaction.isModalSubmit()&&interaction.customId.startsWith('staff-apply-submit:')){
  await interaction.deferReply({ephemeral:true});let createdChannel:string|undefined;
  try{const [,panel,actor,rawPosition]=interaction.customId.split(':');if(actor!==interaction.user.id||!applicationPositions.includes(rawPosition as ApplicationPosition))throw new Error('แบบฟอร์มนี้ไม่ถูกต้อง');const position=rawPosition as ApplicationPosition;const fields=['nickname','availability','experience','motivation','conflict'];const answers=fields.map(field=>interaction.fields.getTextInputValue(field).trim());if(answers.some(answer=>!answer))throw new Error('กรุณาตอบคำถามให้ครบ');const guild=interaction.guild;
   await staffApplicationLocks.run(`${guild.id}:${actor}:${position}`,async()=>{const settings=await staffApplications.settings(guild.id);if(!settings||settings.message!==panel||settings.panel!==interaction.channelId)throw new Error('แผงนี้ไม่ได้ใช้งานแล้ว กรุณาเริ่มสมัครใหม่');const category=await guild.channels.fetch(settings.category);const roles=await Promise.all(settings.roles.map(id=>guild.roles.fetch(id,{force:true})));const bot=await guild.members.fetchMe({force:true});if(!category||category.type!==ChannelType.GuildCategory||roles.some(role=>!role||role.id===guild.id))throw new Error('หมวดหรือยศทีมงานไม่พร้อมใช้งาน กรุณาติดต่อผู้ดูแล');if(!bot.permissions.has(PermissionFlagsBits.ManageChannels))throw new Error('บอทไม่มีสิทธิ์จัดการห้อง');const channels=await guild.channels.fetch();const existing=channels.find(c=>{if(!c||c.type!==ChannelType.GuildText)return false;return isOpenApplication(c.topic,actor,position);});if(existing){await interaction.editReply({content:`คุณมีห้องสมัครตำแหน่งนี้อยู่แล้ว: <#${existing.id}>`,allowedMentions:{parse:[]}});return;}
   const room=await guild.channels.create({name:`สมัคร-${position.toLowerCase()}-${actor}`,type:ChannelType.GuildText,parent:category.id,topic:applicationTopic(actor,position,'open'),permissionOverwrites:privateApplicationOverwrites(guild.id,actor,settings.roles,bot.id),reason:'สร้างห้องสมัครทีมงานส่วนตัว'});createdChannel=room.id;
   const canNotify=room.permissionsFor(bot).has(PermissionFlagsBits.MentionEveryone)||roles.every(role=>role?.mentionable);await room.send(applicationSubmission({position,user:actor,answers},settings.roles));if(!canNotify)console.warn(`Staff application role notification unavailable for guild ${guild.id}: role is not mentionable`);await interaction.editReply({content:`ส่งใบสมัครแล้ว พูดคุยกับทีมงานได้ที่ <#${room.id}>${canNotify?'':'\n⚠️ การแจ้งเตือนทีมงานอาจไม่สำเร็จ กรุณาติดต่อทีมงานให้ตรวจสอบห้องสมัคร'}`,allowedMentions:{parse:[]}});
   });
  }catch(error){console.error('Staff application failed:',error);await interaction.editReply(createdChannel?`สร้างห้อง <#${createdChannel}> แล้ว แต่ส่งใบสมัครไม่สำเร็จ กรุณาติดต่อทีมงานก่อนสมัครซ้ำ`:`สมัครไม่สำเร็จหรือยังยืนยันผลไม่ได้: ${error instanceof Error?error.message:'กรุณาติดต่อทีมงานตรวจสอบก่อนลองใหม่'}`);}return;
 }
 if(interaction.isButton()&&(interaction.customId==='staff-apply-pass'||interaction.customId==='staff-apply-fail')){
  await interaction.deferReply({ephemeral:true});let recorded=false;
  try{const guild=interaction.guild,channel=interaction.channel;if(!channel||channel.type!==ChannelType.GuildText)throw new Error('ใช้ได้เฉพาะในห้องสมัคร');const meta=parseApplicationTopic(channel.topic);if(!meta||meta.state!=='open')throw new Error('ห้องสมัครนี้ปิดแล้วหรือข้อมูลไม่ถูกต้อง');const settings=await staffApplications.settings(guild.id);const actor=await guild.members.fetch({user:interaction.user.id,force:true});if(!settings||!canCloseApplication(actor.permissions.has(PermissionFlagsBits.Administrator),[...actor.roles.cache.keys()],settings.roles))throw new Error('เฉพาะทีมงานที่กำหนดหรือ Administrator เท่านั้น');if(!settings.results)throw new Error('ยังไม่ได้ตั้งห้องประกาศผล กรุณาใช้ /ตั้งค่ารับสมัครทีมงาน');const output=await textChannel(guild,settings.results);const bot=await guild.members.fetchMe({force:true});if(!output.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new Error('บอทไม่มีสิทธิ์ส่ง Embed ในห้องประกาศผล');const decision=interaction.customId==='staff-apply-pass'?'pass':'fail';
   await staffApplicationLocks.run(`${guild.id}:${meta.user}:${meta.position}`,async()=>{const current=await guild.channels.fetch(channel.id,{force:true});if(!current||current.type!==ChannelType.GuildText)throw new Error('ไม่พบห้องสมัคร');const latest=parseApplicationTopic(current.topic);if(!latest||latest.user!==meta.user||latest.position!==meta.position||latest.state!=='open')throw new Error('ห้องนี้ปิดแล้วหรือข้อมูลเปลี่ยนไป');if(latest.decision)throw new Error('ใบสมัครนี้มีผลพิจารณาแล้ว');await current.setTopic(applicationTopic(meta.user,meta.position,'open',decision));recorded=true;await output.send({embeds:[applicationResult(meta.user,meta.position,decision)],allowedMentions:{parse:[]}});await current.send({content:decision==='pass'?'✅ ทีมงานพิจารณาแล้ว: ผ่าน':'❌ ทีมงานพิจารณาแล้ว: ไม่ผ่าน',allowedMentions:{parse:[]}});await interaction.editReply(`บันทึกและประกาศผลแล้วที่ <#${output.id}>`);});
  }catch(error){console.error('Staff application decision failed:',error);await interaction.editReply(recorded?'บันทึกผลแล้ว แต่ยังยืนยันการประกาศไม่ได้ กรุณาตรวจสอบห้องประกาศและแจ้งผู้ดูแลก่อนดำเนินการต่อ':`บันทึกผลไม่ได้: ${error instanceof Error?error.message:'กรุณาลองใหม่'}`);}return;
 }
 if(interaction.isButton()&&interaction.customId==='staff-apply-close'){
  await interaction.deferReply({ephemeral:true});try{const guild=interaction.guild;const channel=interaction.channel;if(!channel||channel.type!==ChannelType.GuildText)throw new Error('ใช้ได้เฉพาะในห้องสมัคร');const meta=parseApplicationTopic(channel.topic);if(!meta||meta.state!=='open')throw new Error('ห้องสมัครนี้ปิดแล้วหรือข้อมูลไม่ถูกต้อง');const settings=await staffApplications.settings(guild.id);const actor=await guild.members.fetch({user:interaction.user.id,force:true});if(!settings||!canCloseApplication(actor.permissions.has(PermissionFlagsBits.Administrator),[...actor.roles.cache.keys()],settings.roles))throw new Error('เฉพาะทีมงานที่กำหนดหรือ Administrator ปิดห้องได้');
   await staffApplicationLocks.run(`${guild.id}:${meta.user}:${meta.position}`,async()=>{const current=await guild.channels.fetch(channel.id,{force:true});if(!current||current.type!==ChannelType.GuildText||current.topic!==applicationTopic(meta.user,meta.position,'open',meta.decision))throw new Error('ห้องนี้ปิดแล้วหรือข้อมูลเปลี่ยนไป');if(settings.archive){const archive=await guild.channels.fetch(settings.archive);if(!archive||archive.type!==ChannelType.GuildCategory)throw new Error('ไม่พบหมวดเก็บห้อง กรุณาให้ผู้ดูแลตรวจการตั้งค่า');}await current.permissionOverwrites.edit(meta.user,{SendMessages:false,AddReactions:false,CreatePublicThreads:false,CreatePrivateThreads:false,SendMessagesInThreads:false});if(settings.archive)await current.setParent(settings.archive,{lockPermissions:false});await current.setTopic(applicationTopic(meta.user,meta.position,'closed',meta.decision));await current.send({content:'🔒 ห้องสมัครปิดแล้ว ขอบคุณที่สนใจร่วมทีมงานครับ',allowedMentions:{parse:[]}});await interaction.editReply('ปิดห้องสมัครแล้ว โดยเก็บข้อความเดิมไว้');});
  }catch(error){console.error('Staff application close failed:',error);await interaction.editReply(`ปิดห้องไม่สำเร็จหรือยังยืนยันผลไม่ได้: ${error instanceof Error?error.message:'กรุณาตรวจสอบก่อนลองใหม่'}`);}return;
 }
 if(interaction.isButton()&&interaction.customId==='voice-invite-open'){
  try{const settings=await voiceInvite.settings(interaction.guild.id);if(!settings||settings.panelChannel!==interaction.channelId||settings.panelMessage!==interaction.message.id)throw new Error('แผงนี้ไม่ได้ใช้งานแล้ว กรุณาใช้แผงปัจจุบัน');await interaction.showModal(inviteModal(settings.panelMessage));}catch(error){if(!interaction.replied&&!interaction.deferred)await interaction.reply({content:`ไม่สามารถชวนได้: ${error instanceof Error?error.message:'กรุณาลองใหม่'}`,ephemeral:true});}return;
 }
 if(interaction.isModalSubmit()&&interaction.customId.startsWith('voice-invite-submit:')){
  await interaction.deferReply({ephemeral:true});let claimed=false;
  try{const panel=interaction.customId.slice('voice-invite-submit:'.length);if(!/^\d{17,20}$/.test(panel))throw new Error('แบบฟอร์มไม่ถูกต้อง');const settings=await voiceInvite.settings(interaction.guild.id);if(!settings||settings.panelMessage!==panel||settings.panelChannel!==interaction.channelId)throw new Error('แผงนี้ไม่ได้ใช้งานแล้ว กรุณาเปิดแผงปัจจุบันอีกครั้ง');const text=interaction.fields.getTextInputValue('message').trim();if(!text)throw new Error('กรุณาเขียนข้อความชวน');
   let state;try{state=await interaction.guild.voiceStates.fetch(interaction.user.id,{force:true});}catch(error:unknown){if((error as {code?:number}).code===10065)throw new Error('กรุณาเข้าห้องเสียงก่อนส่งคำชวน');throw error;}if(!state.channelId)throw new Error('กรุณาเข้าห้องเสียงก่อนส่งคำชวน');
   const voice=await interaction.guild.channels.fetch(state.channelId);if(!voice||(voice.type!==ChannelType.GuildVoice&&voice.type!==ChannelType.GuildStageVoice))throw new Error('ไม่พบห้องเสียง');const channel=await textChannel(interaction.guild,settings.outputChannel);const bot=await interaction.guild.members.fetchMe({force:true});const role=await interaction.guild.roles.fetch(settings.role,{force:true});if(!role||role.id===interaction.guild.id)throw new Error('ไม่พบยศแจ้งเตือน กรุณาติดต่อผู้ดูแล');if(!channel.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new Error('บอทไม่มีสิทธิ์ส่งข้อความในห้องชวน');if(!role.mentionable&&!channel.permissionsFor(bot).has(PermissionFlagsBits.MentionEveryone))throw new Error('ยศแจ้งเตือนยังไม่อนุญาตให้แท็ก กรุณาติดต่อผู้ดูแล');
   if(!await voiceInvite.claim(interaction.guild.id,interaction.user.id,interaction.id,Date.now()))throw new Error('คุณชวนไปแล้ว กรุณารอให้ครบ 15 นาที');claimed=true;await channel.send(inviteMessage({guild:interaction.guild.id,user:interaction.user.id,voice:voice.id,role:role.id,message:text}));await interaction.editReply(`ส่งคำชวนแล้วที่ <#${channel.id}>`);
  }catch(error){console.error('Voice invite failed:',error);await interaction.editReply(claimed?'ยังยืนยันการส่งคำชวนไม่ได้ กรุณาตรวจห้องชวนก่อนลองอีกครั้ง':`ชวนไม่ได้: ${error instanceof Error?error.message:'กรุณาลองใหม่'}`);}return;
 }
 if(interaction.isButton() && interaction.customId.startsWith('message-reply:')){
  try{const id=interaction.customId.slice('message-reply:'.length);if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('ปุ่มตอบกลับไม่ถูกต้อง');const letter=await messageReplies.lookup(id,interaction.guild.id,interaction.channelId,interaction.message.id,interaction.user.id);if(!letter)throw new Error('เฉพาะผู้รับที่ระบุเท่านั้นที่ตอบได้ หรือจดหมายหมดอายุแล้ว');await interaction.showModal(replyModal(id));}catch(error){if(!interaction.replied&&!interaction.deferred)await interaction.reply({content:`ตอบกลับไม่ได้: ${error instanceof Error?error.message:'กรุณาลองใหม่'}`,ephemeral:true});}return;
 }
 if(interaction.isModalSubmit() && interaction.customId.startsWith('message-reply-submit:')){
  await interaction.deferReply({ephemeral:true});let sent=false;
  try{const id=interaction.customId.slice('message-reply-submit:'.length);if(!/^[a-f0-9-]{36}$/.test(id)||!interaction.message||!interaction.channelId)throw new Error('แบบฟอร์มหมดอายุ กรุณากดปุ่มตอบกลับอีกครั้ง');const letter=await messageReplies.lookup(id,interaction.guild.id,interaction.channelId,interaction.message.id,interaction.user.id);if(!letter)throw new Error('เฉพาะผู้รับที่ระบุเท่านั้นที่ตอบได้ หรือจดหมายหมดอายุแล้ว');const message=interaction.fields.getTextInputValue('message').trim();if(!message)throw new Error('กรุณากรอกข้อความ');const logChannel=await interaction.guild.channels.fetch(letter.log);if(!logChannel||logChannel.type!==ChannelType.GuildText||logChannel.permissionsFor(interaction.guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)!==false)throw new Error('ห้อง Log ทีมงานไม่พร้อมใช้งาน');
   if(!await messageReplies.claimReply(interaction.id,interaction.guild.id,interaction.channelId,letter.log,interaction.user.id,letter.sender,Date.now()))throw new Error('รายการนี้ได้รับการประมวลผลแล้ว');
   const original=`https://discord.com/channels/${interaction.guild.id}/${interaction.channelId}/${interaction.message.id}`;const details=`ผู้ตอบ: <@${interaction.user.id}> (${interaction.user.username} | ${interaction.user.id})\nผู้รับคำตอบ: <@${letter.sender}> (${letter.sender})\nจดหมายต้นทาง: ${original}\nรหัสตอบกลับ: ${interaction.id}`;
   const logMessage=await logChannel.send({content:`${details}\nสถานะ: กำลังส่ง`,embeds:[privateReply(message)],allowedMentions:{parse:[]}});
   try{const target=await client.users.fetch(letter.sender);await target.send({content:`💌 มีจดหมายตอบกลับถึงคุณ\nจดหมายต้นทาง: ${original}`,embeds:[privateReply(message)],allowedMentions:{parse:[]}});sent=true;}catch(error){console.error('Private letter reply delivery failed:',error);await logMessage.edit({content:`${details}\nสถานะ: ส่ง DM ไม่สำเร็จหรือยืนยันผลไม่ได้`,allowedMentions:{parse:[]}}).catch(()=>{});throw new Error('ยังส่ง DM ไม่สำเร็จหรือยืนยันผลไม่ได้ กรุณาติดต่อทีมงานเพื่อตรวจสอบก่อนส่งซ้ำ');}
   await logMessage.edit({content:`${details}\nสถานะ: ส่ง DM แล้ว`,allowedMentions:{parse:[]}}).catch(error=>console.error('Reply log update failed:',error));await interaction.editReply('ส่งจดหมายตอบกลับแบบส่วนตัวแล้ว 💌');
  }catch(error){console.error('Private reply failed:',error);await interaction.editReply(sent?'ส่ง DM แล้ว แต่ตอบกลับสถานะไม่สำเร็จ โปรดอย่าส่งซ้ำ':`ตอบกลับไม่ได้: ${error instanceof Error?error.message:'กรุณาลองใหม่'}`);}return;
 }
 if(interaction.isButton() && interaction.customId.startsWith('message-open:')){
  const [,destination,logChannel]=interaction.customId.split(':');
  if(!/^\d{17,20}$/.test(destination??'')||!/^\d{17,20}$/.test(logChannel??'')){await interaction.reply({content:'แผงฝากบอกไม่ถูกต้อง',ephemeral:true});return;}
  await interaction.showModal(messageModal(destination,logChannel));return;
 }
 if(interaction.isModalSubmit() && interaction.customId.startsWith('message-submit:')){
  await interaction.deferReply({ephemeral:true});
  try{
   const [,destinationId,logId]=interaction.customId.split(':');
   if(!/^\d{17,20}$/.test(destinationId??'')||!/^\d{17,20}$/.test(logId??'')||destinationId===logId)throw new Error('การตั้งค่าห้องไม่ถูกต้อง');
   const message=interaction.fields.getTextInputValue('message').trim();const alias=interaction.fields.getTextInputValue('alias').trim();
   const recipient=interaction.fields.fields.has('recipient')?interaction.fields.getSelectedUsers('recipient')?.first():undefined;
   validateMessageRecipient(recipient);
   if(!message)throw new Error('กรุณากรอกข้อความ');
   const destination=await interaction.guild.channels.fetch(destinationId);const logChannel=await interaction.guild.channels.fetch(logId);
   if(!destination||destination.type!==ChannelType.GuildText||!logChannel||logChannel.type!==ChannelType.GuildText)throw new Error('ไม่พบห้องฝากบอกหรือห้องทีมงาน');
   if(logChannel.permissionsFor(interaction.guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)!==false)throw new Error('ห้องทีมงานต้องไม่เปิดให้ @everyone มองเห็น');
   const senderDetails=`ผู้ส่ง: <@${interaction.user.id}> (${interaction.user.username} | ${interaction.user.id})`;
   let logMessage:Awaited<ReturnType<typeof logChannel.send>>|undefined;let published=false;
   try{
    await deliverMessage(async()=>{logMessage=await logChannel.send({content:`${senderDetails}\nรหัส: ${interaction.id}`,embeds:publicMessage(message,alias,interaction.id).embeds,allowedMentions:{parse:[]}});},
     async()=>{const id=recipient?randomUUID():null;if(id&&recipient)await messageReplies.create(id,interaction.guild.id,destination.id,logChannel.id,interaction.user.id,recipient.id,Date.now());const sent=await destination.send(publicMessage(message,alias,interaction.id,recipient?.id,recipient?.displayAvatarURL()));published=true;if(id){await messageReplies.bind(id,interaction.guild.id,sent.id);await sent.edit({components:[replyButton(id)]});}return sent.url;},
     async url=>{await logMessage!.edit({content:`${senderDetails}\nรหัส: ${interaction.id}\nข้อความ: ${url}`,allowedMentions:{parse:[]}});});
   }catch{throw new Error(published?'ส่งข้อความแล้ว แต่อาจตั้งปุ่มตอบกลับหรือปรับปรุง Log ไม่สำเร็จ โปรดติดต่อทีมงาน':'ส่งไม่สำเร็จ หรือผลการส่งไม่แน่นอน โปรดตรวจสอบก่อนส่งซ้ำ');}
   await interaction.editReply('ส่งข้อความฝากบอกแล้ว');
  }catch(error){await interaction.editReply(`เกิดข้อผิดพลาด: ${error instanceof Error?error.message:'ไม่ทราบสาเหตุ'}`);}
  return;
 }
 if(interaction.isButton() && interaction.customId.startsWith('summons-open:')){try{const [,target,actor]=interaction.customId.split(':');if(interaction.user.id!==actor||!interaction.memberPermissions.has(PermissionFlagsBits.ModerateMembers))throw new Error('ไม่มีสิทธิ์ใช้แบบฟอร์มนี้');await interaction.showModal(summonsModal(target,actor));}catch(e){if(!interaction.replied&&!interaction.deferred)await interaction.reply({content:`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`,ephemeral:true});}return;}
 if((interaction.isRoleSelectMenu()||interaction.isButton()) && interaction.customId.startsWith('gacha-bulk:')){
  try{
   const [,action,id]=interaction.customId.split(':');const pending=pendingBulkRoles.get(id);
   if(!pending||pending.guild!==interaction.guild.id||pending.actor!==interaction.user.id)throw new Error('เมนูหมดอายุหรือไม่ใช่ของคุณ กรุณาใช้ /ตั้งยศกาชา ใหม่');
   await interaction.deferUpdate();
   if(action==='cancel'&&interaction.isButton()){pendingBulkRoles.delete(id);await interaction.editReply({content:'ยกเลิกการตั้งยศแล้ว',components:[],allowedMentions:{parse:[]}});return;}
   const actor=await interaction.guild.members.fetch({user:pending.actor,force:true});await checkBotAdmin(actor);
   if(action==='select'&&interaction.isRoleSelectMenu()){
    const settings=await gachaStore.settings(interaction.guild.id);pending.plan=planBulkRoles(settings,pending.tier,interaction.values);
    await interaction.editReply(bulkRoleConfirmation(id,pending.tier,pending.plan));return;
   }
   if(action==='confirm'&&interaction.isButton()&&pending.plan){
    const plan=pending.plan;pendingBulkRoles.delete(id);const guild=interaction.guild;
    await gachaAdminLocks.run(guild.id,async()=>{
     const currentSettings=await gachaStore.settings(guild.id);const selectedTier=currentSettings.tiers.find(t=>t.id===pending.tier);if(!selectedTier)throw new Error('ไม่พบ Tier ที่เลือก');const permissionMode=tierPermissionMode(selectedTier);if(permissionMode==='all'&&!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator เพื่อเพิ่มยศใน Tier ที่อนุญาตทุกสิทธิ์');await guild.roles.fetch();const me=await guild.members.fetchMe({force:true});
     for(const roleId of plan.roles){const role=await guild.roles.fetch(roleId,{force:true});const issue=gachaRoleIssue({exists:!!role,everyone:roleId===guild.id,managed:role?.managed??false,permissions:role?.permissions.bitfield??0n,channelGrant:role?await hasRoleGrants(guild,roleId,permissionMode):false,tier:permissionMode,punishment:role?await isPunishmentRole(guild.id,roleId):false,botManageRoles:me.permissions.has(PermissionFlagsBits.ManageRoles),botAbove:!!role&&me.roles.highest.comparePositionTo(role)>0,actorAbove:!!role&&(actor.id===guild.ownerId||actor.roles.highest.comparePositionTo(role)>0)});if(issue)throw new Error(`ยศ ${role?.name??roleId}: ${issue}`);}
     const updated=await gachaStore.updateSettings(guild.id,c=>applyBulkRoles(c,pending.tier,plan));
     try{await refreshGachaList(guild,updated);await refreshGachaPanel(guild,updated);}catch(error){console.error('Gacha refresh failed:',error);await interaction.editReply({content:'บันทึกยศแล้ว แต่ปรับปรุงข้อความกาชาไม่สำเร็จ กรุณาตรวจสอบสิทธิ์บอทและตั้งค่ากาชาอีกครั้ง',components:[]});return;}
     await interaction.editReply({content:`บันทึก ${plan.roles.length} ยศใน Tier **${pending.tier}** แล้ว`,components:[],allowedMentions:{parse:[]}});
    });return;
   }
   throw new Error('เมนูไม่ถูกต้องหรือหมดอายุ');
  }catch(e){console.error('Bulk gacha roles failed:',e);const content=`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`;if(interaction.deferred)await interaction.editReply({content,components:[],allowedMentions:{parse:[]}});else if(!interaction.replied)await interaction.reply({content,ephemeral:true});}return;
 }
 if((interaction.isStringSelectMenu()||interaction.isButton()) && interaction.customId.startsWith('staff:')){
  try {
   const [,operation,rawMode,actor,pageText]=interaction.customId.split(':');
   if((rawMode!=='add'&&rawMode!=='remove')||interaction.user.id!==actor)throw new Error('ต้องใช้เมนูของตนเอง');
   await interaction.deferUpdate();const mode=rawMode;const g=interaction.guild;await checkBotAdmin(await g.members.fetch({user:actor,force:true}));const options=await staffChoices(g,mode);
   if(operation==='page'&&interaction.isButton()) {const page=Number(pageText);if(!Number.isInteger(page))throw new Error('หน้าที่เลือกไม่ถูกต้อง');await interaction.editReply(staffPicker(mode,actor,page,options));return;}
   if(operation==='select'&&interaction.isStringSelectMenu()) {const id=interaction.values[0];if(!options.some(role=>role.id===id))throw new Error('ยศนี้ไม่อยู่ในรายการที่อนุญาตแล้ว');if(mode==='add')await db.addStaffRole(g.id,id);else await db.removeStaffRole(g.id,id);await interaction.editReply({content:mode==='add'?'เพิ่มยศทีมงานแล้ว':'ลบยศทีมงานแล้ว',embeds:[],components:[],allowedMentions:{parse:[]}});return;}
   throw new Error('เมนูไม่ถูกต้อง');
  }catch(e){console.error('Staff menu failed:',e);const message=`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`;if(interaction.deferred)await interaction.editReply({content:message,components:[],embeds:[]});else if(!interaction.replied)await interaction.reply({content:message,ephemeral:true});}return;
 }
 if(interaction.isStringSelectMenu() && interaction.customId.startsWith('punish-action:')){
  try {
   const [,target,actor,context]=interaction.customId.split(':');const form=pendingForms.get(context);
   if(interaction.user.id!==actor || !form || form.actor!==actor || form.guild!==interaction.guild.id || form.target!==target)throw new Error('แบบฟอร์มหมดอายุหรือไม่มีสิทธิ์ กรุณาเริ่มใหม่');
   await interaction.showModal(punishmentModal(target,actor,interaction.values[0],form.roles));
  }catch(e){console.error('Form failed:',e);if(!interaction.replied&&!interaction.deferred)await interaction.reply({content:`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`,ephemeral:true});}return;
 }
 if(interaction.isModalSubmit() && interaction.customId.startsWith('summons-submit:')) {
  await interaction.deferReply({ephemeral:true});
  try {
   const [,userId,actorId]=interaction.customId.split(':');if(interaction.user.id!==actorId)throw new Error('แบบฟอร์มนี้เป็นของผู้ใช้รายอื่น');
   const guild=interaction.guild;const actor=await guild.members.fetch({user:actorId,force:true});await checkStaff(actor);
   if(!actor.permissions.has(PermissionFlagsBits.ModerateMembers))throw new Error('ไม่มีสิทธิ์จัดการสมาชิก');
   const reason=interaction.fields.getTextInputValue('details').trim();const deadline=interaction.fields.getTextInputValue('deadline').trim();const consequence=interaction.fields.getTextInputValue('consequence').trim();
   if(!reason||!deadline||!consequence)throw new Error('กรุณากรอกข้อมูลให้ครบ');
   const voice=interaction.fields.getSelectedChannels('voice',true,[ChannelType.GuildVoice,ChannelType.GuildStageVoice]).first();if(!voice)throw new Error('กรุณาเลือกห้องพูดคุย');const user=await client.users.fetch(userId);
   const channelId=await db.summonsChannel(guild.id);if(!channelId)throw new Error('ยังไม่ได้ตั้งห้องหมายเรียก กรุณาใช้ /ตั้งห้องเรียกตัว');
   const channel=await guild.channels.fetch(channelId);if(!channel || channel.type!==ChannelType.GuildText)throw new Error('ไม่พบห้องหมายเรียก กรุณาตั้งห้องใหม่ด้วย /ตั้งห้องเรียกตัว');
   const v={user:`<@${userId}>`,username:user.username,moderator:`<@${actorId}>`,reason,voice:`<#${voice.id}>`,deadline,consequence,issued:time(Date.now())};
   if(!client.user)throw new Error('บอทยังไม่พร้อมใช้งาน');
   await channel.send({content:`<@${userId}>`,embeds:[embed('summons',v).setFooter({text:client.user.username,iconURL:client.user.displayAvatarURL()})],allowedMentions:{parse:[],users:[userId]}});
   await db.event(guild.id,userId,'หมายเรียก',actorId,`${reason} | ห้อง: ${voice.id} | ภายใน: ${deadline} | บทลงโทษ: ${consequence}`);
   await interaction.editReply(`ส่งหมายเรียกแล้วที่ <#${channel.id}>`);
  }catch(e){console.error('Summons failed:',e);await interaction.editReply(`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`);}
  return;
 }
 if (interaction.isModalSubmit() && interaction.customId.startsWith('punish-submit:')) {
  await interaction.deferReply({ephemeral:true});let actionAttempted=false;
  try {
   const [,userId,actorId,action]=interaction.customId.split(':');
   if(interaction.user.id!==actorId)throw new Error('แบบฟอร์มนี้เป็นของผู้ใช้รายอื่น');
   const roleId=action==='role' && interaction.fields.fields.has('role')?interaction.fields.getStringSelectValues('role')[0]:undefined;
   const reason=interaction.fields.getTextInputValue('reason').trim();if(!reason)throw new Error('กรุณาระบุเหตุผล');
   const mins=validatePunishment(action,action==='kick'?'':interaction.fields.getTextInputValue('duration'),roleId);
   const g=interaction.guild;const actor=await g.members.fetch({user:actorId,force:true});await checkStaff(actor);
   const required=action==='role'?PermissionFlagsBits.ManageRoles:action==='timeout'?PermissionFlagsBits.ModerateMembers:action==='kick'?PermissionFlagsBits.KickMembers:PermissionFlagsBits.BanMembers;
   if(!actor.permissions.has(required))throw new Error('คุณไม่มีสิทธิ์สำหรับการลงโทษประเภทนี้');
   const target=await g.members.fetch(userId);checkTarget(actor,target);
   const now=Date.now();const ends=mins===null?null:now+mins*60000;
   let actionLabel:string;
   if(action==='role'){
    const role=roleId?await g.roles.fetch(roleId):null;if(!role || !(await db.config(g.id)).roles.includes(role.id))throw new Error('ยศนี้ไม่ได้รับอนุญาตแล้ว');
    const me=await g.members.fetchMe();if(!me.permissions.has(PermissionFlagsBits.ManageRoles)||me.roles.highest.comparePositionTo(role)<=0 || (actor.id!==g.ownerId && actor.roles.highest.comparePositionTo(role)<=0))throw new Error('สิทธิ์หรือลำดับยศไม่เพียงพอ');
    await roleLocks.run(roleKey(g.id,userId,role.id),async()=>{await db.beginOperation(interaction.id,g.id,userId,actorId,action,reason,now,ends,role.id);activeOperations.add(interaction.id);actionAttempted=true;await target.roles.add(role.id,`[operation:${interaction.id}] ${reason.slice(0,400)}`);await db.completeOperation(interaction.id);});actionLabel=`<@&${role.id}>`;
   } else if(action==='timeout'){
    if(!target.moderatable)throw new Error('บอทไม่มีสิทธิ์หมดเวลาผู้ใช้นี้');
    await db.beginOperation(interaction.id,g.id,userId,actorId,action,reason,now,ends);activeOperations.add(interaction.id);actionAttempted=true;await target.timeout(mins!*60000,reason);await db.completeOperation(interaction.id);actionLabel='หมดเวลา';
   } else if(action==='kick'){
    if(!target.kickable)throw new Error('บอทไม่มีสิทธิ์เตะสมาชิกนี้');
    await db.beginOperation(interaction.id,g.id,userId,actorId,action,reason,now,ends);activeOperations.add(interaction.id);actionAttempted=true;await target.kick(reason);await db.completeOperation(interaction.id);actionLabel='เตะ';
   } else {
    if(!target.bannable)throw new Error('บอทไม่มีสิทธิ์แบนสมาชิกนี้');
    await banLocks.run(interaction.id,async()=>{await db.beginOperation(interaction.id,g.id,userId,actorId,action,reason,now,ends);activeOperations.add(interaction.id);if(ends===null) {actionAttempted=true;await target.ban({reason});} else {const id=interaction.id;await db.addTimedBan(id,g.id,userId,actorId,reason,now,ends);actionAttempted=true;await target.ban({reason:`[timed-ban:${id}] ${reason.slice(0,400)}`});}await db.completeOperation(interaction.id);});actionLabel='แบน';
   }
   const v={user:`<@${userId}>`,username:target.user.username,role:actionLabel,duration:punishmentDurationSuffix(mins),avatar:target.user.displayAvatarURL(),moderator:`<@${actorId}>`,judge_name:actor.user.username,judge_avatar:actor.user.displayAvatarURL(),reason,started:time(now),expires:action==='kick'?'ไม่มี':time(ends)};
   const sent=await log(g,'punishment',v);await interaction.editReply(sent?'ลงโทษแล้ว':'ลงโทษแล้ว แต่ส่ง Log ไม่สำเร็จ');
  } catch(e) {console.error('Punishment failed:',e);await interaction.editReply(actionAttempted?'ผลการดำเนินการไม่แน่นอน โปรดตรวจสอบ Discord และประวัติก่อนทำซ้ำ':`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`);}finally{activeOperations.delete(interaction.id);}
 }
};
const handleCommandInteraction=async(interaction:Interaction):Promise<void>=>{if(!interaction.isChatInputCommand()||!interaction.inCachedGuild())return;const i:ChatInputCommandInteraction<'cached'>=interaction;
 if(i.commandName==='ลอตเตอรี่'){
  await i.deferReply({flags:MessageFlags.Ephemeral});await showLotteryWallet(i);return;
 }
 if(i.commandName==='โอนเหรียญ'){
  await i.deferReply({flags:MessageFlags.Ephemeral});let attempted=false;
  try{const recipient=i.options.getUser('สมาชิก',true),amount=i.options.getInteger('จำนวน',true);if(recipient.id===i.user.id)throw new CoinTransferError('ไม่สามารถโอนให้ตัวเอง');if(recipient.bot)throw new CoinTransferError('ไม่สามารถโอนเหรียญให้บอท');try{await i.guild.members.fetch({user:recipient.id,force:true});}catch(error){if((error as {code?:number}).code===10007)throw new CoinTransferError('ผู้รับต้องเป็นสมาชิกในเซิร์ฟเวอร์นี้');throw error;}attempted=true;const result=await coinTransfer.send(i.id,i.guild.id,i.user.id,recipient.id,amount);const emoji=gachaEmojis(i.guild,i.appPermissions?.has(PermissionFlagsBits.UseExternalEmojis)??false).token;await i.editReply({embeds:[new EmbedBuilder().setColor(0x57f287).setTitle(result.applied?'💸 โอนเหรียญสำเร็จ':'✅ รายการนี้โอนแล้ว').setDescription(`👤 ผู้รับ: <@${recipient.id}>\n${emoji} จำนวน: **${amount.toLocaleString('en-US')} เหรียญปันสุข**\n💰 คงเหลือหลังโอน: **${result.remaining.toLocaleString('en-US')} เหรียญ**\n✨ ไม่มีค่าธรรมเนียม`).setFooter({text:`รหัสรายการ: ${i.id}`})],allowedMentions:{parse:[]}});
  }catch(error){console.error('Coin transfer failed:',error);await i.editReply({content:error instanceof CoinTransferError?error.message:attempted?`ยังยืนยันผลโอนไม่ได้ กรุณาตรวจยอดก่อนโอนซ้ำ รหัสรายการ ${i.id}`:'ไม่สามารถตรวจสอบผู้รับได้ กรุณาลองใหม่ภายหลัง',allowedMentions:{parse:[]}});}return;
 }
 if(i.commandName==='เพิ่มแต้ม'){
  await i.deferReply({ephemeral:true});let attempted=false;try{const actor=await i.guild.members.fetch({user:i.user.id,force:true});await checkBotAdmin(actor);const user=i.options.getUser('สมาชิก',true);if(user.bot)throw new Error('ไม่สามารถเพิ่มแต้มให้บอท');const amount=i.options.getNumber('จำนวน',true);if(!Number.isFinite(amount)||amount<=0||amount>1000000||Math.abs(amount*1000-Math.round(amount*1000))>1e-7)throw new Error('จำนวนแต้มต้องมากกว่า 0 ถึง 1,000,000 และมีทศนิยมไม่เกิน 3 ตำแหน่ง');attempted=true;const applied=await pointGrant.add(i.id,i.guild.id,user.id,actor.id,amount);await i.editReply({content:`${applied?'เพิ่ม':'รายการนี้เพิ่มไปแล้ว'} **${amount} แต้ม** ให้ <@${user.id}> แล้ว`,allowedMentions:{parse:[]}});}catch(e){console.error('Point grant failed:',e);await i.editReply(attempted?'ไม่สามารถยืนยันผลการเพิ่มแต้มได้ กรุณาตรวจยอดก่อนทำรายการซ้ำ':`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`);}return;
 }
 if(i.commandName==='แต้ม'){
  await i.deferReply();let snapshot:Awaited<ReturnType<typeof voiceTracker.snapshot>>;
  try{snapshot=await voiceTracker.snapshot(i.guild.id,i.user.id);}catch(error){try{await i.editReply('ไม่สามารถอ่านแต้มได้ บอทจะหยุดเพื่อรักษาความถูกต้องของข้อมูล');}finally{voiceFatal(error);}}
  const external=i.appPermissions?.has(PermissionFlagsBits.UseExternalEmojis)??false;
  const card=voicePointsEmbed({userId:i.user.id,username:i.user.username,avatar:i.user.displayAvatarURL(),channelId:i.guild.voiceStates.cache.get(i.user.id)?.channelId??null,sessionMs:snapshot.sessionMs,totalMs:snapshot.account.timeMs,points:snapshot.account.points,tokens:snapshot.account.tokens,rateMilli:snapshot.rateMilli,event:snapshot.event,pointEmoji:pointsEmoji(i.guild,external,'1223563908409720884','🏆'),tokenEmoji:pointsEmoji(i.guild,external,'1223564487248842772','💎')});
  await i.editReply({embeds:[card],allowedMentions:{parse:[]}});return;
 }
 if(i.commandName==='เรียก'){try{if(!i.memberPermissions.has(PermissionFlagsBits.ModerateMembers))throw new Error('ไม่มีสิทธิ์จัดการสมาชิก');const user=i.options.getUser('ผู้ใช้',true);await i.showModal(summonsModal(user.id,i.user.id));}catch(e){console.error('Summons form failed:',e);if(!i.replied&&!i.deferred)await i.reply({content:`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`,ephemeral:true});}return;}
 if(i.commandName==='ตั้งการันตีกาชา'){
  await i.deferReply({flags:MessageFlags.Ephemeral});try{const actor=await i.guild.members.fetch({user:i.user.id,force:true});await checkBotAdmin(actor);const limit=i.options.getInteger('ครั้ง',true),settings=await gachaStore.settings(i.guild.id);if(!settings.tiers.length)throw new Error('กรุณาตั้ง Tier ก่อน');pendingGuarantees.set(i.id,{guild:i.guild.id,actor:i.user.id,limit});setTimeout(()=>pendingGuarantees.delete(i.id),15*60000).unref();await i.editReply(guaranteePicker(i.id,settings.tiers,limit));}catch(error){await i.editReply({content:`ตั้งการันตีไม่ได้: ${error instanceof Error?error.message:'กรุณาลองใหม่'}`,allowedMentions:{parse:[]}});}return;
 }
 if(i.commandName==='ตั้งยศกาชา'){
  await i.deferReply({ephemeral:true});try{const actor=await i.guild.members.fetch({user:i.user.id,force:true});await checkBotAdmin(actor);const tier=i.options.getString('เทียร์',true).trim();const settings=await gachaStore.settings(i.guild.id);if(!settings.tiers.some(t=>t.id===tier))throw new Error('ไม่พบ Tier กรุณาใช้ชื่อให้ตรงกับ Tier ที่ตั้งไว้');pendingBulkRoles.set(i.id,{guild:i.guild.id,actor:i.user.id,tier});setTimeout(()=>pendingBulkRoles.delete(i.id),15*60_000).unref();await i.editReply(bulkRolePicker(i.id,tier));}catch(e){await i.editReply(`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`);}return;
 }
 if(i.commandName==='ลงโทษ') {await i.deferReply({ephemeral:true});try {await checkStaff(i.member);const user=i.options.getUser('ผู้ใช้',true);const roles=(await db.config(i.guild.id)).roles.flatMap(id=>{const role=i.guild.roles.cache.get(id);return role?[{id:role.id,name:role.name}]:[]});const context=i.id;pendingForms.set(context,{guild:i.guild.id,actor:i.user.id,target:user.id,roles});setTimeout(()=>pendingForms.delete(context),15*60_000).unref();await i.editReply({...actionPicker(user.id,i.user.id,context),allowedMentions:{parse:[]}});}catch(e){console.error('Form failed:',e);await i.editReply(`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`);}return;}
 await i.deferReply({ephemeral:true});try{const g=i.guild;const actor=await g.members.fetch({user:i.user.id,force:true});const config=await db.config(g.id);const name=i.commandName;
 if(['ตั้งค่า','ตั้งค่าฝากบอก','ตั้งค่าชวนลงห้อง','ตั้งค่ารับสมัครทีมงาน','ตั้งยศลงโทษ','ตั้งยศทีมงาน','ลบยศทีมงาน','ตั้งค่าห้องหมดโทษ','ตั้งห้องเรียกตัว','ตั้งค่าอัตราแต้ม','ตั้งห้องประกาศอีเว้น','อีเว้น','จบอีเว้น','ตั้งค่ากาชา','ตั้งค่าทียร์','ลบทียร์','ตั้งยศกาชา','ลบยศกาชา','ตั้งราคากาชา','ตั้งการันตีกาชา','ตั้งค่าลอตเตอรี่','สร้างตู้ลอตเตอรี่'].includes(name))await checkBotAdmin(actor);
 if(name==='สร้างตู้ลอตเตอรี่'){
  await gachaAdminLocks.run(g.id,async()=>{const settings=await lotteryStore.settings(g.id);if(!settings)throw new LotteryExpectedError('กรุณาใช้ /ตั้งค่าลอตเตอรี่ ก่อน');await lotteryChannel(g,settings.channel);
   const channel=await textChannel(g,i.options.getChannel('ห้อง',true).id);const bot=await g.members.fetchMe({force:true});if(!channel.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks,PermissionFlagsBits.AttachFiles]))throw new Error('บอทต้องเห็นห้อง ส่งข้อความ ฝังลิงก์ และแนบไฟล์ได้');
   if(settings.panelChannel===channel.id&&settings.panelMessage){try{await refreshLotteryPanel(g);await i.editReply('อัปเดตตู้ลอตเตอรี่แล้ว');return;}catch(error){if((error as {code?:number}).code!==10008)throw error;}}
   if(settings.panelChannel&&settings.panelMessage&&settings.panelChannel!==channel.id)await removeGachaMessage(g,settings.panelChannel,settings.panelMessage);
   const existing=await findLotteryPanel(channel);let message=existing;if(message)await message.edit({...await lotteryPanelFor(g,channel,settings.price),attachments:[]});else message=await channel.send(await lotteryPanelFor(g,channel,settings.price));await lotteryStore.setPanel(g.id,channel.id,message.id);await i.editReply(existing?'อัปเดตตู้ลอตเตอรี่เดิมแล้ว':'สร้างตู้ลอตเตอรี่แล้ว');});return;
 }
 if(name==='ตั้งค่าลอตเตอรี่'){
  await gachaAdminLocks.run(g.id,async()=>{const {channel}=await lotteryChannel(g,i.options.getChannel('ห้องประกาศ',true).id);
   await lotteryStore.configure(g.id,channel.id,i.options.getInteger('ราคา')??undefined,i.options.getInteger('รางวัล')??undefined);let updated=true;try{await refreshLotteryPanel(g);}catch(error){updated=false;console.error('Lottery panel update failed:',error);}
   await i.editReply(updated?'ตั้งค่าลอตเตอรี่แล้ว ออกรางวัลทุกวันเวลา 20:00 น. ตามเวลาไทย':'ตั้งค่าแล้ว แต่ยังอัปเดตตู้ไม่ได้ กรุณาตรวจสิทธิ์และใช้ /สร้างตู้ลอตเตอรี่ อีกครั้ง');});void runLottery();return;
 }
 if(name==='รายการลอตเตอรี่ค้าง'||name==='จัดการลอตเตอรี่ค้าง'||name==='กู้ลอตเตอรี่งวด'||name==='รับทราบหวยข้อมูลหาย'){
  if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator');
  if(name==='รายการลอตเตอรี่ค้าง'){const rows=await lotteryStore.pendingAnnouncements(g.id,i.options.getString('หลังงวด')??'');const content=rows.map(row=>`งวด ${row.draw_date} | เลข ${row.winning??'ยังไม่ทราบ'} | สถานะ ${row.status}/${row.announcement} | ห้อง ${row.channel_id}${row.status==='gap'?' | ข้อมูลหลังสำรองอาจสูญหาย ต้องตรวจสอบเอง':''}`).join('\n')+(rows.length===10?`\nหน้าถัดไปใช้ หลังงวด ${rows[rows.length-1].draw_date}`:'');await i.editReply(content||'ไม่มีผลประกาศที่รอตรวจสอบ');return;}
  if(name==='รับทราบหวยข้อมูลหาย'){const date=i.options.getString('งวด',true);if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||i.options.getString('รับทราบ',true)!=='checked')throw new Error('ข้อมูลไม่ถูกต้อง');await lotteryStore.acknowledgeGap(g.id,date);await i.editReply('บันทึกว่าผู้ดูแลตรวจสอบข้อมูลที่ขาดหายด้วยตนเองแล้ว');return;}
  if(name==='กู้ลอตเตอรี่งวด'){const date=i.options.getString('งวด',true),decision=i.options.getString('ผล',true),number=i.options.getString('เลขเดิม')??undefined;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||(decision!=='confirm'&&decision!=='refund'&&decision!=='reopen')||i.options.getString('รับทราบ',true)!=='checked')throw new Error('งวดหรือผลไม่ถูกต้อง');if(activeLotteryAnnouncements.has(JSON.stringify([g.id,date])))throw new Error('การประกาศยังอยู่ระหว่างดำเนินการ');await lotteryStore.recover(g.id,date,decision,number);await i.editReply(decision==='refund'?'คืนเหรียญเฉพาะรายการที่มีในไฟล์สำรองแล้ว โปรดตรวจสอบรายการหลังสำรองด้วยตนเอง':decision==='reopen'?'เปิดรับซื้อสำหรับงวดที่ยังไม่ถึงเวลาแล้ว โปรดตรวจสอบรายการหลังสำรองด้วยตนเอง':'บันทึกเลขเดิมแล้ว กำลังจ่ายเฉพาะรายการในไฟล์สำรอง โปรดตรวจสอบรายการหลังสำรองด้วยตนเอง');if(decision==='confirm')void runLottery();return;}
  const date=i.options.getString('งวด',true),decision=i.options.getString('ผล',true);if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||(decision!=='sent'&&decision!=='retry'))throw new Error('งวดหรือผลไม่ถูกต้อง');if(activeLotteryAnnouncements.has(JSON.stringify([g.id,date])))throw new Error('การประกาศยังอยู่ระหว่างดำเนินการ');await lotteryStore.resolveAnnouncement(g.id,date,decision);await i.editReply(decision==='sent'?'ยืนยันว่าประกาศแล้ว':'บันทึกให้ลองประกาศใหม่แล้ว');if(decision==='retry')void runLottery();return;
 }
 if(name==='รีเซ็ตข้อความกาชา'){await gachaAdminLocks.run(g.id,async()=>{if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator');const kind=i.options.getString('ชนิด',true);if(kind!=='panel'&&kind!=='list')throw new Error('ชนิดไม่ถูกต้อง');await gachaStore.updateSettings(g.id,c=>kind==='panel'?{...c,panelMessage:undefined,panelPending:false}:{...c,listMessage:undefined,listPending:false});await i.editReply('รีเซ็ตสถานะแล้ว กรุณาตรวจสอบและลบข้อความเก่าก่อนใช้ /ตั้งค่ากาชา อีกครั้ง');});return;}
 if(name==='รายการกาชาค้าง'||name==='จัดการกาชาค้าง'){
  await gachaAdminLocks.run(g.id,async()=>{
  if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator');
  if(name==='รายการกาชาค้าง'){const rows=await gachaStore.pending(g.id,i.options.getString('เริ่มหลัง')??'');const lines=rows.map(row=>{const data=JSON.parse(row.data);return `รหัส ${row.id} | สมาชิก ${row.user_id} | ยศ ${data.roleId} | สถานะ ${row.status}`;});const content=lines.length?lines.join('\n')+(rows.length===10?`\nหน้าถัดไป: ใช้ เริ่มหลัง ${rows[rows.length-1].id}`:''):'ไม่มีรายการกาชาค้าง';await i.editReply({content,allowedMentions:{parse:[]}});return;}
  const id=i.options.getString('รหัส',true),decision=i.options.getString('ผล',true);const row=await gachaStore.pendingById(id,g.id);if(!row)throw new Error('ไม่พบรายการกาชาค้าง');if(activeGacha.has(id)||Number(row.created_at)>Date.now()-120000)throw new Error('รายการยังอาจดำเนินการอยู่ กรุณารออย่างน้อย 2 นาที');if(!['confirm','refund','announce','announce_duplicate'].includes(decision))throw new Error('ผลการตรวจสอบไม่ถูกต้อง');
  if(decision==='announce'||decision==='announce_duplicate'){const result=JSON.parse(row.data);const channel=await textChannel(g,result.resultChannel);const user=await client.users.fetch(row.user_id);const account=await voiceConnection.store.account(g.id,row.user_id);const bot=await g.members.fetchMe();await channel.send({embeds:[gachaResult({user:row.user_id,avatar:user.displayAvatarURL(),tier:result.tierId,role:result.roleId,rate:result.rate,remaining:Math.max(1,result.limit-result.misses),coins:account.tokens,price:result.price,duplicate:decision==='announce_duplicate',guaranteed:result.guaranteed},gachaEmojis(g,channel.permissionsFor(bot).has(PermissionFlagsBits.UseExternalEmojis)))],allowedMentions:{parse:[]}});}
  await gachaStore.resolve(id,g.id,decision==='refund'?'refund':'confirm');await i.editReply(decision==='refund'?'คืนเหรียญและคืนจำนวนครั้งการันตีแล้ว':'ยืนยันรายการแล้ว');});return;
 }
 if(name==='ตั้งค่ากาชา'){
  await gachaAdminLocks.run(g.id,async()=>{
  const panel=await textChannel(g,i.options.getChannel('ห้องตู้',true).id),result=await textChannel(g,i.options.getChannel('ห้องผลสุ่ม',true).id),list=await textChannel(g,i.options.getChannel('ห้องรายการยศ',true).id);const me=await g.members.fetchMe({force:true});for(const channel of [panel,list])if(!channel.permissionsFor(me).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.EmbedLinks,PermissionFlagsBits.AttachFiles]))throw new Error('บอทต้องมีสิทธิ์เห็นห้อง ส่งข้อความ ดูประวัติ ฝังลิงก์ และแนบไฟล์ในห้องตู้และห้องรายการยศ');if(!result.permissionsFor(me).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new Error('บอทไม่มีสิทธิ์ส่ง Embed ในห้องผลสุ่ม');
  const old=await gachaStore.settings(g.id);if((old.panelPending&&old.panelChannel!==panel.id)||(old.listPending&&old.listChannel!==list.id))throw new Error('การสร้างข้อความเดิมยังไม่แน่นอน กรุณาใช้ห้องเดิมเพื่อตรวจสอบและกู้คืนก่อนเปลี่ยนห้อง');if(old.panelChannel!==panel.id)await removeGachaMessage(g,old.panelChannel,old.panelMessage);if(old.listChannel!==list.id)await removeGachaMessage(g,old.listChannel,old.listMessage);
  const settings=await gachaStore.updateSettings(g.id,c=>({...c,panelChannel:panel.id,panelMessage:c.panelChannel===panel.id?c.panelMessage:undefined,panelPending:c.panelChannel===panel.id?c.panelPending:false,resultChannel:result.id,listChannel:list.id,listMessage:c.listChannel===list.id?c.listMessage:undefined,listPending:c.listChannel===list.id?c.listPending:false}));
  await refreshGachaList(g,settings);await refreshGachaPanel(g,settings);
  if(!old.initialRateApplied){const hasRate=await voiceConnection.transaction(async sql=>(await sql.query('SELECT 1 FROM bot_private.voice_rates WHERE guild_id=$1',[g.id])).rows.length>0);if(!hasRate){try{await voiceTracker.setRate(g.id,1250);}catch(error){voiceFatal(error);}}await gachaStore.updateSettings(g.id,c=>({...c,initialRateApplied:true}));}
  await i.editReply('ตั้งค่าห้องและสร้างตู้กาชาแล้ว ตั้ง Tier และยศก่อนเริ่มสุ่ม');});return;
 }
 if(['ตั้งค่าทียร์','ลบทียร์','ลบยศกาชา','ตั้งราคากาชา'].includes(name)){
  await gachaAdminLocks.run(g.id,async()=>{
  const roleId=name==='ลบยศกาชา'?i.options.getRole('ยศ',true).id:'';const maxMembers=name==='ตั้งค่าทียร์'?i.options.getInteger('จำกัดคน'):null;const allowPermissions=name==='ตั้งค่าทียร์'?i.options.getBoolean('อนุญาตสิทธิ์'):null;if(allowPermissions===true&&!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator เพื่ออนุญาตทุกสิทธิ์');
  const tierName=name==='ตั้งค่าทียร์'||name==='ลบทียร์'?i.options.getString('ชื่อ',true).trim():'';
  if(name==='ตั้งค่าทียร์'&&allowPermissions===false){const settings=await gachaStore.settings(g.id);const tier=settings.tiers.find(t=>t.id===tierName);if(tier){for(const id of tier.roles){const role=await g.roles.fetch(id,{force:true});if(!role||hasUnsafeRolePermissions(role.permissions.bitfield,'none')||await hasRoleGrants(g,id,'none'))throw new Error(`ยศ ${role?.name??id} ยังมีสิทธิ์นอกเหนือจากดูห้อง กรุณาลบสิทธิ์หรือยศออกจาก Tier ก่อนปิดตัวเลือก`);}}}
  const updated=await gachaStore.updateSettings(g.id,c=>{
   if(tierName.length>40||/[\r\n@]/.test(tierName))throw new Error('ชื่อ Tier ไม่ถูกต้อง');
   if(name==='ตั้งค่าทียร์'){if(!tierName)throw new Error('กรุณากรอกชื่อ Tier');const percent=i.options.getNumber('โอกาส',true);const weight=Math.round(percent*100);if(Math.abs(percent*100-weight)>1e-7)throw new Error('เรทมีทศนิยมได้ไม่เกิน 2 ตำแหน่ง');const rank=i.options.getInteger('ลำดับ',true);if(c.tiers.some(t=>t.id!==tierName&&t.rank===rank))throw new Error('ลำดับ Tier ต้องไม่ซ้ำกัน');const existing=c.tiers.find(t=>t.id===tierName);if(!existing&&c.tiers.length>=20)throw new Error('สร้างได้สูงสุด 20 Tier');if(existing){existing.weight=weight;existing.rank=rank;if(allowPermissions!==null)existing.allowPermissions=allowPermissions;if(maxMembers!==null)existing.maxMembers=maxMembers;}else c.tiers.push({id:tierName,weight,rank,roles:[],allowPermissions:allowPermissions??false,maxMembers:maxMembers??0});}
   if(name==='ลบทียร์'){if(!c.tiers.some(t=>t.id===tierName))throw new Error('ไม่พบ Tier');if(c.guaranteeTiers?.includes(tierName)||c.guaranteeTier===tierName)throw new Error('กรุณาตั้ง Tier การันตีอื่นก่อนลบ');c.tiers=c.tiers.filter(t=>t.id!==tierName);}
   if(name==='ลบยศกาชา'){if(!c.tiers.some(t=>t.roles.includes(roleId)))throw new Error('ไม่พบยศในตู้');for(const tier of c.tiers)tier.roles=tier.roles.filter(id=>id!==roleId);}
   if(name==='ตั้งราคากาชา')c.price=i.options.getInteger('ราคา',true);
   if(c.guaranteeTier){const tier=c.tiers.find(t=>t.id===c.guaranteeTier);if(!tier)throw new Error('ไม่พบ Tier การันตี');c.minimumRank=tier.rank;}
   if(c.tiers.reduce((total,tier)=>total+tier.roles.length,0)>100)throw new Error('ตู้กาชารองรับสูงสุด 100 ยศ');
   return c;
  });
  await refreshGachaList(g,updated);await refreshGachaPanel(g,updated);await i.editReply(allowPermissions===true?'บันทึกแล้ว: Tier นี้อนุญาตยศที่มีทุกสิทธิ์ รวมถึง Administrator':'บันทึกการตั้งค่ากาชาแล้ว');});return;
 }
 if(name==='อีเว้น'||name==='จบอีเว้น'){
  if(name==='จบอีเว้น'){try{await voiceTracker.stopEvent(g.id);}catch(error){try{await i.editReply('ไม่สามารถยืนยันการจบอีเวนต์ได้ บอทจะหยุดเพื่อรักษาข้อมูล');}finally{voiceFatal(error);}}void deliverEventNotices();await i.editReply('จบอีเวนต์แล้ว อัตราแต้มกลับสู่ปกติ');return;}
  const multiplier=i.options.getNumber('ตัวคูณ',true),mediaMultiplier=i.options.getNumber('คูณกล้อง',true),minutes=parseDuration(i.options.getString('ระยะเวลา',true));if(minutes===null||minutes>43200)throw new Error('ระยะเวลาต้องอยู่ระหว่าง 1 นาทีถึง 30 วัน');
  if([multiplier,mediaMultiplier].some(x=>!Number.isFinite(x)||x<1||x>10||Math.abs(x*100-Math.round(x*100))>1e-7))throw new Error('ตัวคูณต้องอยู่ระหว่าง 1–10 และมีทศนิยมไม่เกิน 2 ตำแหน่ง');
  const eventChannelId=await db.eventChannel(g.id);if(!eventChannelId)throw new Error('ยังไม่ได้ตั้งห้องประกาศ กรุณาใช้ /ตั้งห้องประกาศอีเว้น');const channel=await textChannel(g,eventChannelId);const bot=await g.members.fetchMe();if(!channel.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new Error('บอทต้องเห็นห้องและมีสิทธิ์ส่งข้อความและ Embed');
  const selectedRole=i.options.getRole('ยศแจ้งเตือน');let roleId:string|undefined;if(selectedRole){const role=await g.roles.fetch(selectedRole.id,{force:true});if(!role||role.id===g.id)throw new Error('กรุณาเลือกยศแจ้งเตือนที่ไม่ใช่ @everyone');if(!role.mentionable&&!channel.permissionsFor(bot).has(PermissionFlagsBits.MentionEveryone))throw new Error('เปิดให้แท็กยศนี้ได้ หรือให้บอทมีสิทธิ์ Mention Everyone ในห้องประกาศ');roleId=role.id;}
  let result:Awaited<ReturnType<typeof voiceTracker.startEvent>>;try{result=await voiceTracker.startEvent(g.id,multiplier,minutes*60000,undefined,mediaMultiplier,channel.id);}catch(error){if(error instanceof VoiceEventError){await i.editReply(error.message);return;}try{await i.editReply('ไม่สามารถยืนยันการตั้งค่าอีเวนต์ได้ บอทจะหยุดเพื่อรักษาข้อมูล');}finally{voiceFatal(error);}}
  try{await channel.send(eventStartMessage({...result,multiplier,media:mediaMultiplier,minutes},roleId));await i.editReply(`เปิดอีเวนต์แล้ว ประกาศที่ <#${channel.id}>`);}catch(error){console.error('Event start announcement failed:',error);await i.editReply('เปิดอีเวนต์แล้ว แต่ส่งประกาศไม่สำเร็จ กรุณาตรวจสอบห้องประกาศ');}return;
 }
 if(name==='ตั้งค่าอัตราแต้ม'){
  await gachaAdminLocks.run(g.id,async()=>{
  const rate=parseHourlyRate(i.options.getNumber('แต้มต่อชั่วโมง',true));
  try{await voiceTracker.setRate(g.id,rate);}catch(error){if(error instanceof VoiceEventError){await i.editReply(error.message);return;}try{await i.editReply('ไม่สามารถยืนยันอัตราแต้มได้ บอทจะหยุดเพื่อรักษาความถูกต้องของข้อมูล');}finally{voiceFatal(error);}}
  await i.editReply(`ตั้งอัตราใหม่เป็น ${rate/1000} แต้มต่อชั่วโมงแล้ว โดยมีผลกับเวลาหลังเปลี่ยน`);});return;
 }
 if(name==='ตั้งยศผู้ดูแล'||name==='ลบยศผู้ดูแล'){
  if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator ใน Discord');
  const role=i.options.getRole('ยศ',true);if(role.id===g.id)throw new Error('ไม่สามารถให้สิทธิ์ @everyone');
  if(name==='ตั้งยศผู้ดูแล')await db.addBotAdminRole(g.id,role.id);else await db.removeBotAdminRole(g.id,role.id);
  await i.editReply(name==='ตั้งยศผู้ดูแล'?'เพิ่มยศผู้ดูแลบอทแล้ว':'ลบยศผู้ดูแลบอทแล้ว');return;
 }
 if(name==='ตั้งค่ารับสมัครทีมงาน'){
  await gachaAdminLocks.run(g.id,async()=>{const panel=await textChannel(g,i.options.getChannel('ห้องปุ่ม',true).id);const category=await g.channels.fetch(i.options.getChannel('หมวดสมัคร',true).id);const resultOption=i.options.getChannel('ห้องประกาศผล');const resultChannel=resultOption?await textChannel(g,resultOption.id):null;const archiveOption=i.options.getChannel('หมวดเก็บ');const archive=archiveOption?await g.channels.fetch(archiveOption.id):null;const roleIds=[i.options.getRole('ยศทีมงาน',true).id,...[2,3,4,5].map(n=>i.options.getRole(`ยศทีมงาน${n}`)?.id).filter((id):id is string=>!!id)];if(new Set(roleIds).size!==roleIds.length)throw new Error('กรุณาเลือกยศทีมงานไม่ซ้ำกัน');const roles=await Promise.all(roleIds.map(id=>g.roles.fetch(id,{force:true})));const bot=await g.members.fetchMe({force:true});if(!category||category.type!==ChannelType.GuildCategory||archiveOption&&(!archive||archive.type!==ChannelType.GuildCategory))throw new Error('กรุณาเลือกหมวดที่ถูกต้อง');if(roles.some(role=>!role||role.id===g.id))throw new Error('กรุณาเลือกยศทีมงานที่มีอยู่และไม่ใช่ @everyone');if(!bot.permissions.has(PermissionFlagsBits.ManageChannels)||!panel.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks,PermissionFlagsBits.AttachFiles]))throw new Error('บอทต้องมีสิทธิ์จัดการห้อง และส่งข้อความ Embed และแนบไฟล์ในห้องแผง');if(resultChannel&&!resultChannel.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new Error('บอทต้องเห็นและส่ง Embed ในห้องประกาศผลได้');const previous=await staffApplications.settings(g.id);let message;if(previous&&previous.panel===panel.id){try{const old=await panel.messages.fetch(previous.message);if(old.author.id!==client.user?.id)throw new Error('แผงเดิมไม่ใช่ของบอท');message=await old.edit({...applicationPanel(),attachments:[]});}catch(error){if((error as {code?:number}).code!==10008)throw error;}}if(!message)message=await panel.send(applicationPanel());await staffApplications.configure(g.id,panel.id,category.id,roleIds[0],message.id,archive?.id??null,resultChannel?.id??previous?.results??null,roleIds);await i.editReply(`ตั้งแผงรับสมัครใน <#${panel.id}> แล้ว${previous&&previous.panel!==panel.id?' แผงเก่าจะใช้ไม่ได้':''}`);});return;
 }
 if(name==='ตั้งค่าชวนลงห้อง'){
  await gachaAdminLocks.run(g.id,async()=>{const panel=await textChannel(g,i.options.getChannel('ห้องปุ่ม',true).id),output=await textChannel(g,i.options.getChannel('ห้องชวน',true).id);const role=await g.roles.fetch(i.options.getRole('ยศแจ้งเตือน',true).id,{force:true});const bot=await g.members.fetchMe({force:true});if(!role||role.id===g.id)throw new Error('กรุณาเลือกยศแจ้งเตือนที่ไม่ใช่ @everyone');for(const c of [panel,output])if(!c.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new Error('บอทต้องเห็นทั้งสองห้อง ส่งข้อความ และฝัง Embed ได้');if(!panel.permissionsFor(bot).has(PermissionFlagsBits.AttachFiles))throw new Error('บอทต้องมีสิทธิ์แนบไฟล์ในห้องแผงชวน');if(!role.mentionable&&!output.permissionsFor(bot).has(PermissionFlagsBits.MentionEveryone))throw new Error('เปิดให้สมาชิกแท็กยศนี้ได้ หรือให้บอทมีสิทธิ์ Mention Everyone ในห้องชวน');
   const old=await voiceInvite.settings(g.id);let msg;if(old&&old.panelChannel===panel.id){try{const existing=await panel.messages.fetch(old.panelMessage);if(existing.author.id!==client.user?.id)throw new Error('แผงเดิมไม่ใช่ข้อความของบอท');msg=await existing.edit({...invitePanel(),attachments:[]});}catch(error){if((error as {code?:number}).code!==10008)throw error;}}
   if(!msg)msg=await panel.send(invitePanel());await voiceInvite.configure(g.id,panel.id,output.id,role.id,msg.id);await i.editReply(`ตั้งแผงที่ <#${panel.id}> และห้องชวนที่ <#${output.id}> แล้ว${old&&old.panelChannel!==panel.id?' แผงเก่าจะใช้ไม่ได้':''}`);
  });return;
 }
 if(name==='ตั้งค่าฝากบอก'){
  const panelId=i.options.getChannel('ห้องปุ่ม',true).id;const destinationId=i.options.getChannel('ห้องข้อความ',true).id;const logId=i.options.getChannel('ห้องทีมงาน',true).id;
  if(logId===panelId||logId===destinationId)throw new Error('ห้องทีมงานต้องแยกจากห้องปุ่มและห้องข้อความ');
  const panel=await g.channels.fetch(panelId);const destination=await g.channels.fetch(destinationId);const logChannel=await g.channels.fetch(logId);
  if(!panel||panel.type!==ChannelType.GuildText||!destination||destination.type!==ChannelType.GuildText||!logChannel||logChannel.type!==ChannelType.GuildText)throw new Error('กรุณาเลือกห้องข้อความในเซิร์ฟเวอร์นี้');
  if(logChannel.permissionsFor(g.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)!==false)throw new Error('ห้องทีมงานต้องไม่เปิดให้ @everyone มองเห็น');
  await panel.send(messagePanel(destinationId,logId));await i.editReply('สร้างแผงฝากบอกแล้ว');return;
 }
 if(name==='ตั้งยศทีมงาน'||name==='ลบยศทีมงาน'){const mode=name==='ตั้งยศทีมงาน'?'add':'remove';await i.editReply({...staffPicker(mode,i.user.id,0,await staffChoices(g,mode)),allowedMentions:{parse:[]}});return;}
 if(name==='รายการค้าง'){if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator');const rows=(await db.pendingOperations()).filter(op=>op.guild_id===g.id);const content=rows.slice(0,10).map(op=>`รหัส: ${op.id} | ผู้ใช้: ${op.user_id} | ประเภท: ${op.kind} | ยศ: ${op.role_id ?? '-'} | เวลา: ${time(op.created_at)} | สิ้นสุด: ${op.expires_at===null?'ถาวร':time(op.expires_at)}`).join('\n');await i.editReply({content:content||'ไม่มีรายการค้าง',allowedMentions:{parse:[]}});return;}
 if(name==='จัดการรายการค้าง'){if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator');const id=i.options.getString('รหัส',true);const decision=i.options.getString('ผล',true);const op=await db.operation(id,g.id);if(!op)throw new Error('ไม่พบรายการค้าง');if(activeOperations.has(id)||op.created_at>Date.now()-120_000)throw new Error('รายการยังอยู่ระหว่างดำเนินการ กรุณารออย่างน้อย 2 นาที');let resolvedHistorical=false;const resolve=async()=>{const current=await db.operation(id,g.id);if(!current)throw new Error('รายการถูกจัดการแล้ว');if(decision==='confirm'){let historical=false;if(current.kind==='role'&&current.role_id){let member:GuildMember|null;try{member=await g.members.fetch({user:current.user_id,force:true});}catch(e:unknown){if((e as {code?:number}).code===10007)member=null;else throw e;}historical=roleResolutionMode(current.expires_at,Date.now(),member?member.roles.cache.has(current.role_id):null)==='history';resolvedHistorical=historical;}await db.completeOperation(id,historical);}else if(decision==='cancel')await db.cancelOperation(id);else throw new Error('ผลการตรวจสอบไม่ถูกต้อง');};if(op.kind==='role'&&op.role_id)await roleLocks.run(roleKey(g.id,op.user_id,op.role_id),resolve);else if(op.kind==='ban')await banLocks.run(id,resolve);else await resolve();if(resolvedHistorical){const username=await accountUsername(null,op.user_id,user=>client.users.fetch(user));const sent=await log(g,'manual_moderation',{user:`<@${op.user_id}>`,username,moderator:`<@${actor.id}>`,action:'บันทึกโทษหมดอายุย้อนหลัง',reason:`รายการ ${id} ถูกบันทึกย้อนหลัง บอทไม่ได้ถอดยศ <@&${op.role_id}> กรุณาตรวจสอบและถอดยศด้วยตนเองหากยังค้างอยู่`,started:time(Date.now()),expires:'ไม่มี'});await i.editReply(`บันทึกย้อนหลังแล้ว บอทไม่ได้ถอดยศ กรุณาตรวจสอบและถอดยศด้วยตนเองหากยังค้างอยู่${sent?'':' (ส่ง Log ไม่สำเร็จ)'}`);}else await i.editReply(decision==='confirm'?'บันทึกว่าดำเนินการแล้ว':'ยกเลิกรายการค้างแล้ว');return;}

 if(name==='ตั้งค่าห้องหมดโทษ'){await db.configureExpiryChannel(g.id,i.options.getChannel('ห้อง',true).id);await i.editReply('ตั้งห้องแจ้งโทษหมดอายุแล้ว');return;}
 if(name==='ตั้งห้องประกาศอีเว้น'){const channel=await textChannel(g,i.options.getChannel('ห้อง',true).id);const bot=await g.members.fetchMe();if(!channel.permissionsFor(bot).has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new Error('บอทต้องเห็นห้องและมีสิทธิ์ส่งข้อความและ Embed');await db.configureEventChannel(g.id,channel.id);await i.editReply(`ตั้งห้องประกาศอีเวนต์เป็น <#${channel.id}> แล้ว`);return;}
 if(name==='ตั้งห้องเรียกตัว'){const channel=i.options.getChannel('ห้อง',true);await db.configureSummonsChannel(g.id,channel.id);await i.editReply(`ตั้งห้องส่งหมายเรียกเป็น <#${channel.id}> แล้ว`);return;}
 if(name==='ตั้งค่า'){await db.setLogChannel(g.id,i.options.getChannel('ห้องล็อก',true).id);await i.editReply('ตั้งห้อง Log แล้ว');return;}
 if(name==='ตั้งยศลงโทษ'){await gachaAdminLocks.run(g.id,async()=>{const role=i.options.getRole('ยศ',true);const me=await g.members.fetchMe();const awarded=await voiceConnection.transaction(async sql=>(await sql.query("SELECT 1 FROM bot_private.gacha_draws WHERE guild_id=$1 AND status<>'refunded' AND data::jsonb->>'roleId'=$2 LIMIT 1",[g.id,role.id])).rows.length>0);if(awarded||(await gachaStore.settings(g.id)).tiers.some(t=>t.roles.includes(role.id)))throw new Error('ยศนี้เป็นหรือเคยเป็นรางวัลกาชา');if(role.id===g.id || role.managed || !me.permissions.has(PermissionFlagsBits.ManageRoles) || me.roles.highest.comparePositionTo(role)<=0)throw new Error('ยศไม่สามารถจัดการได้: ตรวจสิทธิ์และลำดับยศบอท');const current=await db.config(g.id);if(!current.roles.includes(role.id) && current.roles.length>=25)throw new Error('เพิ่มได้สูงสุด 25 ยศ');await db.addPunishmentRole(g.id,role.id);await i.editReply('เพิ่มยศลงโทษแล้ว');});return;}
 await checkStaff(actor);
 if(name==='ประวัติ'){if(!actor.permissions.has(PermissionFlagsBits.ModerateMembers))throw new Error('ไม่มีสิทธิ์');const id=i.options.getString('ไอดี',true);if(!/^\d{17,20}$/.test(id))throw new Error('Discord user ID ไม่ถูกต้อง');const h=await db.history(g.id,id);await i.editReply(h.length?h.map(x=>`${x.kind} | ${time(x.created_at)} | ${x.reason.slice(0,200)}${x.expires_at ? ` | หมด ${time(x.expires_at)}` : ''}`).join('\n').slice(0,1900):'ไม่พบประวัติ');return;}
 throw new Error('คำสั่งไม่รู้จัก');
 }catch(e){console.error('Command failed:',e);await i.editReply(`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`);}};
client.on(Events.InteractionCreate,createInteractionRouter({quiz:quiz.handle,command:handleCommandInteraction,component:handleComponentInteraction}));
console.log('Connecting to Discord');
const discordWait=setTimeout(()=>{if(!client.isReady())console.warn('Still waiting for Discord to become ready');},30_000);discordWait.unref();
await client.login(token);
console.log('Discord login request completed; waiting for gateway readiness');
