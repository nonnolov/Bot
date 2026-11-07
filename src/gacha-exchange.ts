import type {SQL} from './postgres-store.js';
import {assertFreshInteraction} from './gacha-interaction-id.js';

export class GachaExchange {
 constructor(private transaction:<T>(fn:(sql:SQL)=>Promise<T>)=>Promise<T>){}
 async exchange(id:string,guild:string,user:string,amount:number):Promise<boolean>{
  assertFreshInteraction(id);
  if(!id||!guild||!user||!Number.isSafeInteger(amount)||amount<1||amount>1_000_000_000)throw new Error('กรุณากรอกจำนวนแต้มเป็นจำนวนเต็มอย่างน้อย 1 แต้ม');
  return this.transaction(async sql=>{
   const prior=await sql.query('INSERT INTO bot_private.gacha_exchanges(id,guild_id,user_id,amount,created_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id',[id,guild,user,amount,Date.now()]);
   if(!prior.rows.length){const existing=await sql.query('SELECT guild_id,user_id,amount FROM bot_private.gacha_exchanges WHERE id=$1',[id]);const row=existing.rows[0];if(!row||row.guild_id!==guild||row.user_id!==user||BigInt(row.amount)!==BigInt(amount))throw new Error('รหัสรายการแลกไม่ตรงกัน');return true;}
   const updated=await sql.query('UPDATE bot_private.voice_accounts SET point_units=point_units-$3::bigint*3600000000,tokens=tokens+$3::bigint WHERE guild_id=$1 AND user_id=$2 AND point_units >= $3::bigint*3600000000 RETURNING tokens',[guild,user,amount]);
   if(!updated.rows.length){await sql.query('DELETE FROM bot_private.gacha_exchanges WHERE id=$1',[id]);return false;}return true;
  });
 }
}
