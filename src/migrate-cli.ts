import {DatabaseSync,backup} from 'node:sqlite';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {migrateSnapshot} from './migrate.js';
import {secureDatabaseUrl} from './database-url.js';
import {databaseTlsOptions} from './database-tls.js';
import pg from 'pg';
const source=process.env.SQLITE_PATH ?? './data/moderation.sqlite';
if(!process.argv.includes('--writer-stopped'))throw new Error('Stop the old bot, then pass --writer-stopped');
if(!existsSync(source))throw new Error('SQLite source file not found');
if(!process.env.DATABASE_URL)throw new Error('Set DATABASE_URL');
const secureUrl=secureDatabaseUrl(process.env.DATABASE_URL);
const temp=mkdtempSync(join(tmpdir(),'discord-snapshot-'));const snapshot=join(temp,'snapshot.sqlite');
let input:DatabaseSync|undefined;const client=new pg.Client({connectionString:secureUrl,ssl:databaseTlsOptions(process.env.SUPABASE_CA_CERT),connectionTimeoutMillis:15000});
try{
 const sourceDb=new DatabaseSync(source,{readOnly:true});try{await backup(sourceDb,snapshot);}finally{sourceDb.close();}
 input=new DatabaseSync(snapshot,{readOnly:true});await client.connect();
 const lock=await client.query('SELECT pg_try_advisory_lock($1,$2) AS acquired',[1566438,560707462]);if(!lock.rows[0]?.acquired)throw new Error('A bot instance holds the database lock');
 const {PostgresStore}=await import('./postgres-store.js');const sql={query:(text:string,params?:any[])=>client.query(text,params)};await PostgresStore.create(sql);
 const counts=await migrateSnapshot(input,sql);console.log('Migration verified:',JSON.stringify(counts));
}finally{input?.close();await client.end().catch(()=>{});rmSync(temp,{recursive:true,force:true});}
