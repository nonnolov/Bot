import { REST } from 'discord.js';
import { commands } from './commands.js';
import { configureProxy } from './proxy.js';
import { registerGuildCommands } from './auto-register.js';
const token=process.env.DISCORD_TOKEN;const app=process.env.DISCORD_APP_ID ?? '1566438056070746202';const guild=process.env.DISCORD_GUILD_ID;
if(!token || !guild)throw new Error('Set DISCORD_TOKEN and DISCORD_GUILD_ID before registering');
const agent=configureProxy(process.env.HTTPS_PROXY ?? process.env.https_proxy);const rest=new REST({version:'10',...(agent?{agent}:{})}).setToken(token);
await registerGuildCommands(rest,app,guild,commands.map(c=>c.toJSON()));
console.log('Commands registered');
