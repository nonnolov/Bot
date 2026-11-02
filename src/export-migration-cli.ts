import {DatabaseSync,backup} from 'node:sqlite';
import {existsSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateMigrationSql} from './migration-sql.js';
const source=process.env.SQLITE_PATH ?? './data/moderation.sqlite';
const output=process.env.MIGRATION_SQL_PATH ?? './data/migration-supabase.sql';
if(!process.argv.includes('--writer-stopped'))throw new Error('Stop the old bot, then pass --writer-stopped');
if(!existsSync(source))throw new Error('SQLite source file not found');
if(existsSync(output))throw new Error('Output file already exists; choose a new MIGRATION_SQL_PATH');
const temp=mkdtempSync(join(tmpdir(),'discord-snapshot-'));const snapshot=join(temp,'snapshot.sqlite');let input:DatabaseSync|undefined;
try{
 const sourceDb=new DatabaseSync(source,{readOnly:true});try{await backup(sourceDb,snapshot);}finally{sourceDb.close();}
 input=new DatabaseSync(snapshot,{readOnly:true});const sql=generateMigrationSql(input);
 writeFileSync(output,sql,{encoding:'utf8',mode:0o600,flag:'wx'});
 console.log('Private migration script created; do not post it publicly or commit it');
}finally{input?.close();rmSync(temp,{recursive:true,force:true});}
