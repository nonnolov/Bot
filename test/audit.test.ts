import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyAudit} from '../src/audit.js';
import {Store} from '../src/store.js';
import {embed} from '../src/embed.js';
test('moderation log places the rainbow arrows before the requested fields',()=>{
 const description=embed('manual_moderation',{}).toJSON().description!;
 for(const field of ['__ผู้ดำเนินการ__','เหตุผล','เวลา','สิ้นสุด'])assert.ok(description.includes(`<:rainbowarrows:1223546513784045709> ${field}`));
});
test('classifies manual unban, kick, and timeout but skips unrelated changes',()=>{
 assert.equal(classifyAudit(23,[],100)?.kind,'ปลดแบน');
 assert.equal(classifyAudit(20,[],100)?.kind,'เตะ');
 assert.deepEqual(classifyAudit(24,[{key:'communication_disabled_until',new:'2030-01-01T00:00:00.000Z'}],100),{kind:'หมดเวลา',expires:1893456000000});
 assert.equal(classifyAudit(24,[{key:'nick',new:'test'}],100),null);
 assert.equal(classifyAudit(24,[{key:'communication_disabled_until',new:null}],100),null);
 assert.equal(classifyAudit(24,[{key:'communication_disabled_until',new:'broken'}],100),null);
});
test('same audit entry is recorded once and retains history',()=>{
 const db=new Store(':memory:');
 assert.equal(db.recordAudit('entry','guild','user','เตะ','admin','เหตุผล',100,null),true);
 assert.equal(db.recordAudit('entry','guild','user','เตะ','admin','เหตุผล',100,null),false);
 assert.equal(db.history('guild','user').length,1);
 assert.equal(db.pendingAudits().length,1);db.finishAudit('entry');assert.equal(db.pendingAudits().length,0);
 db.close();
});
