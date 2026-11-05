import {ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,LabelBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,UserSelectMenuBuilder} from 'discord.js';

export function validateMessageRecipient(recipient:{bot:boolean}|undefined){
 if(recipient?.bot)throw new Error('ไม่สามารถฝากบอกถึงบอทได้ กรุณาเลือกสมาชิก');
}
export function messagePanel(destination:string,log:string){
 return {embeds:[new EmbedBuilder().setDescription('💌 **กล่องจดหมายฝากบอก**\nมีข้อความอยากส่งถึงใครสักคนไหม?\n──────────────────\n✍️ เขียนข้อความและนามแฝงของคุณ\n💖 เลือกผู้รับที่ต้องการฝากบอกได้\n\nกดปุ่มด้านล่างเพื่อเขียนจดหมาย').setColor(0xff8fab).setImage('attachment://message-board-banner.png')],files:[{attachment:'assets/message-board-banner.png',name:'message-board-banner.png'}],components:[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`message-open:${destination}:${log}`).setLabel('ฝากบอก').setStyle(ButtonStyle.Primary))],allowedMentions:{parse:[] as []}};
}
export function messageModal(destination:string,log:string){
 return new ModalBuilder().setCustomId(`message-submit:${destination}:${log}`).setTitle('ฝากบอก').addLabelComponents(
  new LabelBuilder().setLabel('ข้อความ').setTextInputComponent(new TextInputBuilder().setCustomId('message').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1500)),
  new LabelBuilder().setLabel('นามแฝง (ไม่บังคับ)').setTextInputComponent(new TextInputBuilder().setCustomId('alias').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(80)),
  new LabelBuilder().setLabel('ถึงใคร (ไม่บังคับ)').setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId('recipient').setRequired(false).setMaxValues(1))
 );
}
export function publicMessage(message:string,alias:string,_reference:string,recipient?:string,avatar?:string){
 const embed=new EmbedBuilder().setAuthor({name:'มีจดหมายมาถึงคุณ',iconURL:'https://cdn3.emoji.gg/emojis/41672-lovemail.gif'}).setDescription(`${message}\n\n**───────────────────────**\n✍️ **จาก:** ${alias || 'ไม่ระบุนามแฝง'}`).setColor(0xff8fab).setImage('https://cdn3.emoji.gg/emojis/41672-lovemail.gif');
 if(recipient && avatar)embed.setThumbnail(avatar);
 return {content:recipient?`จดหมายฝากบอกถึง **<@${recipient}>**`:'จดหมายฝากบอก',embeds:[embed],allowedMentions:recipient?{parse:[] as [],users:[recipient]}:{parse:[] as []}};
}
export async function deliverMessage(log:()=>Promise<void>,publish:()=>Promise<string>,link:(url:string)=>Promise<void>){
 await log();const url=await publish();await link(url);
}
