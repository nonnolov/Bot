import {parseDuration} from './duration.js';
export function validatePunishment(action:string, duration:string, roleId:string|undefined):number|null {
 if(!['role','timeout','kick','ban'].includes(action))throw new Error('ประเภทการลงโทษไม่ถูกต้อง');
 const mins=parseDuration(duration);
 if(action==='role' && !roleId)throw new Error('กรุณาเลือกยศลงโทษที่ตั้งค่าไว้');
 if(action==='timeout' && (mins===null || mins>28*24*60))throw new Error('หมดเวลาผู้ใช้ต้องระบุเวลาไม่เกิน 28 วัน');
 if(action==='kick' && mins!==null)throw new Error('เตะไม่รองรับระยะเวลา กรุณาเว้นว่าง');
 return mins;
}
