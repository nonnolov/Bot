import {ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,LabelBuilder,ModalBuilder,TextInputBuilder,TextInputStyle} from 'discord.js';

export function messagePanel(destination:string,log:string){
 return {embeds:[new EmbedBuilder().setTitle('ฝากบอก').setDescription('กดปุ่มด้านล่างเพื่อฝากข้อความ')],components:[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`message-open:${destination}:${log}`).setLabel('ฝากบอก').setStyle(ButtonStyle.Primary))],allowedMentions:{parse:[] as []}};
}
export function messageModal(destination:string,log:string){
 return new ModalBuilder().setCustomId(`message-submit:${destination}:${log}`).setTitle('ฝากบอก').addLabelComponents(
  new LabelBuilder().setLabel('ข้อความ').setTextInputComponent(new TextInputBuilder().setCustomId('message').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1500)),
  new LabelBuilder().setLabel('นามแฝง (ไม่บังคับ)').setTextInputComponent(new TextInputBuilder().setCustomId('alias').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(80))
 );
}
export function publicMessage(message:string,alias:string,reference:string){
 return {embeds:[new EmbedBuilder().setTitle('ข้อความฝากบอก').setDescription(message).addFields({name:'จาก',value:alias || 'ไม่ระบุนามแฝง'}).setFooter({text:`รหัส ${reference}`})],allowedMentions:{parse:[] as []}};
}
export async function deliverMessage(log:()=>Promise<void>,publish:()=>Promise<string>,link:(url:string)=>Promise<void>){
 await log();const url=await publish();await link(url);
}
