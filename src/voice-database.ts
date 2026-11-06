import pg from 'pg';
import {secureDatabaseUrl} from './database-url.js';
import {databaseTlsOptions} from './database-tls.js';
import {VoicePointsStore} from './voice-points-store.js';

export async function connectVoiceDatabase(url:string,onLost:()=>void){
 const pool=new pg.Pool({connectionString:secureDatabaseUrl(url),ssl:databaseTlsOptions(process.env.SUPABASE_CA_CERT),max:4,connectionTimeoutMillis:15000,statement_timeout:10000,query_timeout:15000,lock_timeout:5000,idleTimeoutMillis:30000});
 let closing=false;pool.on('error',()=>{if(!closing)onLost();});
 try{await pool.query('SELECT 1 FROM bot_private.voice_rates LIMIT 0');}
 catch(error){closing=true;await pool.end().catch(()=>{});throw error;}
 return {store:new VoicePointsStore({query:(text,params)=>pool.query(text,params)}),close:async()=>{closing=true;await pool.end();}};
}
