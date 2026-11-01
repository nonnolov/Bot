import {ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionFlagsBits, StringSelectMenuBuilder} from 'discord.js';
export function eligibleStaffRole(guild:string,id:string,permissions:bigint):boolean {
 const mask=PermissionFlagsBits.Administrator|PermissionFlagsBits.ManageRoles|PermissionFlagsBits.ModerateMembers|PermissionFlagsBits.KickMembers|PermissionFlagsBits.BanMembers;
 return id!==guild && (permissions & mask)!==0n;
}
export function staffPicker(mode:'add'|'remove',actor:string,page:number,roles:{id:string;name:string}[]){
 if(!roles.length)throw new Error(mode==='add'?'ไม่พบยศที่มีสิทธิ์จัดการสมาชิกหรือยศ':'ยังไม่มียศทีมงานที่ตั้งค่าไว้');
 const pages=Math.ceil(roles.length/25);const current=Math.max(0,Math.min(page,pages-1));
 const select=new StringSelectMenuBuilder().setCustomId(`staff:select:${mode}:${actor}`).setPlaceholder(mode==='add'?'เลือกยศทีมงานที่ต้องการเพิ่ม':'เลือกยศทีมงานที่ต้องการลบ').addOptions(roles.slice(current*25,current*25+25).map(r=>({label:r.name.slice(0,100),value:r.id})));
 const rows:(ActionRowBuilder<StringSelectMenuBuilder>|ActionRowBuilder<ButtonBuilder>)[]=[new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)];
 if(pages>1)rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`staff:page:${mode}:${actor}:${current-1}`).setLabel('ก่อนหน้า').setStyle(ButtonStyle.Secondary).setDisabled(current===0),new ButtonBuilder().setCustomId(`staff:page:${mode}:${actor}:${current+1}`).setLabel('ถัดไป').setStyle(ButtonStyle.Secondary).setDisabled(current===pages-1)));
 return {embeds:[new EmbedBuilder().setTitle(mode==='add'?'เพิ่มยศทีมงาน':'ลบยศทีมงาน').setDescription(`เลือกยศ · หน้า ${current+1}/${pages}`).setColor(0xff0000)],components:rows};
}
