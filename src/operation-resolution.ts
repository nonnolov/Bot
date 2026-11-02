export function roleResolutionMode(expires:number|null,now:number,memberHasRole:boolean|null):'history'|'active'{
 if(expires!==null && expires<=now)return 'history';
 if(memberHasRole===false)throw new Error('สมาชิกยังไม่มียศนี้ กรุณาตรวจสอบ Discord ก่อนยืนยัน');
 return 'active';
}
