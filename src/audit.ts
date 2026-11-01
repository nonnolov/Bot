export function classifyAudit(action:number,changes:readonly {key:string;new?:unknown}[],created:number):{kind:string;expires:number|null}|null {
 if(action===23)return {kind:'ปลดแบน',expires:null};
 if(action===20)return {kind:'เตะ',expires:null};
 if(action===24){const value=changes.find(c=>c.key==='communication_disabled_until')?.new;if(typeof value!=='string')return null;const expires=Date.parse(value);if(Number.isFinite(expires)&&expires>created)return {kind:'หมดเวลา',expires};}
 return null;
}
