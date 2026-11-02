import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {PGlite} from '@electric-sql/pglite';
import {Store} from '../src/store.js';
import {PostgresStore} from '../src/postgres-store.js';
import {migrateSnapshot} from '../src/migrate.js';
test('migration preserves configuration, punishments, bans, staff and audit, and rejects a nonempty target',async()=>{
 const sourceFile='/tmp/test-migrate-'+crypto.randomUUID()+'.sqlite';const source=new Store(sourceFile);source.configure('g','log',['r']);source.addStaffRole('g','staff');source.add('g','u','r','m','reason',100,200);source.addTimedBan('ban','g','u','m','reason',100,200);source.recordAudit('audit','g','u','เตะ','m','reason',100,null);source.close();
 const input=new DatabaseSync(sourceFile,{readOnly:true});const pg=new PGlite();const target=await PostgresStore.create(pg);
 try{await migrateSnapshot(input,pg);assert.equal((await target.active('g','u',150)).length,1);assert.equal((await target.dueBans(200)).length,1);assert.deepEqual(await target.staffRoles('g'),['staff']);assert.equal((await target.pendingAudits()).length,1);await target.add('g','u2','r','m','new',101,201);assert.equal((await target.active('g','u2',150)).length,1);await assert.rejects(migrateSnapshot(input,pg),/not empty/);}finally{input.close();await pg.close();const {unlinkSync}=await import('node:fs');unlinkSync(sourceFile);}
});
test('database is marked ready only after verified migration',async()=>{
 const {mkdtempSync,rmSync}=await import('node:fs');const dir=mkdtempSync('/tmp/bot-migrate-');const path=dir+'/db.sqlite';const src=new Store(path);src.close();
 const input=new DatabaseSync(path,{readOnly:true});const pg=new PGlite();const target=await PostgresStore.create(pg);
 try{assert.equal(await target.isMigrated(),false);await migrateSnapshot(input,pg);assert.equal(await target.isMigrated(),true);}
 finally{input.close();await pg.close();rmSync(dir,{recursive:true,force:true});}
});
