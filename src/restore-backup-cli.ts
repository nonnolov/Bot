import pg from 'pg';
import {secureDatabaseUrl} from './database-url.js';
import {databaseTlsOptions} from './database-tls.js';
import {PostgresStore} from './postgres-store.js';
import {restoreBackup} from './retention.js';

const path=process.argv[2];
if(!path || !process.argv.includes('--empty-database'))throw new Error('Usage: npm run backup:restore -- <backup.jsonl> --empty-database');
if(!process.env.DATABASE_URL)throw new Error('Set DATABASE_URL');
const client=new pg.Client({connectionString:secureDatabaseUrl(process.env.DATABASE_URL),ssl:databaseTlsOptions(process.env.SUPABASE_CA_CERT),connectionTimeoutMillis:15000});
try{
 await client.connect();
 const lock=await client.query('SELECT pg_try_advisory_lock($1,$2) AS acquired',[1566438,560707462]);
 if(!lock.rows[0]?.acquired)throw new Error('Stop the bot before restoring');
 const sql={query:(text:string,params?:any[])=>client.query(text,params)};
 await PostgresStore.create(sql);
 await restoreBackup(sql,path);console.log('Backup restored');
}finally{await client.end().catch(()=>{});}
