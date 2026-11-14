import {randomInt} from 'node:crypto';
export function secureGachaRandom():number{return randomInt(2**32)/2**32;}
export type GachaTier={id:string;weight:number;rank:number;roles:string[];allowPermissions?:boolean};
export function drawGacha(tiers:GachaTier[],misses:number,limit:number,minimumRank:number,random:()=>number){
 if(!Number.isSafeInteger(misses)||misses<0||!Number.isSafeInteger(limit)||limit<1||!Number.isSafeInteger(minimumRank)||tiers.length===0||tiers.some(t=>!t.id||!Number.isSafeInteger(t.weight)||t.weight<0||!Number.isSafeInteger(t.rank)||t.roles.length===0||t.roles.some(role=>!role))||new Set(tiers.map(t=>t.id)).size!==tiers.length||new Set(tiers.flatMap(t=>t.roles)).size!==tiers.reduce((s,t)=>s+t.roles.length,0)||tiers.reduce((s,t)=>s+t.weight,0)!==10000||!tiers.some(t=>t.rank>=minimumRank&&t.weight>0))throw new Error('การตั้งค่า Tier หรือการันตีไม่ถูกต้อง');
 const guaranteed=misses>=limit-1,eligible=guaranteed?tiers.filter(t=>t.rank>=minimumRank):tiers,total=eligible.reduce((s,t)=>s+t.weight,0);
 const next=()=>{const v=random();if(!Number.isFinite(v)||v<0||v>=1)throw new Error('Invalid random number');return v;};
 let n=next()*total;let tier=eligible[eligible.length-1];for(const t of eligible){n-=t.weight;if(n<0){tier=t;break;}}
 const role=tier.roles[Math.floor(next()*tier.roles.length)];
 return {tierId:tier.id,roleId:role,guaranteed,misses:tier.rank>=minimumRank?0:misses+1,rate:tier.weight};
}
