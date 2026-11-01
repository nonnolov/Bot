export function banMatches(reason:string|null, id:string):boolean {
 return reason?.startsWith(`[timed-ban:${id}] `) ?? false;
}
