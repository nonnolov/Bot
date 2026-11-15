import type {DatabaseSync} from 'node:sqlite';
import type {SQL} from './postgres-store.js';
export const tables={
 punishments:['id','guild_id','user_id','role_id','moderator_id','reason','created_at','expires_at','finished'],
 events:['id','guild_id','user_id','kind','moderator_id','reason','created_at','expires_at'],
 config:['guild_id','log_channel','rejoin_channel','roles','expiry_channel'],
 timed_bans:['id','guild_id','user_id','moderator_id','reason','created_at','expires_at','status'],
 staff_roles:['guild_id','role_id'],
 audit_events:['id','guild_id','user_id','kind','moderator_id','reason','created_at','expires_at','delivered']
} as const;
export async function migrateSnapshot(source:DatabaseSync,sql:SQL):Promise<Record<string,number>>{
 const counts:Record<string,number>={};await sql.query('BEGIN');
 try{
  for(const table of ['migration_state','moderation_operations','voice_rates','voice_accounts','bot_admin_roles','gacha_settings','gacha_exchanges','coin_transfers','gacha_pity','gacha_draws','lottery_settings','lottery_rounds','lottery_tickets','point_grants','message_letters','voice_invite_settings','voice_invite_cooldowns','staff_application_settings','quiz_settings','quiz_questions','quiz_players','quiz_sessions','quiz_scores','quiz_rounds','quiz_reward_jobs','quiz_weekly_roles','quiz_role_operations']){const existing=await sql.query(`SELECT COUNT(*) AS count FROM ${table}`);if(Number(existing.rows[0].count)!==0)throw new Error(`Target table ${table} is not empty`);}
  for(const [table,columns] of Object.entries(tables)){
   const existing=await sql.query(`SELECT COUNT(*) AS count FROM ${table}`);if(Number(existing.rows[0].count)!==0)throw new Error(`Target table ${table} is not empty`);
   const fields=columns.join(',');const rows=source.prepare(`SELECT ${fields} FROM ${table}`).all() as Record<string,unknown>[];
   for(const row of rows){const values=columns.map(c=>row[c]);await sql.query(`INSERT INTO ${table} (${fields}) VALUES (${columns.map((_,i)=>`$${i+1}`).join(',')})`,values);}
   const actual=await sql.query(`SELECT ${fields} FROM ${table}`);
   const normalize=(r:Record<string,unknown>)=>JSON.stringify(columns.map(c=>r[c]===null?null:String(r[c])));
   const expected=rows.map(normalize).sort(),received=actual.rows.map(normalize).sort();
   if(JSON.stringify(expected)!==JSON.stringify(received))throw new Error(`Verification failed for ${table}`);
   counts[table]=rows.length;
  }
  for(const table of ['punishments','events'])await sql.query(`SELECT setval(pg_get_serial_sequence('${table}','id'),COALESCE(MAX(id),1),COUNT(*)>0) FROM ${table}`);
  await sql.query('INSERT INTO migration_state(id,completed_at) VALUES(1,$1)',[Date.now()]);
  await sql.query('COMMIT');return counts;
 }catch(e){await sql.query('ROLLBACK');throw e;}
}
