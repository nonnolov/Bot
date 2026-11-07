const offset=7*60*60*1000;
export function lotteryRound(now:number){
 if(!Number.isSafeInteger(now))throw new Error('เวลาไม่ถูกต้อง');
 const local=new Date(now+offset);if(!Number.isFinite(local.getTime()))throw new Error('เวลาไม่ถูกต้อง');
 let cutoff=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate(),20)-offset;
 if(now>=cutoff)cutoff+=86400000;
 return {date:new Date(cutoff+offset).toISOString().slice(0,10),cutoff};
}
export function lotteryNumber(value:string){if(!/^\d{2}$/.test(value))throw new Error('เลขลอตเตอรี่ต้องเป็นตัวเลข 2 หลัก 00–99');return value;}
