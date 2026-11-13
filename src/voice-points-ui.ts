import {EmbedBuilder} from 'discord.js';
import {formatPoints} from './voice-points-store.js';

export function formatVoiceDuration(ms:bigint):string{
 const total=ms/1000n,hours=total/3600n,minutes=total%3600n/60n,seconds=total%60n;
 return [hours?`${hours} ชั่วโมง`:'',minutes?`${minutes} นาที`:'',seconds?`${seconds} วินาที`:''].filter(Boolean).join(' ')||'0 วินาที';
}
export function voicePointsEmbed(data:{userId:string;username:string;avatar:string;channelId:string|null;sessionMs:number|null;totalMs:bigint;points:bigint;tokens:bigint;rateMilli:number;event?:{multiplier:number;mediaMultiplier:number;endsAt:number}|null;pointEmoji?:string;tokenEmoji?:string}){
 const point=data.pointEmoji??'<:uang:1223563908409720884>',token=data.tokenEmoji??'<:mora_currency:1223564487248842772>';
 const status=data.channelId?`กำลังอยู่ในห้อง <#${data.channelId}>\n${data.sessionMs===null?'⏱️ กำลังรอเริ่มนับเวลา':`⏱️ เป็นเวลา **${formatVoiceDuration(BigInt(data.sessionMs))}**`}`:'ไม่ได้อยู่ในห้องเสียง';
 const event=data.event?`\n\n🎉 **อีเวนต์ ×${data.event.multiplier}**\n🎥 กล้องหรือแชร์หน้าจอ ×${data.event.mediaMultiplier}\n⏰ สิ้นสุด <t:${Math.floor(data.event.endsAt/1000)}:R>`:'';
 return new EmbedBuilder().setColor(5763719).setAuthor({name:`สมุดบัญชีของ ${data.username}`,iconURL:data.avatar}).setThumbnail(data.avatar)
  .setDescription(`╭─ ✨ **สมุดบัญชีของ <@${data.userId}>**\n│ ลงห้องพูดคุยเพื่อสะสมแต้มปันสุขด้วยกันเถอะ! ${point}\n╰──────────────────────────\n\n🎙️ **สถานะตอนนี้**\n${status}\n───────────────────────────${event}`)
  .addFields({name:`${point} แต้มปันสุข`,value:`**${formatPoints(data.points)}** แต้ม ${point}`,inline:true},{name:`${token} เหรียญปันสุข`,value:`**${data.tokens}** เหรียญ ${token}`,inline:true},{name:`⌛ เวลาที่เปลี่ยนเป็นแต้มแล้ว ${point}`,value:`⏱️ **${formatVoiceDuration(data.totalMs)}**`})
  .setFooter({text:`🌱 อัตราสะสมแต้มปันสุข • ${Number((data.rateMilli/1000).toFixed(7))} แต้ม / ชั่วโมง`});
}
