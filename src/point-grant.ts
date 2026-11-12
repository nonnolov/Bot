import type {SQL} from './postgres-store.js';
import {assertFreshInteraction} from './gacha-interaction-id.js';
export class PointGrant{
 constructor(private transaction:<T>(fn:(sql:SQL)=>Promise<T>)=>Promise<T>){}
 async add(id:string,guild:string,user:string,actor:string,amount:number):Promise<boolean>{
  assertFreshInteraction(id);const milli=Math.round(amount*1000);
  if(!guild||!user||!actor||!Number.isFinite(amount)||amount<=0||amount>1000000||Math.abs(amount*1000-milli)>1e-7)throw new Error('จำนวนแต้มต้องมากกว่า 0 ถึง 1,000,000 และมีทศนิยมไม่เกิน 3 ตำแหน่ง');
  return this.transaction(async sql=>{
   const inserted=await sql.query('INSERT INTO bot_private.point_grants(id,guild_id,user_id,actor_id,amount_milli,created_at) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id',[id,guild,user,actor,milli,Date.now()]);
   if(!inserted.rows.length){const row=(await sql.query('SELECT guild_id,user_id,actor_id,amount_milli FROM bot_private.point_grants WHERE id=$1',[id])).rows[0];if(!row||row.guild_id!==guild||row.user_id!==user||row.actor_id!==actor||Number(row.amount_milli)!==milli)throw new Error('รหัสรายการไม่ตรงกัน');return false;}
   const units=BigInt(milli)*3600000n;
   const updated=await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,point_units,session_id) VALUES($1,$2,$3,'manual') ON CONFLICT(guild_id,user_id) DO UPDATE SET point_units=voice_accounts.point_units+EXCLUDED.point_units WHERE voice_accounts.point_units<=9223372036854775807-EXCLUDED.point_units RETURNING user_id",[guild,user,units.toString()]);
   if(!updated.rows.length)throw new Error('ยอดแต้มเกินจำนวนที่ระบบรองรับ');return true;
  });
 }
}
