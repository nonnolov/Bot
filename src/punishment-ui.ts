import { ActionRowBuilder, EmbedBuilder, LabelBuilder, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
export function actionPicker(target:string,actor:string,context=""){
 const action=new StringSelectMenuBuilder().setCustomId(`punish-action:${target}:${actor}:${context}`).setPlaceholder('เลือกประเภทการลงโทษ').addOptions([{label:'ยศลงโทษ',value:'role'},{label:'หมดเวลาผู้ใช้',value:'timeout'},{label:'เตะ',value:'kick'},{label:'แบน',value:'ban'}]);
 return {embeds:[new EmbedBuilder().setTitle('เลือกประเภทการลงโทษ').setDescription(`สมาชิก: <@${target}>`).setColor(0xff0000)],components:[new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(action)]};
}
export function punishmentModal(target:string,actor:string,action:string,roles:{id:string;name:string}[]){
 if(!['role','timeout','kick','ban'].includes(action))throw new Error('ประเภทการลงโทษไม่ถูกต้อง');
 const modal=new ModalBuilder().setCustomId(`punish-submit:${target}:${actor}:${action}`).setTitle('รายละเอียดการลงโทษ');
 if(action==='role'){
  if(!roles.length)throw new Error('ยังไม่ได้ตั้งค่ายศลงโทษ กรุณาใช้ /ตั้งยศลงโทษ');
  if(roles.length>25)throw new Error('มียศลงโทษมากกว่า 25 ยศ กรุณาลดจำนวนยศก่อน');
  const selection=new StringSelectMenuBuilder().setCustomId('role').setPlaceholder('เลือกยศลงโทษ').setRequired(true).addOptions(roles.map(r=>({label:r.name.slice(0,100),value:r.id})));
  modal.addLabelComponents(new LabelBuilder().setLabel('ยศลงโทษ').setStringSelectMenuComponent(selection));
 }
 modal.addLabelComponents(new LabelBuilder().setLabel('เหตุผล').setTextInputComponent(new TextInputBuilder().setCustomId('reason').setStyle(TextInputStyle.Paragraph).setMaxLength(500).setRequired(true)));
 if(action!=='kick') modal.addLabelComponents(new LabelBuilder().setLabel('ระยะเวลา').setDescription(action==='role'?'เว้นว่างไว้หากต้องการลงโทษถาวร':action==='timeout'?'ต้องระบุเวลา สูงสุด 28 วัน':'ระบุเวลาแบน หรือเว้นว่างไว้สำหรับแบนถาวร').setTextInputComponent(new TextInputBuilder().setCustomId('duration').setPlaceholder('เช่น 30m, 2h, 7d หรือจำนวนเป็นนาที').setStyle(TextInputStyle.Short).setMaxLength(12).setRequired(false)));
 return modal;
}
