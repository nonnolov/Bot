import type {SQL} from './postgres-store.js';

// One unit is 1 / 3,600,000,000 points: a millisecond times a milli-point/hour.
const unitsPerPoint=3600000000n;
export function formatPoints(units:bigint):string{
 const milli=units*1000n/unitsPerPoint;const whole=milli/1000n;const fraction=String(milli%1000n).padStart(3,'0').replace(/0+$/,'');
 return fraction?`${whole}.${fraction}`:String(whole);
}
export function parseHourlyRate(rate:number):number{
 const scaled=rate*1000;if(!Number.isFinite(rate)||rate<0||rate>1000||Math.abs(scaled-Math.round(scaled))>1e-8)throw new Error('อัตราต้องอยู่ระหว่าง 0 ถึง 1000 แต้มต่อชั่วโมง และมีทศนิยมไม่เกิน 3 ตำแหน่ง');return Math.round(scaled);
}
export class VoicePointsStore{
 constructor(private sql:SQL){}
 async rate(guild:string):Promise<number>{const r=await this.sql.query('SELECT rate_milli FROM bot_private.voice_rates WHERE guild_id=$1',[guild]);return r.rows.length?Number(r.rows[0].rate_milli):500;}
 async setRate(guild:string,rateMilli:number){if(!Number.isInteger(rateMilli)||rateMilli<0||rateMilli>1000000)throw new Error('อัตราไม่ถูกต้อง');await this.sql.query('INSERT INTO bot_private.voice_rates(guild_id,rate_milli) VALUES($1,$2) ON CONFLICT(guild_id) DO UPDATE SET rate_milli=EXCLUDED.rate_milli',[guild,rateMilli]);}
 async event(guild:string):Promise<{multiplier:number;mediaMultiplier:number;endsAt:number|null}>{const r=await this.sql.query('SELECT event_multiplier,event_media_multiplier,event_end FROM bot_private.voice_rates WHERE guild_id=$1',[guild]);return {multiplier:Number(r.rows[0]?.event_multiplier??100)/100,mediaMultiplier:Number(r.rows[0]?.event_media_multiplier??125)/100,endsAt:r.rows[0]?.event_end==null?null:Number(r.rows[0].event_end)};}
 async setEvent(guild:string,multiplier:number,endsAt:number|null,mediaMultiplier=1.25,channel:string|null=null){await this.sql.query("INSERT INTO bot_private.voice_rates(guild_id,event_multiplier,event_end,event_media_multiplier,event_channel,event_notice) VALUES($1,$2,$3,$4,$5,CASE WHEN $3::bigint IS NULL OR $5::text IS NULL THEN 'none' ELSE 'pending' END) ON CONFLICT(guild_id) DO UPDATE SET event_multiplier=excluded.event_multiplier,event_end=excluded.event_end,event_media_multiplier=excluded.event_media_multiplier,event_channel=excluded.event_channel,event_notice=excluded.event_notice",[guild,Math.round(multiplier*100),endsAt,Math.round(mediaMultiplier*100),channel]);}
 async stopEvent(guild:string,at:number){await this.sql.query("UPDATE bot_private.voice_rates SET event_end=LEAST(event_end,$2) WHERE guild_id=$1 AND event_end IS NOT NULL",[guild,at]);}
 async dueEventNotices(){return (await this.sql.query("SELECT guild_id,event_channel,event_end,rate_milli FROM bot_private.voice_rates WHERE event_notice='pending' AND event_end <= $1 ORDER BY event_end LIMIT 100",[Date.now()])).rows;}
 async claimEventNotice(guild:string,endsAt:number){return (await this.sql.query("UPDATE bot_private.voice_rates SET event_notice='sending' WHERE guild_id=$1 AND event_end=$2 AND event_notice='pending' RETURNING guild_id",[guild,endsAt])).rows.length===1;}
 async finishEventNotice(guild:string,endsAt:number){await this.sql.query("UPDATE bot_private.voice_rates SET event_notice='sent' WHERE guild_id=$1 AND event_end=$2 AND event_notice='sending'",[guild,endsAt]);}
 async account(guild:string,user:string){const r=await this.sql.query('SELECT point_units,time_ms,tokens FROM bot_private.voice_accounts WHERE guild_id=$1 AND user_id=$2',[guild,user]);return {points:BigInt(r.rows[0]?.point_units??0),timeMs:BigInt(r.rows[0]?.time_ms??0),tokens:BigInt(r.rows[0]?.tokens??0)};}
 async begin(guild:string,user:string,session:string){await this.sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,session_id) VALUES($1,$2,$3) ON CONFLICT(guild_id,user_id) DO UPDATE SET credit_seq=CASE WHEN voice_accounts.session_id=EXCLUDED.session_id THEN voice_accounts.credit_seq ELSE 0 END,session_id=EXCLUDED.session_id",[guild,user,session]);}
 async credit(guild:string,user:string,session:string,seq:number,elapsedMs:number,rateMilli:number,divisor=1){
  if(!Number.isSafeInteger(seq)||seq<1||!Number.isSafeInteger(elapsedMs)||elapsedMs<0||!Number.isSafeInteger(rateMilli)||rateMilli<0||!Number.isInteger(divisor)||divisor<1||rateMilli>1000000*divisor)throw new Error('Invalid voice credit');
  const r=await this.sql.query('UPDATE bot_private.voice_accounts SET point_units=point_units+floor($1::numeric*$2::numeric/$7::numeric)::bigint,time_ms=time_ms+$1::bigint,credit_seq=$3 WHERE guild_id=$4 AND user_id=$5 AND session_id=$6 AND credit_seq=$3-1 RETURNING credit_seq',[elapsedMs,rateMilli,seq,guild,user,session,divisor]);
  if(r.rows.length)return;
  const current=await this.sql.query('SELECT session_id,credit_seq FROM bot_private.voice_accounts WHERE guild_id=$1 AND user_id=$2',[guild,user]);
  if(current.rows[0]?.session_id!==session||BigInt(current.rows[0]?.credit_seq??-1)<BigInt(seq))throw new Error('Voice checkpoint out of sequence');
 }
}
