import type {SQL} from './postgres-store.js';
import {drawGacha,type GachaTier} from './gacha-draw.js';
import {assertFreshInteraction} from './gacha-interaction-id.js';
export class GachaExpectedError extends Error{}

export type GachaConfig={price:number;limit:number;minimumRank:number;guaranteeTier?:string;guaranteeTiers?:string[];tiers:GachaTier[];panelChannel?:string;panelMessage?:string;panelPending?:boolean;resultChannel?:string;listChannel?:string;listMessage?:string;listPending?:boolean;initialRateApplied?:boolean};
export type GachaDraw={tierId:string;roleId:string;guaranteed:boolean;misses:number;rate:number;price:number;limit:number;previousMisses:number;resultChannel:string};
export class GachaStore{
 constructor(private transaction:<T>(fn:(sql:SQL)=>Promise<T>)=>Promise<T>){}
 async settings(guild:string):Promise<GachaConfig>{return this.transaction(async sql=>{const result=await sql.query('SELECT config FROM bot_private.gacha_settings WHERE guild_id=$1',[guild]);return result.rows.length?JSON.parse(result.rows[0].config) as GachaConfig:{price:5,limit:5,minimumRank:2,tiers:[]};});}
 async updateSettings(guild:string,update:(value:GachaConfig)=>GachaConfig):Promise<GachaConfig>{return this.transaction(async sql=>{await sql.query('INSERT INTO bot_private.gacha_settings(guild_id,config) VALUES($1,$2) ON CONFLICT DO NOTHING',[guild,JSON.stringify({price:5,limit:5,minimumRank:2,tiers:[]})]);const result=await sql.query('SELECT config FROM bot_private.gacha_settings WHERE guild_id=$1 FOR UPDATE',[guild]);const updated=update(JSON.parse(result.rows[0].config) as GachaConfig);await sql.query('UPDATE bot_private.gacha_settings SET config=$2 WHERE guild_id=$1',[guild,JSON.stringify(updated)]);return updated;});}
 async reserve(id:string,guild:string,user:string,random:()=>number,holders?:Record<string,string[]>):Promise<GachaDraw>{
  assertFreshInteraction(id);
  if(!id||!guild||!user)throw new Error('ข้อมูลการสุ่มไม่ถูกต้อง');
  return this.transaction(async sql=>{
   const row=await sql.query('SELECT config FROM bot_private.gacha_settings WHERE guild_id=$1 FOR UPDATE',[guild]);if(!row.rows.length)throw new GachaExpectedError('ยังไม่ได้ตั้งค่ากาชา');
   const account=await sql.query('SELECT tokens FROM bot_private.voice_accounts WHERE guild_id=$1 AND user_id=$2 FOR UPDATE',[guild,user]);
   if(!account.rows.length)throw new GachaExpectedError('เหรียญไม่เพียงพอ');
   const prior=await sql.query('SELECT guild_id,user_id,data FROM bot_private.gacha_draws WHERE id=$1',[id]);
   if(prior.rows.length){if(prior.rows[0].guild_id!==guild||prior.rows[0].user_id!==user)throw new Error('รหัสการสุ่มไม่ตรงกัน');return JSON.parse(prior.rows[0].data) as GachaDraw;}
   const pending=await sql.query("SELECT id FROM bot_private.gacha_draws WHERE guild_id=$1 AND user_id=$2 AND status IN ('pending','executing','review') LIMIT 1",[guild,user]);
   if(pending.rows.length)throw new GachaExpectedError('มีรายการสุ่มค้างตรวจสอบ กรุณาติดต่อผู้ดูแล');
   const config=JSON.parse(row.rows[0].config) as GachaConfig;if(!Number.isSafeInteger(config.price)||config.price<1||config.price>1000000000||!Array.isArray(config.tiers)||(config.guaranteeTiers===undefined&&(!config.guaranteeTier||!config.tiers.some(t=>t.id===config.guaranteeTier&&t.rank===config.minimumRank)))||!config.resultChannel)throw new GachaExpectedError('กรุณาตั้ง Tier การันตีและห้องผลสุ่มก่อนใช้งาน');
   if(config.guaranteeTiers!==undefined&&(!Array.isArray(config.guaranteeTiers)||config.guaranteeTiers.length===0||new Set(config.guaranteeTiers).size!==config.guaranteeTiers.length||config.guaranteeTiers.some(id=>typeof id!=='string'||!config.tiers.some(t=>t.id===id))||!config.tiers.some(t=>config.guaranteeTiers!.includes(t.id)&&t.weight>0)))throw new GachaExpectedError('กรุณาตั้ง Tier การันตีที่มีอยู่และมีโอกาสสุ่มมากกว่า 0');
   const guaranteeSet=config.guaranteeTiers===undefined?undefined:new Set(config.guaranteeTiers);
   const capped=config.tiers.filter(t=>(t.maxMembers??0)>0),full=new Set<string>();
   if(capped.length){
    if(!holders||capped.some(t=>!Object.hasOwn(holders,t.id)||!Array.isArray(holders[t.id])||holders[t.id].some(user=>typeof user!=='string'||!user)))throw new GachaExpectedError('ไม่สามารถตรวจสอบจำนวนสมาชิก Tier ได้ กรุณาลองใหม่');
    const reservations=(await sql.query("SELECT user_id,data FROM bot_private.gacha_draws WHERE guild_id=$1 AND status IN ('pending','executing','review')",[guild])).rows;
    for(const tier of capped){const users=new Set(holders[tier.id]);for(const reservation of reservations){const draw=JSON.parse(reservation.data) as GachaDraw;if(draw.tierId===tier.id)users.add(String(reservation.user_id));}if(users.size>=tier.maxMembers!)full.add(tier.id);}
   }
   if(BigInt(account.rows[0].tokens)<BigInt(config.price))throw new GachaExpectedError('เหรียญไม่เพียงพอ');
   await sql.query('INSERT INTO bot_private.gacha_pity(guild_id,user_id,misses) VALUES($1,$2,0) ON CONFLICT DO NOTHING',[guild,user]);
   const pity=await sql.query('SELECT misses FROM bot_private.gacha_pity WHERE guild_id=$1 AND user_id=$2 FOR UPDATE',[guild,user]);
   const previousMisses=Number(pity.rows[0].misses);let selected:ReturnType<typeof drawGacha>;try{selected=drawGacha(config.tiers,previousMisses,config.limit,config.minimumRank,random,full,guaranteeSet);}catch(error){if(error instanceof Error&&error.message==='ไม่มี Tier ที่ยังมีที่ว่างสำหรับการสุ่มนี้')throw new GachaExpectedError(error.message);if(error instanceof Error&&error.message==='การตั้งค่า Tier หรือการันตีไม่ถูกต้อง')throw new GachaExpectedError('การตั้งค่า Tier หรือการันตีไม่ถูกต้อง กรุณาแจ้งผู้ดูแล');throw error;}const result={...selected,price:config.price,limit:config.limit,previousMisses,resultChannel:config.resultChannel};
   await sql.query('UPDATE bot_private.voice_accounts SET tokens=tokens-$3 WHERE guild_id=$1 AND user_id=$2',[guild,user,config.price]);
   await sql.query('UPDATE bot_private.gacha_pity SET misses=$3 WHERE guild_id=$1 AND user_id=$2',[guild,user,result.misses]);
   await sql.query("INSERT INTO bot_private.gacha_draws(id,guild_id,user_id,data,status,created_at) VALUES($1,$2,$3,$4,'pending',$5)",[id,guild,user,JSON.stringify(result),Date.now()]);return result;
  });
 }
 async claim(id:string,guild:string){return this.transaction(async sql=>{const result=await sql.query("UPDATE bot_private.gacha_draws SET status='executing' WHERE id=$1 AND guild_id=$2 AND status='pending' RETURNING id",[id,guild]);return result.rows.length===1;});}
 async finish(id:string,guild:string,status:'done'|'review'){
  return this.transaction(async sql=>{const result=await sql.query("UPDATE bot_private.gacha_draws SET status=$3 WHERE id=$1 AND guild_id=$2 AND status='executing' RETURNING id",[id,guild,status]);if(!result.rows.length)throw new Error('ไม่พบรายการสุ่มที่รอดำเนินการ');});
 }
 async pending(guild:string,after=''){return this.transaction(async sql=>(await sql.query("SELECT id,user_id,data,status,created_at FROM bot_private.gacha_draws WHERE guild_id=$1 AND id>$2 AND status IN ('pending','executing','review') ORDER BY id LIMIT 10",[guild,after])).rows);}
 async pendingById(id:string,guild:string){return this.transaction(async sql=>(await sql.query("SELECT id,user_id,data,status,created_at FROM bot_private.gacha_draws WHERE id=$1 AND guild_id=$2 AND status IN ('pending','executing','review')",[id,guild])).rows[0]??null);}
 async resolve(id:string,guild:string,decision:'confirm'|'refund'){
  return this.transaction(async sql=>{const result=await sql.query("SELECT user_id,data FROM bot_private.gacha_draws WHERE id=$1 AND guild_id=$2 AND status IN ('pending','executing','review') FOR UPDATE",[id,guild]);if(!result.rows.length)throw new Error('ไม่พบรายการกาชาที่ค้าง');const row=result.rows[0],draw=JSON.parse(row.data) as GachaDraw;
   if(decision==='refund'){await sql.query('UPDATE bot_private.voice_accounts SET tokens=tokens+$3 WHERE guild_id=$1 AND user_id=$2',[guild,row.user_id,draw.price]);await sql.query('UPDATE bot_private.gacha_pity SET misses=$3 WHERE guild_id=$1 AND user_id=$2',[guild,row.user_id,draw.previousMisses]);}
   await sql.query('UPDATE bot_private.gacha_draws SET status=$3 WHERE id=$1 AND guild_id=$2',[id,guild,decision==='refund'?'refunded':'done']);
  });
 }
}
