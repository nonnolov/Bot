import {createHash,randomUUID} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir,open,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import type {SQL} from './postgres-store.js';
import {lotteryRound} from './lottery-time.js';

const legacyTables=['migration_state','config','staff_roles','punishments','events','timed_bans','audit_events','moderation_operations'] as const;
const version2Tables=[...legacyTables,'voice_rates','voice_accounts','bot_admin_roles'] as const;
const version3Tables=[...version2Tables,'gacha_settings','gacha_exchanges','gacha_pity','gacha_draws'] as const;
const version6Tables=[...version3Tables,'lottery_settings','lottery_rounds','lottery_tickets'] as const;
const version9Tables=[...version6Tables,'point_grants'] as const;
const version10Tables=[...version9Tables,'message_letters'] as const;
const version11Tables=[...version10Tables,'voice_invite_settings','voice_invite_cooldowns'] as const;
const version14Tables=[...version11Tables,'staff_application_settings'] as const;
const version15Tables=[...version14Tables,'quiz_settings','quiz_questions','quiz_players','quiz_sessions','quiz_scores','quiz_rounds','quiz_reward_jobs','quiz_weekly_roles','quiz_role_operations'] as const;
const tables=[...version15Tables,'coin_transfers'] as const;
type Table=typeof tables[number];
const isTable=(value:unknown):value is Table=>typeof value==='string' && (tables as readonly string[]).includes(value);
const primaryKeys:Record<Table,string[]>={coin_transfers:['id'],quiz_settings:["guild_id"],quiz_questions:["guild_id", "id"],quiz_players:["guild_id", "user_id"],quiz_sessions:["id"],quiz_scores:["guild_id", "week", "user_id"],quiz_rounds:["guild_id", "week"],quiz_reward_jobs:["id"],quiz_weekly_roles:["guild_id", "user_id", "role_id"],quiz_role_operations:["id"],migration_state:['id'],config:['guild_id'],staff_roles:['guild_id','role_id'],punishments:['id'],events:['id'],timed_bans:['id'],audit_events:['id'],moderation_operations:['id'],voice_rates:['guild_id'],voice_accounts:['guild_id','user_id'],bot_admin_roles:['guild_id','role_id'],gacha_settings:['guild_id'],gacha_exchanges:['id'],gacha_pity:['guild_id','user_id'],gacha_draws:['id'],lottery_settings:['guild_id'],lottery_rounds:['guild_id','draw_date'],lottery_tickets:['id'],point_grants:['id'],message_letters:['id'],voice_invite_settings:['guild_id'],voice_invite_cooldowns:['guild_id','user_id'],staff_application_settings:['guild_id']};
const expectedColumns:Record<Table,string[]>={coin_transfers:['id','guild_id','sender_id','recipient_id','amount','created_at','sender_balance'],quiz_settings:["guild_id", "config", "next_week"],quiz_questions:["guild_id", "id", "data"],quiz_players:["guild_id", "user_id", "day", "played", "seen"],quiz_sessions:["id", "guild_id", "user_id", "question", "started_at", "week", "armed", "answered_at", "selected", "score"],quiz_scores:["guild_id", "week", "user_id", "score", "achieved_at"],quiz_rounds:["guild_id", "week", "snapshot", "announcement"],quiz_reward_jobs:["id", "guild_id", "week", "user_id", "rank", "reward", "points_paid", "permanent_state", "weekly_state"],quiz_weekly_roles:["guild_id", "user_id", "role_id", "week"],quiz_role_operations:["id", "guild_id", "user_id", "role_id", "kind", "week", "job_id", "state"],
 migration_state:['id','completed_at'],config:['guild_id','log_channel','rejoin_channel','roles','expiry_channel','summons_channel','event_announcement_channel'],staff_roles:['guild_id','role_id'],
 punishments:['id','guild_id','user_id','role_id','moderator_id','reason','created_at','expires_at','finished','finished_at'],
 events:['id','guild_id','user_id','kind','moderator_id','reason','created_at','expires_at','recorded_at'],
 timed_bans:['id','guild_id','user_id','moderator_id','reason','created_at','expires_at','status','finished_at'],
 audit_events:['id','guild_id','user_id','kind','moderator_id','reason','created_at','expires_at','delivered','delivered_at'],
 moderation_operations:['id','guild_id','user_id','moderator_id','kind','reason','role_id','created_at','expires_at','status','resolved_at'],
 voice_rates:['guild_id','rate_milli','event_multiplier','event_end','event_media_multiplier','event_channel','event_notice'],voice_accounts:['guild_id','user_id','point_units','time_ms','tokens','session_id','credit_seq'],bot_admin_roles:['guild_id','role_id'],
 gacha_settings:['guild_id','config'],gacha_exchanges:['id','guild_id','user_id','amount','created_at'],gacha_pity:['guild_id','user_id','misses'],gacha_draws:['id','guild_id','user_id','data','status','created_at'],
 staff_application_settings:['guild_id','panel_channel','category_id','staff_role','panel_message','archive_category','result_channel','staff_roles'],
 voice_invite_settings:['guild_id','panel_channel','output_channel','role_id','panel_message'],voice_invite_cooldowns:['guild_id','user_id','request_id','created_at'],
 point_grants:['id','guild_id','user_id','actor_id','amount_milli','created_at'],message_letters:['id','guild_id','channel_id','log_channel_id','sender_id','recipient_id','message_id','created_at'],
 lottery_settings:['guild_id','channel_id','price','reward','created_at','panel_channel','panel_message'],lottery_rounds:['guild_id','draw_date','cutoff','channel_id','status','winning','winners','announcement','completed_at'],lottery_tickets:['id','guild_id','draw_date','user_id','number','price','reward','created_at']
};
const nullableColumns:Record<Table,string[]>={coin_transfers:[],quiz_settings:[],quiz_questions:[],quiz_players:[],quiz_sessions:["answered_at", "selected", "score"],quiz_scores:[],quiz_rounds:[],quiz_reward_jobs:[],quiz_weekly_roles:[],quiz_role_operations:["job_id"],migration_state:[],config:['log_channel','rejoin_channel','expiry_channel','summons_channel','event_announcement_channel'],staff_roles:[],punishments:['expires_at','finished_at'],events:['expires_at','recorded_at'],timed_bans:['finished_at'],audit_events:['expires_at','delivered_at'],moderation_operations:['role_id','expires_at','resolved_at'],voice_rates:['event_end','event_channel'],voice_accounts:[],bot_admin_roles:[],gacha_settings:[],gacha_exchanges:[],gacha_pity:[],gacha_draws:[],lottery_settings:['panel_channel','panel_message'],lottery_rounds:['winning','completed_at'],lottery_tickets:[],point_grants:[],message_letters:['message_id'],voice_invite_settings:[],voice_invite_cooldowns:[],staff_application_settings:['archive_category','result_channel','staff_roles']};
function expectedType(table:Table,name:string):string{
 if(table==='coin_transfers')return ['amount','created_at','sender_balance'].includes(name)?'bigint':'text';
 if(table.startsWith('quiz_')){if(['next_week','started_at','week','answered_at','achieved_at'].includes(name)||(table==='quiz_scores'&&name==='score'))return 'bigint';if(['played','armed','selected','score','rank','points_paid'].includes(name))return 'integer';return 'text';}
 if(name==='id' && table==='migration_state')return 'integer';
 if(name==='id' && (table==='punishments'||table==='events'))return 'bigint';
 if(['finished','delivered','rate_milli','misses','price','reward','winners','amount_milli','event_multiplier','event_media_multiplier'].includes(name))return 'integer';
 if(['completed_at','created_at','expires_at','finished_at','resolved_at','recorded_at','delivered_at','point_units','time_ms','tokens','credit_seq','amount','cutoff','event_end'].includes(name))return 'bigint';
 return 'text';
}
async function verifySchema(sql:SQL){
 const found=await sql.query("SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname='bot_private'");
 const actual=new Set(found.rows.map(row=>String(row.tablename)));
 if(actual.size!==tables.length||tables.some(table=>!actual.has(table)))throw new Error('Unexpected bot database tables; backup is disabled');
 for(const table of tables){const columns=await sql.query("SELECT column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='bot_private' AND table_name=$1",[table]);
  const names=new Set(columns.rows.map(row=>String(row.column_name)));if(names.size!==expectedColumns[table].length||expectedColumns[table].some(name=>!names.has(name)))throw new Error(`Unexpected database columns for ${table}; backup is disabled`);
  if(columns.rows.some(row=>row.data_type!==expectedType(table,String(row.column_name))||row.is_nullable!==(nullableColumns[table].includes(String(row.column_name))?'YES':'NO')))throw new Error(`Unexpected database types for ${table}; backup is disabled`);
  const keys=await sql.query("SELECT k.column_name FROM information_schema.table_constraints t JOIN information_schema.key_column_usage k ON t.constraint_name=k.constraint_name AND t.table_schema=k.table_schema AND t.table_name=k.table_name WHERE t.table_schema='bot_private' AND t.table_name=$1 AND t.constraint_type='PRIMARY KEY' ORDER BY k.ordinal_position",[table]);
  if(keys.rows.map(row=>String(row.column_name)).join(',')!==primaryKeys[table].join(','))throw new Error(`Unexpected database key for ${table}; backup is disabled`);
 }
 const invalid=await sql.query('SELECT 1 FROM bot_private.migration_state WHERE id<>1 LIMIT 1');
 if(invalid.rows.length)throw new Error('Unexpected migration state; backup is disabled');
}

export function oneMonthBefore(now:number):number {
 const offset=7*60*60*1000;const date=new Date(now+offset),day=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()-1);
 const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();date.setUTCDate(Math.min(day,last));return date.getTime()-offset;
}

async function writeBackup(sql:SQL,directory:string,now:number):Promise<string>{
 await mkdir(directory,{recursive:true});
 const base=`bot-backup-${new Date(now).toISOString().replace(/[:.]/g,'-')}-${randomUUID()}.jsonl`;
 const path=join(directory,base),partial=path+'.partial';const handle=await open(partial,'wx',0o600);const hash=createHash('sha256');
 let completed=false;
 try{
  async function write(value:unknown){const line=JSON.stringify(value)+'\n';hash.update(line);await handle.writeFile(line);}
  await write({type:'header',version:16,created_at:now});
  for(const table of tables){let count=0;let cursor:unknown[]|undefined;const keys=primaryKeys[table];while(true){
   const where=cursor?`WHERE (${keys.join(',')}) > (${keys.map((_,i)=>'$'+(i+1)).join(',')})`:'';
   const rows=(await sql.query(`SELECT * FROM bot_private.${table} ${where} ORDER BY ${keys.join(',')} LIMIT 500`,cursor)).rows;
   if(!rows.length)break;for(const row of rows)await write({type:'row',table,row});count+=rows.length;cursor=keys.map(key=>rows[rows.length-1][key]);
  }await write({type:'table_end',table,count});}
  for(const table of ['punishments','events'] as const){
   const result=await sql.query(`SELECT last_value::text AS last_value,is_called FROM bot_private.${table}_id_seq`);
   await write({type:'sequence',table,last_value:result.rows[0].last_value,is_called:result.rows[0].is_called});
  }
  await handle.writeFile(JSON.stringify({type:'footer',sha256:hash.digest('hex')})+'\n');await handle.sync();await handle.close();await rename(partial,path);
  await inspectBackup(path);completed=true;return path;
 } finally {if(!completed){await handle.close().catch(()=>{});await rm(partial,{force:true}).catch(()=>{});}}
}

type BackupLine={type:string;version?:number;table?:unknown;row?:unknown;count?:number;sha256?:string;last_value?:unknown;is_called?:unknown};
async function inspectBackup(path:string,onRow?:(table:Table,row:Record<string,unknown>)=>Promise<void>):Promise<Map<Table,{lastValue:string;isCalled:boolean}>>{
 const hash=createHash('sha256');const seen=new Set<Table>();let active:Table|undefined;let count=0;let header=false,footer=false;let required:readonly string[]=tables;
 const sequences=new Map<Table,{lastValue:string;isCalled:boolean}>();
 const lines=createInterface({input:createReadStream(path,{encoding:'utf8'}),crlfDelay:Infinity});
 for await(const line of lines){if(footer)throw new Error('Backup contains data after footer');let item:BackupLine;
  try{item=JSON.parse(line) as BackupLine;}catch{throw new Error('Invalid backup JSON');}
  if(item.type==='footer'){if(!header||active||seen.size!==required.length||sequences.size!==2||item.sha256!==hash.digest('hex'))throw new Error('Incomplete or corrupt backup');footer=true;continue;}
  hash.update(line+'\n');
  if(item.type==='header'){if(header||(item.version!==1&&item.version!==2&&item.version!==3&&item.version!==4&&item.version!==5&&item.version!==6&&item.version!==7&&item.version!==8&&item.version!==9&&item.version!==10&&item.version!==11&&item.version!==12&&item.version!==13&&item.version!==14&&item.version!==15&&item.version!==16))throw new Error('Unsupported backup header');required=item.version===1?legacyTables:item.version===2?version2Tables:item.version===3?version3Tables:item.version<=6?version6Tables:item.version<=9?version9Tables:item.version===10?version10Tables:item.version===11?version11Tables:item.version<=14?version14Tables:item.version===15?version15Tables:tables;header=true;continue;}
  if(!header||!isTable(item.table)||!required.includes(item.table))throw new Error('Invalid backup table');
  if(item.type==='row'){
   if(seen.has(item.table)||(active && active!==item.table)||!item.row||typeof item.row!=='object'||Array.isArray(item.row))throw new Error('Invalid backup row');
   active=item.table;count++;if(onRow)await onRow(item.table,item.row as Record<string,unknown>);
  }else if(item.type==='table_end'){
   if(seen.has(item.table)||(active && active!==item.table)||item.count!==count)throw new Error('Invalid backup table count');
   seen.add(item.table);active=undefined;count=0;
  }else if(item.type==='sequence'){
   if(active||seen.size!==required.length||!['punishments','events'].includes(item.table)||sequences.has(item.table)||typeof item.last_value!=='string'||!/^\d+$/.test(item.last_value)||typeof item.is_called!=='boolean')throw new Error('Invalid backup sequence');
   sequences.set(item.table,{lastValue:item.last_value,isCalled:item.is_called});
  }else throw new Error('Invalid backup record');
 }
 if(!footer)throw new Error('Incomplete backup');
 return sequences;
}

export async function performMaintenance(sql:SQL,directory:string,now=Date.now()):Promise<string>{
 const cutoff=oneMonthBefore(now);await sql.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
 try{
  await sql.query('SET LOCAL search_path TO bot_private');
  for(const table of tables){const result=await sql.query('SELECT row_security_active($1::regclass) AS active',[`bot_private.${table}`]);if(result.rows[0]?.active!==false)throw new Error(`Cannot verify full backup access for ${table}`);}
  await verifySchema(sql);
  const path=await writeBackup(sql,directory,now);
  await sql.query('DELETE FROM gacha_exchanges WHERE created_at<$1',[cutoff]);
  await sql.query('DELETE FROM point_grants WHERE created_at<$1',[cutoff]);
  await sql.query('DELETE FROM coin_transfers WHERE created_at<$1',[cutoff]);
  await sql.query('DELETE FROM message_letters WHERE created_at<$1',[cutoff]);
  await sql.query('DELETE FROM voice_invite_cooldowns WHERE created_at<$1',[cutoff]);
  await sql.query("DELETE FROM lottery_tickets t USING lottery_rounds r WHERE t.guild_id=r.guild_id AND t.draw_date=r.draw_date AND r.status IN ('settled','refunded','gap_ack') AND r.announcement='sent' AND r.completed_at<$1",[cutoff]);
  await sql.query("DELETE FROM lottery_rounds WHERE status IN ('settled','refunded','gap_ack') AND announcement='sent' AND completed_at<$1",[cutoff]);
  await sql.query("DELETE FROM gacha_draws WHERE status='refunded' AND created_at<$1",[cutoff]);
  await sql.query("DELETE FROM gacha_draws d WHERE d.status='done' AND d.created_at<$1 AND EXISTS (SELECT 1 FROM gacha_draws keep WHERE keep.guild_id=d.guild_id AND keep.status='done' AND keep.created_at<$1 AND keep.id<d.id AND keep.data::jsonb->>'roleId'=d.data::jsonb->>'roleId')",[cutoff]);
  await sql.query("UPDATE gacha_draws SET user_id='',data=jsonb_build_object('roleId',data::jsonb->>'roleId')::text WHERE status='done' AND created_at<$1 AND user_id<>''",[cutoff]);
  // Records from before completion timestamps existed get at least one more month.
  await sql.query('UPDATE punishments SET finished_at=$1 WHERE finished=1 AND finished_at IS NULL',[now]);
  await sql.query("UPDATE timed_bans SET finished_at=$1 WHERE status IN ('finished','changed') AND finished_at IS NULL",[now]);
  await sql.query("UPDATE moderation_operations SET resolved_at=$1 WHERE status IN ('done','cancelled') AND resolved_at IS NULL",[now]);
  await sql.query('UPDATE events SET recorded_at=$1 WHERE recorded_at IS NULL',[now]);
  await sql.query('UPDATE audit_events SET delivered_at=$1 WHERE delivered=1 AND delivered_at IS NULL',[now]);
  await sql.query(`DELETE FROM events e WHERE e.created_at<$1 AND e.recorded_at<$1 AND (e.expires_at IS NULL OR e.expires_at<$1)
   AND NOT EXISTS (SELECT 1 FROM moderation_operations o WHERE o.guild_id=e.guild_id AND o.user_id=e.user_id AND o.created_at=e.created_at AND (o.status IN ('pending','review') OR o.resolved_at IS NULL OR o.resolved_at >= $1))
   AND NOT EXISTS (SELECT 1 FROM audit_events a WHERE a.guild_id=e.guild_id AND a.user_id=e.user_id AND a.created_at=e.created_at AND a.delivered=0)
   AND (e.kind NOT IN ('แบน','หมดเวลา') OR e.expires_at IS NOT NULL)
   AND (e.kind <> 'หมดเวลา' OR (e.expires_at>=e.created_at AND e.recorded_at+(e.expires_at-e.created_at)<$1))
   AND (e.kind <> 'แบน' OR EXISTS (SELECT 1 FROM timed_bans b WHERE b.guild_id=e.guild_id AND b.user_id=e.user_id AND b.created_at=e.created_at AND b.status='finished' AND b.finished_at<$1))
   AND NOT EXISTS (SELECT 1 FROM timed_bans b WHERE b.guild_id=e.guild_id AND b.user_id=e.user_id AND b.created_at=e.created_at AND (b.status<>'finished' OR b.finished_at IS NULL OR b.finished_at >= $1))`,[cutoff]);
  await sql.query(`DELETE FROM punishments p WHERE p.finished=1 AND p.expires_at IS NOT NULL AND p.expires_at<$1 AND p.finished_at<$1
   AND NOT EXISTS (SELECT 1 FROM moderation_operations o WHERE o.guild_id=p.guild_id AND o.user_id=p.user_id AND o.role_id=p.role_id AND o.status IN ('pending','review'))`,[cutoff]);
  // Retain IDs as deduplication tombstones without older personal details.
  await sql.query("UPDATE audit_events a SET user_id='',moderator_id='',reason='',kind='' WHERE (a.user_id<>'' OR a.moderator_id<>'' OR a.reason<>'' OR a.kind<>'') AND a.delivered=1 AND a.delivered_at<$1 AND a.created_at<$1 AND (a.expires_at IS NULL OR a.expires_at<$1) AND NOT EXISTS (SELECT 1 FROM moderation_operations o WHERE o.guild_id=a.guild_id AND o.user_id=a.user_id AND o.created_at=a.created_at AND o.status IN ('pending','review'))",[cutoff]);
  await sql.query("UPDATE moderation_operations o SET user_id='',moderator_id='',reason='',role_id=NULL WHERE (o.user_id<>'' OR o.moderator_id<>'' OR o.reason<>'' OR o.role_id IS NOT NULL) AND o.status IN ('done','cancelled') AND o.resolved_at<$1 AND (o.expires_at IS NULL OR o.expires_at<$1) AND NOT (o.kind IN ('ban','role','timeout') AND o.expires_at IS NULL) AND (o.kind<>'timeout' OR (o.expires_at>=o.created_at AND o.resolved_at+(o.expires_at-o.created_at)<$1)) AND NOT EXISTS (SELECT 1 FROM timed_bans b WHERE b.id=o.id AND (b.status<>'finished' OR b.finished_at IS NULL OR b.finished_at >= $1)) AND NOT EXISTS (SELECT 1 FROM punishments p WHERE p.guild_id=o.guild_id AND p.user_id=o.user_id AND (p.finished=0 OR p.finished_at IS NULL OR p.finished_at >= $1))",[cutoff]);
  await sql.query("UPDATE timed_bans b SET user_id='',moderator_id='',reason='' WHERE (b.user_id<>'' OR b.moderator_id<>'' OR b.reason<>'') AND b.status='finished' AND b.finished_at<$1 AND NOT EXISTS (SELECT 1 FROM events e WHERE e.guild_id=b.guild_id AND e.user_id=b.user_id AND e.created_at=b.created_at AND e.kind='แบน')",[cutoff]);
  await sql.query('COMMIT');return path;
 }catch(error){await sql.query('ROLLBACK').catch(()=>{});throw error;}
}

export async function restoreBackup(sql:SQL,path:string):Promise<void>{
 await inspectBackup(path);
 await sql.query('BEGIN');
 try{
  await sql.query(`LOCK TABLE ${tables.map(table=>`bot_private.${table}`).join(',')} IN ACCESS EXCLUSIVE MODE`);
  await verifySchema(sql);
  for(const table of tables){const result=await sql.query(`SELECT 1 FROM bot_private.${table} LIMIT 1`);if(result.rows.length)throw new Error('Restore target must be empty');}
  for(const table of tables)await sql.query(`ALTER TABLE bot_private.${table} ENABLE ROW LEVEL SECURITY`);
  const columns=new Map<Table,Set<string>>();
  for(const table of tables){const result=await sql.query("SELECT column_name FROM information_schema.columns WHERE table_schema='bot_private' AND table_name=$1",[table]);columns.set(table,new Set(result.rows.map(row=>String(row.column_name))));}
  const sequences=await inspectBackup(path,async(table,row)=>{
   const keys=Object.keys(row);if(!keys.length||keys.some(key=>!columns.get(table)?.has(key)))throw new Error('Backup schema does not match restore database');
   await sql.query(`INSERT INTO bot_private.${table} (${keys.map(key=>'"'+key.replaceAll('"','""')+'"').join(',')}) VALUES (${keys.map((_,i)=>'$'+(i+1)).join(',')})`,keys.map(key=>row[key]));
  });
  const clock=await sql.query('SELECT floor(extract(epoch from clock_timestamp())*1000)::bigint AS now_ms');const restoreNow=Number(clock.rows[0]?.now_ms);if(!Number.isSafeInteger(restoreNow))throw new Error('Invalid database clock');
  const lotterySettings=await sql.query('SELECT guild_id,channel_id,created_at FROM bot_private.lottery_settings');
  for(const setting of lotterySettings.rows){const last=(await sql.query('SELECT MAX(cutoff)::text AS cutoff FROM bot_private.lottery_rounds WHERE guild_id=$1',[setting.guild_id])).rows[0]?.cutoff;let next=last===null||last===undefined?lotteryRound(Number(setting.created_at)).cutoff:Number(last)+86400000;
   if(!Number.isSafeInteger(next)||(restoreNow-next)/86400000>3660)throw new Error('Lottery restore gap is too large');
   while(next<=restoreNow){const date=new Date(next+7*3600000).toISOString().slice(0,10);await sql.query("INSERT INTO bot_private.lottery_rounds(guild_id,draw_date,cutoff,channel_id,status,announcement) VALUES($1,$2,$3,$4,'gap','review') ON CONFLICT DO NOTHING",[setting.guild_id,date,next,setting.channel_id]);next+=86400000;}
  }
  // Purchases after the snapshot may be missing even when the cutoff is still in the future.
  await sql.query("UPDATE bot_private.lottery_rounds SET status='recovery',announcement='review' WHERE status IN ('open','drawn')");
  // Discord effects after a snapshot cannot be inferred from restored rows.
  await sql.query("UPDATE bot_private.quiz_rounds SET announcement='review' WHERE announcement IN ('pending','sending')");
  await sql.query("UPDATE bot_private.quiz_role_operations SET state='review' WHERE state='pending'");
  for(const kind of ['permanent','weekly'] as const)await sql.query(`INSERT INTO bot_private.quiz_role_operations(id,guild_id,user_id,role_id,kind,week,job_id,state) SELECT 'restore:' || id || ':${kind}',guild_id,user_id,reward::jsonb->>'${kind}Role','${kind}',week,id,'review' FROM bot_private.quiz_reward_jobs WHERE ${kind}_state='pending' AND reward::jsonb->>'${kind}Role' IS NOT NULL ON CONFLICT DO NOTHING`);
  await sql.query("INSERT INTO bot_private.quiz_role_operations(id,guild_id,user_id,role_id,kind,week,job_id,state) SELECT 'restore:owned:' || jsonb_build_array(guild_id,user_id,role_id)::text,guild_id,user_id,role_id,'remove',week,NULL,'review' FROM bot_private.quiz_weekly_roles ON CONFLICT DO NOTHING");
  // A restored snapshot cannot prove what Discord received after the backup.
  await sql.query("UPDATE bot_private.lottery_rounds SET announcement='review' WHERE status='settled' AND announcement IN ('pending','sending')");
  for(const table of ['punishments','events'] as const){const sequence=sequences.get(table)!;await sql.query(`SELECT setval(pg_get_serial_sequence('bot_private.${table}','id'),GREATEST($1::bigint,COALESCE((SELECT MAX(id) FROM bot_private.${table}),1)),($2::boolean OR EXISTS(SELECT 1 FROM bot_private.${table})))`,[sequence.lastValue,sequence.isCalled]);}
  await sql.query('COMMIT');
 }catch(error){await sql.query('ROLLBACK').catch(()=>{});throw error;}
}
