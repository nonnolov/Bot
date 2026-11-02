import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {PGlite} from '@electric-sql/pglite';
import {Store} from '../src/store.js';
import {generateMigrationSql} from '../src/migration-sql.js';
import {PostgresStore} from '../src/postgres-store.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
test('SQL editor import preserves hostile-looking text and refuses a second import',async()=>{
 const dir=mkdtempSync('/tmp/bot-sql-test-');const path=join(dir,'db.sqlite');const src=new Store(path);
 src.configure('g','log',['r']);src.add('g','u','r','m',"เหตุผล '); $verify$; DROP TABLE config; --",100,200);src.close();
 const input=new DatabaseSync(path,{readOnly:true});const sql=new PGlite();
 try{
  const script=generateMigrationSql(input);await sql.exec(script);
  const db=await PostgresStore.create(sql);const active=await db.active('g','u',150);
  assert.equal(active[0].reason,"เหตุผล '); $verify$; DROP TABLE config; --");assert.equal(await db.isMigrated(),true);
  await assert.rejects(sql.exec(script));
 }finally{input.close();await sql.close();rmSync(dir,{recursive:true,force:true});}
});
