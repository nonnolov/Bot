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
 async account(guild:string,user:string){const r=await this.sql.query('SELECT point_units,time_ms,tokens FROM bot_private.voice_accounts WHERE guild_id=$1 AND user_id=$2',[guild,user]);return {points:BigInt(r.rows[0]?.point_units??0),timeMs:BigInt(r.rows[0]?.time_ms??0),tokens:BigInt(r.rows[0]?.tokens??0)};}
 async begin(guild:string,user:string,session:string){await this.sql.query("INSERT INTO bot_private.voice_accounts(guild_id,user_id,session_id) VALUES($1,$2,$3) ON CONFLICT(guild_id,user_id) DO UPDATE SET credit_seq=CASE WHEN voice_accounts.session_id=EXCLUDED.session_id THEN voice_accounts.credit_seq ELSE 0 END,session_id=EXCLUDED.session_id",[guild,user,session]);}
 async credit(guild:string,user:string,session:string,seq:number,elapsedMs:number,rateMilli:number){
  if(!Number.isSafeInteger(seq)||seq<1||!Number.isSafeInteger(elapsedMs)||elapsedMs<0||!Number.isInteger(rateMilli)||rateMilli<0||rateMilli>1000000)throw new Error('Invalid voice credit');
  const r=await this.sql.query('UPDATE bot_private.voice_accounts SET point_units=point_units+$1::bigint*$2::bigint,time_ms=time_ms+$1::bigint,credit_seq=$3 WHERE guild_id=$4 AND user_id=$5 AND session_id=$6 AND credit_seq=$3-1 RETURNING credit_seq',[elapsedMs,rateMilli,seq,guild,user,session]);
  if(r.rows.length)return;
  const current=await this.sql.query('SELECT session_id,credit_seq FROM bot_private.voice_accounts WHERE guild_id=$1 AND user_id=$2',[guild,user]);
  if(current.rows[0]?.session_id!==session||BigInt(current.rows[0]?.credit_seq??-1)<BigInt(seq))throw new Error('Voice checkpoint out of sequence');
 }
}
