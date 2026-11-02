import { REST, Routes } from 'discord.js';
import { commands } from './commands.js';
import { configureProxy } from './proxy.js';
import { planRegistration } from './register-plan.js';
const token=process.env.DISCORD_TOKEN;const app=process.env.DISCORD_APP_ID ?? '1566438056070746202';const guild=process.env.DISCORD_GUILD_ID;
if(!token || !guild)throw new Error('Set DISCORD_TOKEN and DISCORD_GUILD_ID before registering');
const agent=configureProxy(process.env.HTTPS_PROXY ?? process.env.https_proxy);const rest=new REST({version:'10',...(agent?{agent}:{})}).setToken(token);
const path=Routes.applicationGuildCommands(app,guild);const existing=await rest.get(path) as {id:string;name:string;type?:number}[];const desired=commands.map(c=>c.toJSON());
for(const item of planRegistration(existing,desired)){const body=desired.find(c=>c.name===item.name)!;if(item.id)await rest.patch(Routes.applicationGuildCommand(app,guild,item.id),{body});else await rest.post(path,{body});console.log(`Registered ${item.name}`);}
