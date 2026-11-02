export function parseDuration(input:string):number|null {
 const value=input.trim().toLowerCase(); if(!value)return null;
 const match=/^(\d+)\s*([mhd])?$/.exec(value);
 if(!match)throw new Error('ระบุเวลาเป็นตัวเลขนาที หรือใช้ m, h, d เช่น 30m, 2h, 7d');
 const minutes=Number(match[1])*({m:1,h:60,d:1440}[match[2] as 'm'|'h'|'d'] ?? 1);
 if(!Number.isSafeInteger(minutes)||minutes<1||minutes>5256000)throw new Error('ระยะเวลาต้องอยู่ระหว่าง 1 นาที ถึง 10 ปี');
 return minutes;
}
export function punishmentDurationSuffix(minutes:number|null):string {
 if(minutes===null)return '';
 const days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60),remaining=minutes%60;
 const parts=[days?`${days}วัน`:'',hours?`${hours}ชั่วโมง`:'',remaining?`${remaining}นาที`:''].filter(Boolean);
 return ` (${parts.join(' ')})`;
}
