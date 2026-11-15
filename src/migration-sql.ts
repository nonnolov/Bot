import type {DatabaseSync} from 'node:sqlite';
import {schema} from './postgres-store.js';
import {tables} from './migrate.js';
function literal(value:unknown,kind:'text'|'integer'|'bigint'):string {
 if(value===null)return `NULL::${kind}`;
 if(kind==='text'){if(typeof value!=='string'||value.includes('\0'))throw new Error('Unsupported text value in snapshot');return `'${value.replaceAll("'","''")}'::text`;}
 if(typeof value!=='number'||!Number.isSafeInteger(value))throw new Error('Unsafe numeric value in snapshot');
 return `${value}::${kind}`;
}
function typeFor(table:string,column:string):'text'|'integer'|'bigint'{
 if(column==='finished'||column==='delivered')return 'integer';
 if(column==='created_at'||column==='expires_at'||(column==='id'&&(table==='punishments'||table==='events')))return 'bigint';
 return 'text';
}
export function generateMigrationSql(source:DatabaseSync):string {
 const out=["BEGIN;", "SET LOCAL standard_conforming_strings = on;", "DO $guard$ BEGIN IF NOT pg_try_advisory_xact_lock(1566438,560707462) THEN RAISE EXCEPTION 'A bot instance holds the database lock'; END IF; END $guard$;", 'CREATE SCHEMA IF NOT EXISTS bot_private;', 'REVOKE ALL ON SCHEMA bot_private FROM PUBLIC;', 'SET LOCAL search_path TO bot_private;',schema];
 for(const table of ['migration_state','moderation_operations','voice_rates','voice_accounts','bot_admin_roles','gacha_settings','gacha_exchanges','coin_transfers','gacha_pity','gacha_draws','lottery_settings','lottery_rounds','lottery_tickets','point_grants','message_letters','voice_invite_settings','voice_invite_cooldowns','staff_application_settings','quiz_settings','quiz_questions','quiz_players','quiz_sessions','quiz_scores','quiz_rounds','quiz_reward_jobs','quiz_weekly_roles','quiz_role_operations',...Object.keys(tables)])out.push(`DO $guard$ BEGIN IF EXISTS (SELECT 1 FROM ${table}) THEN RAISE EXCEPTION 'Target table ${table} is not empty'; END IF; END $guard$;`);
 for(const [table,columns] of Object.entries(tables)){
  const fields=columns.join(',');const rows=source.prepare(`SELECT ${fields} FROM ${table}`).all() as Record<string,unknown>[];
  const values=rows.map(row=>`(${columns.map(c=>literal(row[c],typeFor(table,c))).join(',')})`);
  if(values.length){
   const valueSql=values.join(',\n');const expected=`migration_expected_${table}`;
   out.push(`CREATE TEMP TABLE ${expected} (LIKE bot_private.${table}) ON COMMIT DROP;`);
   out.push(`INSERT INTO ${expected} (${fields}) VALUES ${valueSql};`);
   out.push(`INSERT INTO ${table} (${fields}) SELECT ${fields} FROM ${expected};`);
   out.push(`DO $verify$ BEGIN IF EXISTS ((SELECT ${fields} FROM ${table} EXCEPT ALL SELECT ${fields} FROM ${expected}) UNION ALL (SELECT ${fields} FROM ${expected} EXCEPT ALL SELECT ${fields} FROM ${table})) THEN RAISE EXCEPTION 'Verification failed for ${table}'; END IF; END $verify$;`);
  } else out.push(`DO $verify$ BEGIN IF EXISTS (SELECT 1 FROM ${table}) THEN RAISE EXCEPTION 'Verification failed for ${table}'; END IF; END $verify$;`);
 }
 for(const table of ['punishments','events'])out.push(`SELECT setval(pg_get_serial_sequence('${table}','id'),COALESCE(MAX(id),1),COUNT(*)>0) FROM ${table};`);
 out.push('INSERT INTO migration_state(id,completed_at) VALUES(1, (extract(epoch from clock_timestamp()) * 1000)::bigint);','COMMIT;');
 return out.join('\n');
}
