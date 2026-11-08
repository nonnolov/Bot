import {ActionRowBuilder,ButtonBuilder,ButtonStyle,RoleSelectMenuBuilder} from 'discord.js';
import type {GachaConfig} from './gacha-store.js';
export type BulkPlan={roles:string[];moves:{id:string;from:string}[];locations:{id:string;tiers:string[]}[]};
export function planBulkRoles(config:GachaConfig,tierName:string,roles:string[]):BulkPlan {
 const target=config.tiers.find(t=>t.id===tierName);if(!target)throw new Error('ไม่พบ Tier ที่เลือก');
 const unique=[...new Set(roles)];if(!unique.length||unique.length>20)throw new Error('เลือกได้ 1 ถึง 20 ยศต่อครั้ง');
 const locations=unique.map(id=>({id,tiers:config.tiers.filter(t=>t.roles.includes(id)).map(t=>t.id).sort()}));
 const moves=locations.flatMap(({id,tiers})=>tiers.filter(from=>from!==tierName).map(from=>({id,from})));
 const count=new Set([...target.roles,...unique]).size;if(count>20)throw new Error('Tier ละไม่เกิน 20 ยศ');
 const total=config.tiers.reduce((n,t)=>n+t.roles.filter(id=>!unique.includes(id)).length,0)+unique.length;
 if(total>100)throw new Error('ตู้กาชารองรับสูงสุด 100 ยศ');return {roles:unique,moves,locations};
}
export function applyBulkRoles(config:GachaConfig,tierName:string,plan:BulkPlan):GachaConfig {
 const current=planBulkRoles(config,tierName,plan.roles);
 if(JSON.stringify(current.locations)!==JSON.stringify(plan.locations))throw new Error('รายการยศเปลี่ยนไป กรุณาเลือกและยืนยันใหม่');
 return {...config,tiers:config.tiers.map(t=>({...t,roles:t.id===tierName?[...new Set([...t.roles,...plan.roles])]:t.roles.filter(id=>!plan.roles.includes(id))}))};
}
export function bulkRolePicker(id:string,tier:string){
 return {content:`เลือกยศที่จะเพิ่มใน Tier **${tier}** ได้สูงสุด 20 ยศต่อครั้ง`,components:[new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(new RoleSelectMenuBuilder().setCustomId(`gacha-bulk:select:${id}`).setPlaceholder('เลือกยศที่ต้องการเพิ่ม').setMinValues(1).setMaxValues(20))],allowedMentions:{parse:[] as []}};
}
export function bulkRoleConfirmation(id:string,tier:string,plan:BulkPlan){
 const moves=plan.moves.length?`\n\n⚠️ ยศที่จะย้ายจาก Tier อื่น:\n${plan.moves.map(m=>`<@&${m.id}> จาก **${m.from}**`).join('\n')}`:'';
 return {content:`เพิ่มใน Tier **${tier}**:\n${plan.roles.map(r=>`<@&${r}>`).join('\n')}${moves}\n\nตรวจสอบแล้วกดยืนยัน`,components:[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`gacha-bulk:confirm:${id}`).setLabel('ยืนยัน').setStyle(ButtonStyle.Success),new ButtonBuilder().setCustomId(`gacha-bulk:cancel:${id}`).setLabel('ยกเลิก').setStyle(ButtonStyle.Secondary))],allowedMentions:{parse:[] as []}};
}
