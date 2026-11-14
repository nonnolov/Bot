import {OverwriteType,PermissionFlagsBits,type OverwriteData} from 'discord.js';
import type {SQL} from './postgres-store.js';
import {applicationPositions,type ApplicationPosition} from './staff-application-ui.js';
export function applicationTopic(user:string,position:ApplicationPosition,state:'open'|'closed'){if(!/^\d{17,20}$/.test(user)||!applicationPositions.includes(position))throw new Error('ข้อมูลใบสมัครไม่ถูกต้อง');return `staff-application:v1:${user}:${position}:${state}`;}
export function parseApplicationTopic(topic:string|null|undefined):{user:string;position:ApplicationPosition;state:'open'|'closed'}|null{const m=/^staff-application:v1:(\d{17,20}):(ADMIN|PR|Developer):(open|closed)$/.exec(topic??'');return m?{user:m[1],position:m[2] as ApplicationPosition,state:m[3] as 'open'|'closed'}:null;}
export function isOpenApplication(topic:string|null|undefined,user:string,position:ApplicationPosition):boolean{const meta=parseApplicationTopic(topic);return meta?.user===user&&meta.position===position&&meta.state==='open';}
export function canCloseApplication(isAdministrator:boolean,roles:readonly string[],staffRole:string):boolean{return isAdministrator||roles.includes(staffRole);}
export function privateApplicationOverwrites(guild:string,applicant:string,staffRole:string,bot:string):OverwriteData[]{
 const member=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory];
 return [{id:guild,type:OverwriteType.Role,deny:[PermissionFlagsBits.ViewChannel]},{id:applicant,type:OverwriteType.Member,allow:member},{id:staffRole,type:OverwriteType.Role,allow:member},{id:bot,type:OverwriteType.Member,allow:[...member,PermissionFlagsBits.EmbedLinks,PermissionFlagsBits.ManageChannels]}];
}
export class StaffApplicationStore{
 constructor(private transaction:<T>(fn:(sql:SQL)=>Promise<T>)=>Promise<T>){}
 async settings(guild:string){return this.transaction(async sql=>{const r=await sql.query('SELECT panel_channel,category_id,staff_role,panel_message,archive_category FROM bot_private.staff_application_settings WHERE guild_id=$1',[guild]);if(!r.rows.length)return null;const x=r.rows[0];return {panel:String(x.panel_channel),category:String(x.category_id),role:String(x.staff_role),message:String(x.panel_message),archive:x.archive_category===null?null:String(x.archive_category)};});}
 async configure(guild:string,panel:string,category:string,role:string,message:string,archive:string|null){await this.transaction(async sql=>{await sql.query('INSERT INTO bot_private.staff_application_settings(guild_id,panel_channel,category_id,staff_role,panel_message,archive_category) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(guild_id) DO UPDATE SET panel_channel=excluded.panel_channel,category_id=excluded.category_id,staff_role=excluded.staff_role,panel_message=excluded.panel_message,archive_category=excluded.archive_category',[guild,panel,category,role,message,archive]);});}
}
