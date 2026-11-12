import {MessageFlags,type EmbedBuilder} from 'discord.js';
export function privatePanelResult(embed:EmbedBuilder){return {embeds:[embed],flags:MessageFlags.Ephemeral as const,allowedMentions:{parse:[] as []}};}
export function validateResultChannels(panel:string,history:string){if(panel===history)throw new Error('กรุณาให้ผู้ดูแลตั้งห้องผลสุ่มแยกจากห้องตู้กาชา เพื่อให้ผลในห้องตู้เป็นส่วนตัว');}
export async function publishPanelResult(panelChannel:string,resultChannel:string,send:()=>Promise<unknown>):Promise<boolean>{
 if(panelChannel===resultChannel)return true;
 try{await send();return true;}catch(error){console.error('Gacha panel result delivery failed:',error);return false;}
}
