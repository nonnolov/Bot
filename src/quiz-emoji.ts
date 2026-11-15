import type {Guild} from 'discord.js';
/** Resolve the current usable emoji, including replacements with a new Discord ID. */
export function quizPointEmoji(guild:Guild,canUseExternal:boolean):string{
 const cache=guild.client?.emojis?.cache;if(!cache)return '🏆';
 const candidates=[...cache.values()].filter(e=>e.id==='1223563908409720884'||e.name==='uang').sort((a,b)=>Number(b.guild.id===guild.id)-Number(a.guild.id===guild.id));
 const emoji=candidates.find(e=>e.available!==false&&(e.guild.id===guild.id||canUseExternal)&&(!e.roles.cache.size||[...e.roles.cache.keys()].some(id=>e.guild.members.me?.roles.cache.has(id))));
 return emoji?.toString()??'🏆';
}
