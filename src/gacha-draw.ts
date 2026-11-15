import {randomInt} from 'node:crypto';
export function secureGachaRandom():number{return randomInt(2**32)/2**32;}
export type GachaTier={id:string;weight:number;rank:number;roles:string[];allowPermissions?:boolean;maxMembers?:number};
export function drawGacha(tiers:GachaTier[],misses:number,limit:number,minimumRank:number,random:()=>number,excludedTiers:ReadonlySet<string>=new Set(),guaranteeSet?:ReadonlySet<string>){
 const isTarget=(tier:GachaTier)=>guaranteeSet?guaranteeSet.has(tier.id):tier.rank>=minimumRank;
 if(!Number.isSafeInteger(misses)||misses<0||!Number.isSafeInteger(limit)||limit<1||!Number.isSafeInteger(minimumRank)||tiers.length===0||tiers.some(t=>!t.id||!Number.isSafeInteger(t.weight)||t.weight<0||!Number.isSafeInteger(t.rank)||(t.maxMembers!==undefined&&(!Number.isSafeInteger(t.maxMembers)||t.maxMembers<0))||t.roles.length===0||t.roles.some(role=>!role))||new Set(tiers.map(t=>t.id)).size!==tiers.length||new Set(tiers.flatMap(t=>t.roles)).size!==tiers.reduce((s,t)=>s+t.roles.length,0)||tiers.reduce((s,t)=>s+t.weight,0)!==10000||(guaranteeSet!==undefined&&(guaranteeSet.size===0||[...guaranteeSet].some(id=>!tiers.some(t=>t.id===id))))||!tiers.some(t=>isTarget(t)&&t.weight>0))throw new Error('การตั้งค่า Tier หรือการันตีไม่ถูกต้อง');
 const guaranteed=misses>=limit-1,eligible=tiers.filter(t=>!excludedTiers.has(t.id)&&(!guaranteed||isTarget(t))),total=eligible.reduce((s,t)=>s+t.weight,0);
 if(total<=0)throw new Error('ไม่มี Tier ที่ยังมีที่ว่างสำหรับการสุ่มนี้');
 const next=()=>{const v=random();if(!Number.isFinite(v)||v<0||v>=1)throw new Error('Invalid random number');return v;};
 let n=next()*total;let tier=eligible[eligible.length-1];for(const t of eligible){n-=t.weight;if(n<0){tier=t;break;}}
 const role=tier.roles[Math.floor(next()*tier.roles.length)];
 return {tierId:tier.id,roleId:role,guaranteed,misses:isTarget(tier)?0:misses+1,rate:(excludedTiers.size||(guaranteed&&guaranteeSet!==undefined))?Math.round(tier.weight*10000/total):tier.weight};
}
