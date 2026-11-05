import pg from 'pg';
import {join} from 'node:path';
import {secureDatabaseUrl} from './database-url.js';
import {databaseTlsOptions} from './database-tls.js';
import {performMaintenance} from './retention.js';

// Windows stores backups on the user's computer; cloud filesystems may be temporary.
export function startBackupScheduler(databaseUrl:string){
 if(process.platform!=='win32' || process.env.RENDER){console.log('Automatic local backups disabled: a persistent Windows host is required');return;}
 let running=false;
 const run=async()=>{
  if(running)return;running=true;
  let client:pg.Client|undefined;
  try{
   client=new pg.Client({connectionString:secureDatabaseUrl(databaseUrl),ssl:databaseTlsOptions(process.env.SUPABASE_CA_CERT),connectionTimeoutMillis:15000,keepAlive:true});
   client.on('error',()=>console.error('Backup database connection lost'));
   await client.connect();
   const result=await client.query("SELECT floor(extract(epoch FROM clock_timestamp())*1000)::bigint AS now_ms");
   const now=Number(result.rows[0]?.now_ms);if(!Number.isSafeInteger(now))throw new Error('Invalid database clock');
   const path=await performMaintenance({query:(text,params)=>client!.query(text,params)},join(process.cwd(),'data','backups'),now);
   console.log(`Backup verified; history maintenance completed: ${path}`);
  }catch(error){console.error('Backup or history maintenance failed; check the backup and database before retrying:',error instanceof Error?error.message:'unknown error');}
  finally{if(client)await client.end().catch(()=>{});running=false;}
 };
 setTimeout(()=>{void run();},30_000).unref();setInterval(()=>{void run();},24*60*60_000).unref();
}
