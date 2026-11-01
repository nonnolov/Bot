import {test} from 'node:test';
import assert from 'node:assert/strict';
import {punishmentModal, actionPicker} from '../src/punishment-ui.js';
test('action picker offers the four moderation actions',()=>{
 const data=actionPicker('123','456').components[0].toJSON().components[0];
 if(data.type!==3) throw new Error('expected select');
 assert.deepEqual(data.options.map(x=>x.value),['role','timeout','kick','ban']);
});
test('only role punishment has the configured role selection',()=>{
 const roles=[{id:'101',name:'ใบเหลือง'},{id:'102',name:'ใบแดง'}];
 const role=punishmentModal('123','456','role',roles).toJSON();
 assert.equal(role.components.length,3);
 const first=role.components[0];
 if(first.type!==18 || first.component.type!==3) throw new Error('expected select label');
 assert.deepEqual(first.component.options.map(x=>x.value),['101','102']);
 assert.equal(first.component.required,true);
 for(const action of ['timeout','ban']) assert.equal(punishmentModal('123','456',action,roles).toJSON().components.length,2);
 assert.throws(()=>punishmentModal('123','456','role',[]));
});

test('kick form contains reason without duration',()=>{
 const modal=punishmentModal('123','456','kick',[]).toJSON();
 assert.equal(modal.components.length,1);
 const label=modal.components[0];
 if(label.type!==18 || label.component.type!==4) throw new Error('expected reason input');
 assert.equal(label.component.custom_id,'reason');
});
test('duration guidance matches the selected punishment',()=>{
 const roles=[{id:'101',name:'ใบเหลือง'}];
 const expected={role:'เว้นว่างไว้หากต้องการลงโทษถาวร',timeout:'ต้องระบุเวลา สูงสุด 28 วัน',ban:'ระบุเวลาแบน หรือเว้นว่างไว้สำหรับแบนถาวร'};
 for(const [action,description] of Object.entries(expected)){
  const fields=punishmentModal('123','456',action,roles).toJSON().components;
  const label=fields.at(-1);
  if(!label || label.type!==18)throw new Error('expected duration label');
  assert.equal(label.description,description);
 }
});
