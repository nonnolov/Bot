import { readFileSync } from 'node:fs';
import { EmbedBuilder, type APIEmbed } from 'discord.js';
export function render<T>(template:T, values:Record<string,string>):T {const walk=(v:unknown):unknown=>typeof v==='string'?v.replace(/\{(\w+)\}/g,(s,k:string)=>values[k]??s):Array.isArray(v)?v.map(walk):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x)])):v;return walk(template) as T;}
export function embed(kind:string, values:Record<string,string>):EmbedBuilder {const templates=JSON.parse(readFileSync(process.env.EMBED_FILE ?? 'embeds.json','utf8')) as Record<string,APIEmbed>;if(!templates[kind]) throw new Error(`Missing embed template: ${kind}`);return new EmbedBuilder(render(templates[kind],values));}
