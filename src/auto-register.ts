import {Routes} from 'discord.js';
import {planRegistration} from './register-plan.js';

type ExistingCommand = {id:string;name:string;type?:number};
type RegistrationApi = {
 get:(path:`/${string}`)=>Promise<unknown>;
 patch:(path:`/${string}`,options:{body:{name:string}})=>Promise<unknown>;
 post:(path:`/${string}`,options:{body:{name:string}})=>Promise<unknown>;
 delete:(path:`/${string}`)=>Promise<unknown>;
};
export async function registerGuildCommands(api:RegistrationApi,app:string,guild:string,desired:{name:string}[]){
 const path=Routes.applicationGuildCommands(app,guild);
 const existing=await api.get(path) as ExistingCommand[];
 const retired=new Set(['ซื้อลอตเตอรี่','เตะ','แบน']);
 for(const command of existing)if((command.type??1)===1 && retired.has(command.name) && !desired.some(item=>item.name===command.name))await api.delete(Routes.applicationGuildCommand(app,guild,command.id));
 for(const item of planRegistration(existing,desired)){
  const body=desired.find(command=>command.name===item.name)!;
  if(item.id) await api.patch(Routes.applicationGuildCommand(app,guild,item.id),{body});
  else await api.post(path,{body});
 }
}

export function createGuildRegistrar(register:(id:string)=>Promise<void>){
 const pending=new Map<string,Promise<void>>();
 return (id:string)=>{
  const current=pending.get(id);if(current)return current;
  const request=Promise.resolve().then(()=>register(id)).finally(()=>pending.delete(id));
  pending.set(id,request);return request;
 };
}
