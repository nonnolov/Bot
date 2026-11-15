import type {SQL} from './postgres-store.js';
import {assertFreshInteraction} from './gacha-interaction-id.js';
export class CoinTransferError extends Error{}
export class CoinTransfer{
 constructor(private transaction:<T>(fn:(sql:SQL)=>Promise<T>)=>Promise<T>){}
 async send(id:string,guild:string,sender:string,recipient:string,amount:number):Promise<{applied:boolean;remaining:bigint}>{
  assertFreshInteraction(id);
  if(!guild||!sender||!recipient||sender===recipient)throw new CoinTransferError('ไม่สามารถโอนเหรียญให้ตัวเอง');
  if(!Number.isSafeInteger(amount)||amount<1||amount>1000000000)throw new CoinTransferError('จำนวนเหรียญต้องเป็นจำนวนเต็มตั้งแต่ 1 ถึง 1,000,000,000');
  return this.transaction(async sql=>{
   const inserted=await sql.query('INSERT INTO bot_private.coin_transfers(id,guild_id,sender_id,recipient_id,amount,created_at,sender_balance) VALUES($1,$2,$3,$4,$5,$6,0) ON CONFLICT DO NOTHING RETURNING id',[id,guild,sender,recipient,amount,Date.now()]);
   if(!inserted.rows.length){const row=(await sql.query('SELECT * FROM bot_private.coin_transfers WHERE id=$1',[id])).rows[0];if(!row||row.guild_id!==guild||row.sender_id!==sender||row.recipient_id!==recipient||BigInt(row.amount)!==BigInt(amount))throw new CoinTransferError('รหัสรายการโอนไม่ตรงกัน');return {applied:false,remaining:BigInt(row.sender_balance)};}
   const initial=(await sql.query('SELECT tokens FROM bot_private.voice_accounts WHERE guild_id=$1 AND user_id=$2',[guild,sender])).rows[0];if(!initial)throw new CoinTransferError('เหรียญปันสุขไม่เพียงพอ');
   // Consistent account order prevents opposing transfers from taking locks in reverse order.
   for(const user of [sender,recipient].sort())await sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,session_id) VALUES($1,$2,'transfer') ON CONFLICT DO NOTHING",[guild,user]);
   const locked=(await sql.query('SELECT user_id,tokens FROM bot_private.voice_accounts WHERE guild_id=$1 AND user_id=ANY($2::text[]) ORDER BY user_id FOR UPDATE',[guild,[sender,recipient]])).rows;
   const from=locked.find(r=>r.user_id===sender),to=locked.find(r=>r.user_id===recipient);if(!from||!to||BigInt(from.tokens)<BigInt(amount))throw new CoinTransferError('เหรียญปันสุขไม่เพียงพอ');if(BigInt(to.tokens)>9223372036854775807n-BigInt(amount))throw new CoinTransferError('ยอดเหรียญผู้รับเกินจำนวนที่ระบบรองรับ');
   const remaining=BigInt(from.tokens)-BigInt(amount);
   await sql.query('UPDATE bot_private.voice_accounts SET tokens=tokens-$3 WHERE guild_id=$1 AND user_id=$2',[guild,sender,amount]);
   await sql.query('UPDATE bot_private.voice_accounts SET tokens=tokens+$3 WHERE guild_id=$1 AND user_id=$2',[guild,recipient,amount]);
   await sql.query('UPDATE bot_private.coin_transfers SET sender_balance=$2 WHERE id=$1',[id,remaining.toString()]);return {applied:true,remaining};
  });
 }
}
