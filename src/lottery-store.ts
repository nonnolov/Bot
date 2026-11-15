import type {SQL} from './postgres-store.js';
import {assertFreshInteraction} from './gacha-interaction-id.js';
import {lotteryNumber,lotteryRound} from './lottery-time.js';
import {randomInt} from 'node:crypto';

type Transaction=<T>(fn:(sql:SQL)=>Promise<T>)=>Promise<T>;
export class LotteryExpectedError extends Error{}
async function databaseNow(sql:SQL){const r=await sql.query('SELECT floor(extract(epoch from clock_timestamp())*1000)::bigint AS now_ms');const n=Number(r.rows[0]?.now_ms);if(!Number.isSafeInteger(n))throw new Error('Database clock is invalid');return n;}
function ticketRow(row:any){return {date:String(row.draw_date),number:String(row.number),price:Number(row.price),reward:Number(row.reward),cutoff:Number(row.cutoff)};}
async function ensureRounds(sql:SQL,guild:string,channel:string,now:number){
 const current=lotteryRound(now);const last=(await sql.query('SELECT MAX(cutoff)::text AS cutoff FROM bot_private.lottery_rounds WHERE guild_id=$1',[guild])).rows[0]?.cutoff;
 let next=last===null||last===undefined?current.cutoff:Number(last)+86400000;
 if(!Number.isSafeInteger(next)||(current.cutoff-next)/86400000>3660)throw new LotteryExpectedError('ข้อมูลเวลางวดลอตเตอรี่ไม่ถูกต้อง');
 while(next<=current.cutoff){const date=new Date(next+7*3600000).toISOString().slice(0,10);await sql.query('INSERT INTO bot_private.lottery_rounds(guild_id,draw_date,cutoff,channel_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[guild,date,next,channel]);next+=86400000;}
 return current;
}
export class LotteryStore{
 constructor(private transaction:Transaction){}
 async settings(guild:string){return this.transaction(async sql=>{const row=(await sql.query('SELECT channel_id,price,reward,panel_channel,panel_message FROM bot_private.lottery_settings WHERE guild_id=$1',[guild])).rows[0];return row?{channel:String(row.channel_id),price:Number(row.price),reward:Number(row.reward),panelChannel:row.panel_channel as string|null,panelMessage:row.panel_message as string|null}:null;});}
 async setPanel(guild:string,channel:string,message:string){return this.transaction(async sql=>{const result=await sql.query('UPDATE bot_private.lottery_settings SET panel_channel=$2,panel_message=$3 WHERE guild_id=$1 RETURNING guild_id',[guild,channel,message]);if(!result.rows.length)throw new LotteryExpectedError('ยังไม่ได้ตั้งค่าลอตเตอรี่');});}
 async configure(guild:string,channel:string,price?:number,reward?:number){
  if(!guild||!channel||(price!==undefined&&(!Number.isSafeInteger(price)||price<1||price>1000000))||(reward!==undefined&&(!Number.isSafeInteger(reward)||reward<1||reward>1000000)))throw new LotteryExpectedError('การตั้งค่าลอตเตอรี่ไม่ถูกต้อง');
  return this.transaction(async sql=>{await sql.query('INSERT INTO bot_private.lottery_settings(guild_id,channel_id,price,reward) VALUES($1,$2,COALESCE($3::integer,1),COALESCE($4::integer,50)) ON CONFLICT(guild_id) DO UPDATE SET channel_id=EXCLUDED.channel_id,price=COALESCE($3::integer,lottery_settings.price),reward=COALESCE($4::integer,lottery_settings.reward)',[guild,channel,price??null,reward??null]);const now=await databaseNow(sql);const round=await ensureRounds(sql,guild,channel,now);await sql.query("UPDATE bot_private.lottery_rounds SET channel_id=$3 WHERE guild_id=$1 AND draw_date=$2 AND status='open' AND cutoff>$4",[guild,round.date,channel,now]);});
 }
 async buy(id:string,guild:string,user:string,number:string|null,random: (max:number)=>number=randomInt,expectedChannel?:string,quote?:{price:number;reward:number}){
  assertFreshInteraction(id);if(number!==null)lotteryNumber(number);if(!guild||!user)throw new LotteryExpectedError('ข้อมูลผู้ซื้อไม่ถูกต้อง');
  return this.transaction(async sql=>{
   const settings=(await sql.query('SELECT * FROM bot_private.lottery_settings WHERE guild_id=$1 FOR UPDATE',[guild])).rows[0];if(!settings)throw new LotteryExpectedError('ยังไม่ได้ตั้งค่าลอตเตอรี่');
   if(quote&&(Number(settings.price)!==quote.price||Number(settings.reward)!==quote.reward))throw new LotteryExpectedError('ราคา หรือรางวัลเปลี่ยน กรุณาเปิดฟอร์มใหม่');
   if(expectedChannel!==undefined&&settings.channel_id!==expectedChannel)throw new LotteryExpectedError('ห้องประกาศเปลี่ยน กรุณาลองซื้อใหม่');
   const prior=(await sql.query('SELECT t.*,r.cutoff FROM bot_private.lottery_tickets t JOIN bot_private.lottery_rounds r ON r.guild_id=t.guild_id AND r.draw_date=t.draw_date WHERE t.id=$1',[id])).rows[0];
   if(prior){if(prior.guild_id!==guild||prior.user_id!==user||(number!==null&&prior.number!==number))throw new LotteryExpectedError('รหัสรายการไม่ตรงกัน');return ticketRow(prior);}
   const account=(await sql.query('SELECT tokens FROM bot_private.voice_accounts WHERE guild_id=$1 AND user_id=$2 FOR UPDATE',[guild,user])).rows[0];if(!account||BigInt(account.tokens)<BigInt(settings.price))throw new LotteryExpectedError('เหรียญปันสุขไม่เพียงพอ');
   const now=await databaseNow(sql),round=await ensureRounds(sql,guild,settings.channel_id,now);
   const tickets=(await sql.query('SELECT number FROM bot_private.lottery_tickets WHERE guild_id=$1 AND draw_date=$2 AND user_id=$3',[guild,round.date,user])).rows;
   if(tickets.length>=10)throw new LotteryExpectedError('ซื้อได้สูงสุด 10 ใบต่องวด');
   if(number===null){const used=new Set(tickets.map(row=>String(row.number)));const available=Array.from({length:100},(_,n)=>String(n).padStart(2,'0')).filter(n=>!used.has(n));const index=random(available.length);if(!Number.isInteger(index)||index<0||index>=available.length)throw new Error('Invalid lottery random index');number=available[index];}
   if(tickets.some(row=>row.number===number))throw new LotteryExpectedError('คุณซื้อเลขนี้ไปแล้วในงวดนี้');
   const payment=await sql.query('UPDATE bot_private.voice_accounts SET tokens=tokens-$3 WHERE guild_id=$1 AND user_id=$2 AND tokens >= $3 RETURNING tokens',[guild,user,settings.price]);if(!payment.rows.length)throw new LotteryExpectedError('เหรียญปันสุขไม่เพียงพอ');
   await sql.query('INSERT INTO bot_private.lottery_rounds(guild_id,draw_date,cutoff,channel_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[guild,round.date,round.cutoff,settings.channel_id]);
   const open=(await sql.query('SELECT status,cutoff FROM bot_private.lottery_rounds WHERE guild_id=$1 AND draw_date=$2 FOR UPDATE',[guild,round.date])).rows[0];if(!open||open.status!=='open'||Number(open.cutoff)<=now)throw new LotteryExpectedError('งวดนี้ปิดรับซื้อแล้ว');
   const inserted=await sql.query('INSERT INTO bot_private.lottery_tickets(id,guild_id,draw_date,user_id,number,price,reward,created_at) SELECT $1,$2,$3,$4,$5,$6,$7,$8 WHERE $9::bigint > floor(extract(epoch from clock_timestamp())*1000)::bigint RETURNING id',[id,guild,round.date,user,number,settings.price,settings.reward,now,round.cutoff]);if(!inserted.rows.length)throw new LotteryExpectedError('กำลังเปลี่ยนงวด กรุณากดซื้อใหม่');
   return {date:round.date,number,price:Number(settings.price),reward:Number(settings.reward),cutoff:round.cutoff};
  });
 }
 async settle(guild:string,date:string,random:(max:number)=>number=randomInt){
  await this.transaction(async sql=>{
   const settings=(await sql.query('SELECT guild_id FROM bot_private.lottery_settings WHERE guild_id=$1 FOR UPDATE',[guild])).rows[0];if(!settings)throw new LotteryExpectedError('ยังไม่ได้ตั้งค่าลอตเตอรี่');
   const round=(await sql.query('SELECT * FROM bot_private.lottery_rounds WHERE guild_id=$1 AND draw_date=$2 FOR UPDATE',[guild,date])).rows[0];if(!round)throw new LotteryExpectedError('ไม่พบงวดลอตเตอรี่');
   if(round.status==='settled'||round.status==='drawn')return;
   if(round.status!=='open'||Number(round.cutoff)>await databaseNow(sql))throw new LotteryExpectedError('ยังไม่ถึงเวลาออกรางวัล');
   const n=random(100);if(!Number.isInteger(n)||n<0||n>99)throw new Error('Invalid winning number');await sql.query("UPDATE bot_private.lottery_rounds SET status='drawn',winning=$3 WHERE guild_id=$1 AND draw_date=$2",[guild,date,String(n).padStart(2,'0')]);
  });
  return this.transaction(async sql=>{
   const settings=(await sql.query('SELECT guild_id FROM bot_private.lottery_settings WHERE guild_id=$1 FOR UPDATE',[guild])).rows[0];if(!settings)throw new LotteryExpectedError('ยังไม่ได้ตั้งค่าลอตเตอรี่');
   const round=(await sql.query('SELECT * FROM bot_private.lottery_rounds WHERE guild_id=$1 AND draw_date=$2 FOR UPDATE',[guild,date])).rows[0];if(!round)throw new LotteryExpectedError('ไม่พบงวดลอตเตอรี่');
   if(round.status==='settled')return {number:String(round.winning),winners:Number(round.winners)};
   if(round.status!=='drawn'||typeof round.winning!=='string'||!/^\d{2}$/.test(round.winning))throw new LotteryExpectedError('ผลรางวัลไม่พร้อมจ่าย');const winning=round.winning;
   const winners=(await sql.query('SELECT user_id,SUM(reward)::text AS reward,COUNT(*)::integer AS count FROM bot_private.lottery_tickets WHERE guild_id=$1 AND draw_date=$2 AND number=$3 GROUP BY user_id ORDER BY user_id',[guild,date,winning])).rows;
   for(const winner of winners){const units=BigInt(winner.reward)*3600000000n;const updated=await sql.query('UPDATE bot_private.voice_accounts SET point_units=point_units+$3::bigint WHERE guild_id=$1 AND user_id=$2 AND point_units<=9223372036854775807-$3::bigint RETURNING user_id',[guild,winner.user_id,units.toString()]);if(!updated.rows.length)throw new Error('ไม่สามารถจ่ายแต้มให้ผู้ถูกรางวัลได้');}
   const count=winners.reduce((total,row)=>total+Number(row.count),0);await sql.query("UPDATE bot_private.lottery_rounds SET status='settled',winning=$3,winners=$4 WHERE guild_id=$1 AND draw_date=$2",[guild,date,winning,count]);return {number:winning,winners:count};
  });
 }
 async sweep(){return this.transaction(async sql=>{const now=await databaseNow(sql);const settings=(await sql.query('SELECT * FROM bot_private.lottery_settings ORDER BY guild_id FOR UPDATE')).rows;for(const setting of settings)await ensureRounds(sql,String(setting.guild_id),String(setting.channel_id),now);return (await sql.query("SELECT guild_id,draw_date FROM bot_private.lottery_rounds WHERE status IN ('open','drawn') AND cutoff<=$1 ORDER BY cutoff LIMIT 100",[now])).rows as {guild_id:string;draw_date:string}[];});}
 async tickets(guild:string,user:string){return this.transaction(async sql=>{const now=await databaseNow(sql),round=lotteryRound(now);const tickets=(await sql.query('SELECT number,reward FROM bot_private.lottery_tickets WHERE guild_id=$1 AND draw_date=$2 AND user_id=$3 ORDER BY number',[guild,round.date,user])).rows;const row=(await sql.query("SELECT draw_date,winning,winners FROM bot_private.lottery_rounds WHERE guild_id=$1 AND status='settled' ORDER BY draw_date DESC LIMIT 1",[guild])).rows[0];let latest:null|{draw_date:string;winning:string;winners:number;numbers:string[];wonPoints:number}=null;if(row){const previous=(await sql.query('SELECT number,reward FROM bot_private.lottery_tickets WHERE guild_id=$1 AND draw_date=$2 AND user_id=$3 ORDER BY number',[guild,row.draw_date,user])).rows;latest={draw_date:String(row.draw_date),winning:String(row.winning),winners:Number(row.winners),numbers:previous.map(t=>String(t.number)),wonPoints:previous.filter(t=>t.number===row.winning).reduce((sum,t)=>sum+Number(t.reward),0)};}return {round,tickets,latest};});}
 async announcements(){return this.transaction(async sql=>(await sql.query("SELECT guild_id,draw_date,channel_id,winning,winners FROM bot_private.lottery_rounds WHERE status='settled' AND announcement='pending' ORDER BY cutoff LIMIT 100")).rows);}
 async claimAnnouncement(guild:string,date:string){return this.transaction(async sql=>(await sql.query("UPDATE bot_private.lottery_rounds SET announcement='sending' WHERE guild_id=$1 AND draw_date=$2 AND status='settled' AND announcement='pending' RETURNING guild_id",[guild,date])).rows.length===1);}
 async finishAnnouncement(guild:string,date:string,status:'sent'|'review'){return this.transaction(async sql=>{const rows=await sql.query("UPDATE bot_private.lottery_rounds SET announcement=$3,completed_at=CASE WHEN $3='sent' THEN floor(extract(epoch from clock_timestamp())*1000)::bigint ELSE completed_at END WHERE guild_id=$1 AND draw_date=$2 AND announcement='sending' RETURNING guild_id",[guild,date,status]);if(!rows.rows.length)throw new Error('ไม่พบรายการประกาศที่กำลังส่ง');});}
 async pendingAnnouncements(guild:string,after=''){return this.transaction(async sql=>(await sql.query("SELECT draw_date,channel_id,winning,winners,announcement,status FROM bot_private.lottery_rounds WHERE guild_id=$1 AND draw_date>$2 AND (status IN ('recovery','gap') OR (status='settled' AND announcement IN ('sending','review'))) ORDER BY draw_date LIMIT 10",[guild,after])).rows);}
 async acknowledgeGap(guild:string,date:string){return this.transaction(async sql=>{const result=await sql.query("UPDATE bot_private.lottery_rounds SET status='gap_ack',announcement='sent',completed_at=floor(extract(epoch from clock_timestamp())*1000)::bigint WHERE guild_id=$1 AND draw_date=$2 AND status='gap' RETURNING guild_id",[guild,date]);if(!result.rows.length)throw new LotteryExpectedError('ไม่พบงวดข้อมูลขาดหาย');});}
 async resolveAnnouncement(guild:string,date:string,decision:'sent'|'retry'){return this.transaction(async sql=>{const rows=await sql.query("UPDATE bot_private.lottery_rounds SET announcement=$3,completed_at=CASE WHEN $3='sent' THEN floor(extract(epoch from clock_timestamp())*1000)::bigint ELSE completed_at END,channel_id=CASE WHEN $4::boolean THEN COALESCE((SELECT channel_id FROM bot_private.lottery_settings WHERE guild_id=$1),channel_id) ELSE channel_id END WHERE guild_id=$1 AND draw_date=$2 AND status='settled' AND announcement IN ('sending','review') RETURNING guild_id",[guild,date,decision==='retry'?'pending':'sent',decision==='retry']);if(!rows.rows.length)throw new LotteryExpectedError('ไม่พบรายการประกาศค้าง');});}
 async recover(guild:string,date:string,decision:'confirm'|'refund'|'reopen',number?:string){
  if(decision==='confirm'){if(number===undefined)throw new LotteryExpectedError('กรุณาระบุเลขที่ประกาศเดิม');lotteryNumber(number);}
  return this.transaction(async sql=>{
   const settings=(await sql.query('SELECT channel_id FROM bot_private.lottery_settings WHERE guild_id=$1 FOR UPDATE',[guild])).rows[0];if(!settings)throw new LotteryExpectedError('ยังไม่ได้ตั้งค่าลอตเตอรี่');const round=(await sql.query("SELECT * FROM bot_private.lottery_rounds WHERE guild_id=$1 AND draw_date=$2 AND status='recovery' FOR UPDATE",[guild,date])).rows[0];if(!round)throw new LotteryExpectedError('ไม่พบงวดที่ต้องกู้คืน');
   const now=await databaseNow(sql);if(decision==='reopen'){if(Number(round.cutoff)<=now||round.winning!==null)throw new LotteryExpectedError('งวดนี้เปิดรับซื้ออีกไม่ได้');await sql.query("UPDATE bot_private.lottery_rounds SET status='open',announcement='pending',channel_id=$3 WHERE guild_id=$1 AND draw_date=$2",[guild,date,settings.channel_id]);return;}
   if(decision==='confirm'){if(Number(round.cutoff)>now)throw new LotteryExpectedError('ยังไม่ถึงเวลาออกรางวัล');if(round.winning!==null&&round.winning!==number)throw new LotteryExpectedError('เลขไม่ตรงกับเลขที่บันทึกไว้');await sql.query("UPDATE bot_private.lottery_rounds SET status='drawn',winning=$3,announcement='review' WHERE guild_id=$1 AND draw_date=$2",[guild,date,number]);return;}
   const buyers=(await sql.query('SELECT user_id,SUM(price)::text AS coins FROM bot_private.lottery_tickets WHERE guild_id=$1 AND draw_date=$2 GROUP BY user_id ORDER BY user_id',[guild,date])).rows;
   for(const buyer of buyers){const result=await sql.query('UPDATE bot_private.voice_accounts SET tokens=tokens+$3::bigint WHERE guild_id=$1 AND user_id=$2 AND tokens<=9223372036854775807-$3::bigint RETURNING user_id',[guild,buyer.user_id,buyer.coins]);if(!result.rows.length)throw new Error('ไม่สามารถคืนเหรียญผู้ซื้อได้');}
   await sql.query("UPDATE bot_private.lottery_rounds SET status='refunded',announcement='sent',completed_at=floor(extract(epoch from clock_timestamp())*1000)::bigint WHERE guild_id=$1 AND draw_date=$2",[guild,date]);
  });
 }
}
