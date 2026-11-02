import pg from 'pg';
import {PostgresStore} from './postgres-store.js';
import {secureDatabaseUrl} from './database-url.js';
import {databaseTlsOptions} from './database-tls.js';
import {watchConnection} from './heartbeat.js';
const {Client}=pg;
export async function connectDatabase(url:string,onLost:()=>void){
 const secureUrl=secureDatabaseUrl(url);
 const client=new Client({connectionString:secureUrl,ssl:databaseTlsOptions(process.env.SUPABASE_CA_CERT),connectionTimeoutMillis:15000,keepAlive:true});
 await client.connect();
 try {const lock=await client.query('SELECT pg_try_advisory_lock($1,$2) AS acquired',[1566438,560707462]);if(!lock.rows[0]?.acquired)throw new Error('Another bot instance holds the database lock');const store=await PostgresStore.create({query:(text,params)=>client.query(text,params)});if(!await store.isMigrated())throw new Error('Database migration has not been completed');let closing=false;const lost=()=>{if(!closing){closing=true;onLost();}};client.on('error',lost);client.on('end',lost);const watch=watchConnection(()=>client.query('SELECT 1'),lost);return {store,check:async()=>{if(closing)return false;await client.query('SELECT 1');return true;},close:async()=>{closing=true;watch.stop();await client.end();}};}catch(e){await client.end();throw e;}
}
