const thaiDate = new Intl.DateTimeFormat('th-TH', {timeZone:'Asia/Bangkok',dateStyle:'long',timeStyle:'short'});
export const discordTime=(n:number|null):string=>n===null?'ถาวร':`${thaiDate.format(new Date(n))} น.`;
export const punishmentTimes=(p:{created_at:number;expires_at:number|null})=>({started:discordTime(p.created_at),expires:discordTime(p.expires_at)});
