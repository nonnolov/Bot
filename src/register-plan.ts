export function planRegistration(existing:{id:string;name:string;type?:number}[],desired:{name:string}[]){
 return desired.map(command=>{const matches=existing.filter(x=>x.name===command.name&&(x.type??1)===1);if(matches.length>1)throw new Error(`Ambiguous command: ${command.name}`);return {name:command.name,id:matches[0]?.id??null};});
}
