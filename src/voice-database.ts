import pg from 'pg';
import {secureDatabaseUrl} from './database-url.js';
import {databaseTlsOptions} from './database-tls.js';
import {VoicePointsStore} from './voice-points-store.js';
import type {SQL} from './postgres-store.js';

export async function connectVoiceDatabase(url:string,onLost:()=>void){
 const pool=new pg.Pool({connectionString:secureDatabaseUrl(url),ssl:databaseTlsOptions(process.env.SUPABASE_CA_CERT),max:4,connectionTimeoutMillis:15000,statement_timeout:10000,query_timeout:15000,lock_timeout:5000,idleTimeoutMillis:30000});
 let closing=false;pool.on('error',()=>{if(!closing)onLost();});
 try{await pool.query('SELECT 1 FROM bot_private.voice_rates LIMIT 0');}
 catch(error){closing=true;await pool.end().catch(()=>{});throw error;}
 const transaction=async<T>(fn:(sql:SQL)=>Promise<T>):Promise<T>=>{const client=await pool.connect();let destroy=false;try{await client.query('BEGIN');const result=await fn({query:(text,params)=>client.query(text,params)});await client.query('COMMIT');return result;}catch(error){try{await client.query('ROLLBACK');}catch{destroy=true;}throw error;}finally{client.release(destroy);}};
 return {store:new VoicePointsStore({query:(text,params)=>pool.query(text,params)}),transaction,close:async()=>{closing=true;await pool.end();}};
}
