import {PermissionFlagsBits} from 'discord.js';
export function tierPermissionMode(tier:{id:string;allowPermissions?:boolean}):'all'|'eclipse'|'none'{return tier.allowPermissions===true?'all':tier.allowPermissions===false?'none':tier.id.toLowerCase()==='eclipse'?'eclipse':'none';}
export function hasUnsafeRolePermissions(bits:bigint,tier=''){if(tier==='all')return false;const allowed=PermissionFlagsBits.ViewChannel|(tier.toLowerCase()==='eclipse'?PermissionFlagsBits.MuteMembers|PermissionFlagsBits.ManageMessages:0n);return (bits & ~allowed)!==0n;}
export function hasUnsafeRoleOverwrite(allowBits:Iterable<bigint>,tier=''){for(const bits of allowBits)if(hasUnsafeRolePermissions(bits,tier))return true;return false;}
export function gachaRoleIssue(v:{exists:boolean;everyone:boolean;managed:boolean;permissions:bigint;channelGrant:boolean;punishment:boolean;botManageRoles:boolean;botAbove:boolean;actorAbove:boolean;tier?:string}):string|null{
 if(!v.exists)return 'ไม่พบยศในเซิร์ฟเวอร์';
 if(v.everyone)return 'ไม่สามารถใช้ยศ @everyone';
 if(v.managed)return 'ยศนี้จัดการโดยบอทหรือแอปอื่น';
 if(hasUnsafeRolePermissions(v.permissions,v.tier))return 'ยศนี้มีสิทธิ์ระดับเซิร์ฟเวอร์นอกเหนือจากที่ Tier นี้อนุญาต กรุณาตรวจสิทธิ์ของยศ';
 if(v.channelGrant)return 'ยศนี้มีสิทธิ์นอกเหนือจากที่ Tier นี้อนุญาตในห้อง กรุณาตรวจสิทธิ์ห้องของยศ';
 if(v.punishment)return 'ยศนี้เป็นยศลงโทษหรือมีรายการลงโทษที่ยังไม่เสร็จ';
 if(!v.botManageRoles)return 'บอทไม่มีสิทธิ์จัดการยศ';
 if(!v.botAbove)return 'ยศนี้อยู่สูงกว่าหรือเท่ากับยศบอท';
 if(!v.actorAbove)return 'ยศนี้อยู่สูงกว่าหรือเท่ากับยศผู้ตั้งค่า';
 return null;
}
