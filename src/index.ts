import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { banMatches } from './timed-ban.js';
import { classifyAudit } from './audit.js';
import { dirname } from 'node:path';
import type { Guild, GuildMember, ChatInputCommandInteraction } from 'discord.js';
import { Store, type Punishment } from './store.js';
import { configureProxy } from './proxy.js';
import { accountUsername } from './username.js';
import { discordTime as time, punishmentTimes } from './timestamps.js';
import { validatePunishment } from './action-validation.js';
import { hasStaffRole } from './staff-access.js';
const token=process.env.DISCORD_TOKEN;if(!token) throw new Error('Set DISCORD_TOKEN');
const dbPath=process.env.DATABASE_PATH ?? './data/moderation.sqlite';mkdirSync(dirname(dbPath),{recursive:true});const db=new Store(dbPath);
const proxyAgent=configureProxy(process.env.HTTPS_PROXY ?? process.env.https_proxy);
const { Client, GatewayIntentBits, Events, PermissionFlagsBits, ChannelType } = await import('discord.js');
const { embed } = await import('./embed.js');
const { punishmentModal, actionPicker } = await import('./punishment-ui.js');
const { summonsModal } = await import('./summons-ui.js');
const { eligibleStaffRole, staffPicker } = await import('./staff-ui.js');
const client=new Client({rest:proxyAgent?{agent:proxyAgent}:{},intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers,GatewayIntentBits.GuildModeration]});
const values=(p:Punishment,username:string)=>({username,user:`<@${p.user_id}>`,role:`<@&${p.role_id}>`,moderator:`<@${p.moderator_id}>`,reason:p.reason,...punishmentTimes(p)});
async function send(guild:Guild,channelId:string|null,kind:string,v:Record<string,string>,mention?:string){if(!channelId) throw new Error('ยังไม่ได้ตั้งห้องแจ้งเตือน');const channel=await guild.channels.fetch(channelId);if(!channel?.isTextBased() || !('send' in channel))throw new Error('ไม่พบห้องแจ้งเตือน');await channel.send({embeds:[embed(kind,v)],allowedMentions:{parse:[],users:mention?[mention]:[]}});}
async function log(g:Guild,kind:string,v:Record<string,string>){try{await send(g,kind==='expired'?db.expiryChannel(g.id):db.config(g.id).log_channel,kind,v);}catch(e){console.error('Log failed:',e);return false;}return true;}
function staffChoices(g:Guild,mode:'add'|'remove'){const selected=db.staffRoles(g.id);return [...g.roles.cache.values()].filter(role=>mode==='add'?eligibleStaffRole(g.id,role.id,role.permissions.bitfield) && !selected.includes(role.id):selected.includes(role.id)).sort((a,b)=>b.position-a.position || a.id.localeCompare(b.id)).map(role=>({id:role.id,name:role.name}));}
function checkStaff(member:GuildMember){if(!hasStaffRole(db.staffRoles(member.guild.id),[...member.roles.cache.keys()],member.id===member.guild.ownerId))throw new Error('คุณไม่มียศทีมงานที่ได้รับอนุญาต กรุณาให้ผู้ดูแลใช้ /ตั้งยศทีมงาน');}
function checkTarget(actor:GuildMember,target:GuildMember){if(target.id===actor.guild.ownerId || (actor.id!==actor.guild.ownerId && actor.roles.highest.comparePositionTo(target.roles.highest)<=0))throw new Error('ไม่สามารถจัดการสมาชิกที่มียศเท่ากันหรือสูงกว่าได้');}
async function expire(){for(const p of db.due(Date.now())){try{const guild=await client.guilds.fetch(p.guild_id);let member:GuildMember|null;try{member=await guild.members.fetch(p.user_id);}catch(e:unknown){if((e as {code?:number}).code===10007) member=null;else throw e;}const stillActive=db.active(p.guild_id,p.user_id,Date.now()).some(x=>x.role_id===p.role_id);if(member && !stillActive && member.roles.cache.has(p.role_id))await member.roles.remove(p.role_id,'โทษหมดเวลา');db.finish(p.id);await log(guild,'expired',values(p,await accountUsername(member?.user ?? null,p.user_id,id=>client.users.fetch(id))));}catch(e){console.error(`Expiry failed for ${p.id}:`,e);}}}
async function expireBans(){for(const p of db.dueBans(Date.now())){try{const guild=await client.guilds.fetch(p.guild_id);let ban;try{ban=await guild.bans.fetch(p.user_id);}catch(e:unknown){if((e as {code?:number}).code===10026){db.finishTimedBan(p.id,'changed');continue;}throw e;}if(!banMatches(ban.reason ?? null,p.id)){db.finishTimedBan(p.id,'changed');console.error(`Timed ban ${p.id} changed; automatic unban skipped`);continue;}await guild.members.unban(p.user_id,'แบนชั่วคราวหมดเวลา');db.finishTimedBan(p.id,'finished');await log(guild,'expired',{user:`<@${p.user_id}>`,username:ban.user.username,role:'แบน',moderator:`<@${p.moderator_id}>`,reason:p.reason,started:time(p.created_at),expires:time(p.expires_at)});}catch(e){console.error(`Timed ban expiry failed for ${p.id}:`,e);}}}
let expiring=false;async function runExpiry(){if(expiring)return;expiring=true;try{await expire();await expireBans();}finally{expiring=false;}}
let deliveringAudits=false;
async function deliverAudits(){if(deliveringAudits)return;deliveringAudits=true;try{for(const p of db.pendingAudits()){try{const guild=await client.guilds.fetch(p.guild_id);const username=await accountUsername(null,p.user_id,id=>client.users.fetch(id));const sent=await log(guild,'manual_moderation',{user:`<@${p.user_id}>`,username,moderator:p.moderator_id?`<@${p.moderator_id}>`:'ไม่ทราบผู้ดำเนินการ',reason:p.reason,action:p.kind,started:time(p.created_at),expires:p.expires_at===null?'ไม่มี':time(p.expires_at)});if(sent)db.finishAudit(p.id);}catch(e){console.error(`Audit delivery failed for ${p.id}:`,e);}}}finally{deliveringAudits=false;}}
client.on(Events.GuildAuditLogEntryCreate,async (entry,guild)=>{try{if(entry.executorId===client.user?.id || !entry.targetId)return;const info=classifyAudit(entry.action,entry.changes,entry.createdTimestamp);if(!info)return;if(db.recordAudit(entry.id,guild.id,entry.targetId,info.kind,entry.executorId ?? '',entry.reason ?? 'ไม่ได้ระบุเหตุผล',entry.createdTimestamp,info.expires))void deliverAudits();}catch(e){console.error('Audit event failed:',e);}});
client.once(Events.ClientReady,()=>{console.log('Bot connected');for(const guild of client.guilds.cache.values())if(!guild.members.me?.permissions.has(PermissionFlagsBits.ViewAuditLog))console.warn(`Missing View Audit Log permission in guild ${guild.id}`);void runExpiry();void deliverAudits();setInterval(()=>{void runExpiry();void deliverAudits();},30_000);});
client.on(Events.GuildMemberAdd,async member=>{for(const p of db.active(member.guild.id,member.id,Date.now())){let status='คืนยศสำเร็จ';try{await member.roles.add(p.role_id,'คืนยศโทษที่ยังมีผล');}catch(e){status='คืนยศไม่สำเร็จ: ตรวจสิทธิ์และลำดับยศ';console.error(status,e);}try{await send(member.guild,db.config(member.guild.id).log_channel,'rejoin',{...values(p,member.user.username),reason:`${p.reason}\n${status}`});}catch(e){console.error('Rejoin notification failed:',e);}}});
client.on(Events.InteractionCreate,async interaction=>{
 if (!interaction.inCachedGuild()) return;
 if((interaction.isStringSelectMenu()||interaction.isButton()) && interaction.customId.startsWith('staff:')){
  try {
   const [,operation,rawMode,actor,pageText]=interaction.customId.split(':');
   if((rawMode!=='add'&&rawMode!=='remove')||interaction.user.id!==actor||!interaction.memberPermissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator และใช้เมนูของตนเอง');
   const mode=rawMode;const g=interaction.guild;const options=staffChoices(g,mode);
   if(operation==='page'&&interaction.isButton()) {const page=Number(pageText);if(!Number.isInteger(page))throw new Error('หน้าที่เลือกไม่ถูกต้อง');await interaction.update(staffPicker(mode,actor,page,options));return;}
   if(operation==='select'&&interaction.isStringSelectMenu()) {const id=interaction.values[0];if(!options.some(role=>role.id===id))throw new Error('ยศนี้ไม่อยู่ในรายการที่อนุญาตแล้ว');if(mode==='add')db.addStaffRole(g.id,id);else db.removeStaffRole(g.id,id);await interaction.update({content:mode==='add'?'เพิ่มยศทีมงานแล้ว':'ลบยศทีมงานแล้ว',embeds:[],components:[],allowedMentions:{parse:[]}});return;}
   throw new Error('เมนูไม่ถูกต้อง');
  }catch(e){console.error('Staff menu failed:',e);if(!interaction.replied&&!interaction.deferred)await interaction.reply({content:`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`,ephemeral:true});}return;
 }
 if(interaction.isStringSelectMenu() && interaction.customId.startsWith('punish-action:')){
  try {
   const [,target,actor]=interaction.customId.split(':');
   if(interaction.user.id!==actor)throw new Error('ไม่มีสิทธิ์ใช้แบบฟอร์มนี้');checkStaff(interaction.member);
   const roles=db.config(interaction.guild.id).roles.flatMap(id=>{const role=interaction.guild.roles.cache.get(id);return role?[{id:role.id,name:role.name}]:[]});
   await interaction.showModal(punishmentModal(target,actor,interaction.values[0],roles));
  } catch(e){console.error('Form failed:',e);if(!interaction.replied && !interaction.deferred)await interaction.reply({content:`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`,ephemeral:true});}
  return;
 }
 if(interaction.isModalSubmit() && interaction.customId.startsWith('summons-submit:')) {
  await interaction.deferReply({ephemeral:true});
  try {
   const [,userId,actorId]=interaction.customId.split(':');if(interaction.user.id!==actorId)throw new Error('แบบฟอร์มนี้เป็นของผู้ใช้รายอื่น');
   const guild=interaction.guild;const actor=await guild.members.fetch({user:actorId,force:true});checkStaff(actor);
   if(!actor.permissions.has(PermissionFlagsBits.ModerateMembers))throw new Error('ไม่มีสิทธิ์จัดการสมาชิก');
   const reason=interaction.fields.getTextInputValue('details').trim();const deadline=interaction.fields.getTextInputValue('deadline').trim();const consequence=interaction.fields.getTextInputValue('consequence').trim();
   if(!reason||!deadline||!consequence)throw new Error('กรุณากรอกข้อมูลให้ครบ');
   const voice=interaction.fields.getSelectedChannels('voice',true,[ChannelType.GuildVoice,ChannelType.GuildStageVoice]).first();if(!voice)throw new Error('กรุณาเลือกห้องพูดคุย');const user=await client.users.fetch(userId);const channel=interaction.channel;
   if(!channel || !('send' in channel))throw new Error('ไม่สามารถส่งข้อความในห้องนี้');
   const v={user:`<@${userId}>`,username:user.username,moderator:`<@${actorId}>`,reason,voice:`<#${voice.id}>`,deadline,consequence};
   await channel.send({content:`<@${userId}>`,embeds:[embed('summons',v)],allowedMentions:{parse:[],users:[userId]}});
   db.event(guild.id,userId,'หมายเรียก',actorId,`${reason} | ห้อง: ${voice.id} | ภายใน: ${deadline} | บทลงโทษ: ${consequence}`);
   await interaction.editReply('ส่งหมายเรียกแล้ว');
  }catch(e){console.error('Summons failed:',e);await interaction.editReply(`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`);}
  return;
 }
 if (interaction.isModalSubmit() && interaction.customId.startsWith('punish-submit:')) {
  await interaction.deferReply({ephemeral:true});
  try {
   const [,userId,actorId,action]=interaction.customId.split(':');
   if(interaction.user.id!==actorId)throw new Error('แบบฟอร์มนี้เป็นของผู้ใช้รายอื่น');
   const roleId=action==='role' && interaction.fields.fields.has('role')?interaction.fields.getStringSelectValues('role')[0]:undefined;
   const reason=interaction.fields.getTextInputValue('reason').trim();if(!reason)throw new Error('กรุณาระบุเหตุผล');
   const mins=validatePunishment(action,action==='kick'?'':interaction.fields.getTextInputValue('duration'),roleId);
   const g=interaction.guild;const actor=await g.members.fetch({user:actorId,force:true});checkStaff(actor);
   const required=action==='role'?PermissionFlagsBits.ManageRoles:action==='timeout'?PermissionFlagsBits.ModerateMembers:action==='kick'?PermissionFlagsBits.KickMembers:PermissionFlagsBits.BanMembers;
   if(!actor.permissions.has(required))throw new Error('คุณไม่มีสิทธิ์สำหรับการลงโทษประเภทนี้');
   const target=await g.members.fetch(userId);checkTarget(actor,target);
   const now=Date.now();const ends=mins===null?null:now+mins*60000;
   let actionLabel:string;
   if(action==='role'){
    const role=roleId?await g.roles.fetch(roleId):null;if(!role || !db.config(g.id).roles.includes(role.id))throw new Error('ยศนี้ไม่ได้รับอนุญาตแล้ว');
    const me=await g.members.fetchMe();if(!me.permissions.has(PermissionFlagsBits.ManageRoles)||me.roles.highest.comparePositionTo(role)<=0 || (actor.id!==g.ownerId && actor.roles.highest.comparePositionTo(role)<=0))throw new Error('สิทธิ์หรือลำดับยศไม่เพียงพอ');
    await target.roles.add(role.id,reason);db.add(g.id,userId,role.id,actorId,reason,now,ends);actionLabel=`<@&${role.id}>`;
   } else if(action==='timeout'){
    if(!target.moderatable)throw new Error('บอทไม่มีสิทธิ์หมดเวลาผู้ใช้นี้');
    await target.timeout(mins!*60000,reason);db.event(g.id,userId,'หมดเวลา',actorId,reason,ends);actionLabel='หมดเวลา';
   } else if(action==='kick'){
    if(!target.kickable)throw new Error('บอทไม่มีสิทธิ์เตะสมาชิกนี้');
    await target.kick(reason);db.event(g.id,userId,'เตะ',actorId,reason);actionLabel='เตะ';
   } else {
    if(!target.bannable)throw new Error('บอทไม่มีสิทธิ์แบนสมาชิกนี้');
    if(ends===null) {await target.ban({reason});} else {const id=randomUUID();db.addTimedBan(id,g.id,userId,actorId,reason,now,ends);await target.ban({reason:`[timed-ban:${id}] ${reason.slice(0,400)}`});}db.event(g.id,userId,'แบน',actorId,reason,ends);actionLabel='แบน';
   }
   const v={user:`<@${userId}>`,username:target.user.username,role:actionLabel,moderator:`<@${actorId}>`,reason,started:time(now),expires:action==='kick'?'ไม่มี':time(ends)};
   const sent=await log(g,'punishment',v);await interaction.editReply(sent?'ลงโทษแล้ว':'ลงโทษแล้ว แต่ส่ง Log ไม่สำเร็จ');
  } catch(e) {console.error('Punishment failed:',e);await interaction.editReply(`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`);}
 }
});
client.on(Events.InteractionCreate,async interaction=>{if(!interaction.isChatInputCommand()||!interaction.inCachedGuild())return;const i:ChatInputCommandInteraction<'cached'>=interaction;
 if(i.commandName==='เรียก'){try{checkStaff(i.member);if(!i.memberPermissions.has(PermissionFlagsBits.ModerateMembers))throw new Error('ไม่มีสิทธิ์จัดการสมาชิก');const user=i.options.getUser('ผู้ใช้',true);await i.showModal(summonsModal(user.id,i.user.id));}catch(e){console.error('Summons form failed:',e);if(!i.replied&&!i.deferred)await i.reply({content:`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`,ephemeral:true});}return;}
 if(i.commandName==='ลงโทษ') {try {checkStaff(i.member);const user=i.options.getUser('ผู้ใช้',true);await i.reply({...actionPicker(user.id,i.user.id),ephemeral:true,allowedMentions:{parse:[]}});}catch(e){console.error('Form failed:',e);if(!i.replied && !i.deferred) await i.reply({content:`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`,ephemeral:true});}return;}
 await i.deferReply({ephemeral:true});try{const g=i.guild;const actor=await g.members.fetch(i.user.id);const config=db.config(g.id);const name=i.commandName;
 if(name==='ตั้งยศทีมงาน'||name==='ลบยศทีมงาน'){if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator');const mode=name==='ตั้งยศทีมงาน'?'add':'remove';await i.editReply({...staffPicker(mode,i.user.id,0,staffChoices(g,mode)),allowedMentions:{parse:[]}});return;}
 if(name==='ตั้งค่าห้องหมดโทษ'){if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator');db.configureExpiryChannel(g.id,i.options.getChannel('ห้อง',true).id);await i.editReply('ตั้งห้องแจ้งโทษหมดอายุแล้ว');return;}
 if(name==='ตั้งค่า'){if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator');db.setLogChannel(g.id,i.options.getChannel('ห้องล็อก',true).id);await i.editReply('ตั้งห้อง Log แล้ว');return;}
 if(name==='ตั้งยศลงโทษ'){if(!actor.permissions.has(PermissionFlagsBits.Administrator))throw new Error('ต้องมีสิทธิ์ Administrator');const role=i.options.getRole('ยศ',true);const me=await g.members.fetchMe();if(role.id===g.id || role.managed || !me.permissions.has(PermissionFlagsBits.ManageRoles) || me.roles.highest.comparePositionTo(role)<=0)throw new Error('ยศไม่สามารถจัดการได้: ตรวจสิทธิ์และลำดับยศบอท');if(!config.roles.includes(role.id) && config.roles.length>=25)throw new Error('เพิ่มได้สูงสุด 25 ยศ');db.addPunishmentRole(g.id,role.id);await i.editReply('เพิ่มยศลงโทษแล้ว');return;}
 checkStaff(actor);
 if(name==='ประวัติ'){if(!actor.permissions.has(PermissionFlagsBits.ModerateMembers))throw new Error('ไม่มีสิทธิ์');const id=i.options.getString('ไอดี',true);if(!/^\d{17,20}$/.test(id))throw new Error('Discord user ID ไม่ถูกต้อง');const h=db.history(g.id,id);await i.editReply(h.length?h.map(x=>`${x.kind} | ${time(x.created_at)} | ${x.reason.slice(0,200)}${x.expires_at ? ` | หมด ${time(x.expires_at)}` : ''}`).join('\n').slice(0,1900):'ไม่พบประวัติ');return;}
 const user=i.options.getUser('ผู้ใช้',true);const reason=i.options.getString('เหตุผล',true);const v={username:user.username,user:`<@${user.id}>`,moderator:`<@${i.user.id}>`,reason,role:'',started:time(Date.now()),expires:'ถาวร'};

 const permission=name==='เตะ'?PermissionFlagsBits.KickMembers:PermissionFlagsBits.BanMembers;if(!actor.permissions.has(permission))throw new Error('ไม่มีสิทธิ์');const target=await g.members.fetch(user.id);checkTarget(actor,target);

 if(name==='เตะ'){if(!target.kickable)throw new Error('บอทไม่มีสิทธิ์เตะสมาชิกนี้');await target.kick(reason);}else if(name==='แบน'){if(!target.bannable)throw new Error('บอทไม่มีสิทธิ์แบนสมาชิกนี้');await target.ban({reason});}else throw new Error('คำสั่งไม่รู้จัก');db.event(g.id,user.id,name,i.user.id,reason);v.role=name;v.expires=name==='เตะ'?'ไม่มี':'ถาวร';const sent=await log(g,'punishment',v);await i.editReply(sent?`${name}แล้ว`:`${name}แล้ว แต่ส่ง Log ไม่สำเร็จ`);
 }catch(e){console.error('Command failed:',e);await i.editReply(`เกิดข้อผิดพลาด: ${e instanceof Error?e.message:'ไม่ทราบสาเหตุ'}`);}});
await client.login(token);
