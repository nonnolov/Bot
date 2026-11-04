import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,ChannelType,LabelBuilder,ModalBuilder,TextInputBuilder,TextInputStyle} from 'discord.js';
export function summonsModal(target:string,actor:string){
 return new ModalBuilder().setCustomId(`summons-submit:${target}:${actor}`).setTitle('รายละเอียดหมายเรียก').addLabelComponents(
  new LabelBuilder().setLabel('รายละเอียดหมายเรียก').setDescription('ระบุเหตุผลและรายละเอียดหมายเรียก').setTextInputComponent(new TextInputBuilder().setCustomId('details').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(800)),
  new LabelBuilder().setLabel('ห้องพูดคุย').setChannelSelectMenuComponent(new ChannelSelectMenuBuilder().setCustomId('voice').setPlaceholder('เลือกห้องพูดคุย').addChannelTypes(ChannelType.GuildVoice,ChannelType.GuildStageVoice).setRequired(true)),
  new LabelBuilder().setLabel('ภายในเวลา').setDescription('เช่น ภายใน 10 นาที หรือระบุวันและเวลา').setTextInputComponent(new TextInputBuilder().setCustomId('deadline').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(150)),
  new LabelBuilder().setLabel('หากไม่มาตามกำหนด').setDescription('ระบุบทลงโทษหากไม่มาตามหมายเรียก').setTextInputComponent(new TextInputBuilder().setCustomId('consequence').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(200))
 );
}

export function summonsButton(target:string,actor:string){return {content:'กดปุ่มเพื่อกรอกรายละเอียดหมายเรียก',components:[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`summons-open:${target}:${actor}`).setLabel('กรอกหมายเรียก').setStyle(ButtonStyle.Primary))]};}
