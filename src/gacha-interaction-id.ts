export function assertFreshInteraction(id:string,now=Date.now()){
 if(!/^\d{17,20}$/.test(id)||!Number.isSafeInteger(now))throw new Error('รหัสรายการไม่ถูกต้อง');
 const timestamp=Number((BigInt(id)>>22n)+1420070400000n);
 if(!Number.isSafeInteger(timestamp)||timestamp<now-86400000||timestamp>now+300000)throw new Error('รหัสรายการหมดอายุหรือเวลาเครื่องไม่ถูกต้อง');
}
