const DAY=86_400_000, WEEK=7*DAY, BANGKOK=7*3_600_000;
// Sunday 20:00 in Bangkok, expressed as a UTC epoch.
const EPOCH=Date.UTC(1970,0,4,13);
export function quizScore(correct:boolean,elapsedMs:number):number{
 if(!Number.isFinite(elapsedMs)||elapsedMs<0)throw new Error('Invalid response time');
 if(!correct||elapsedMs>30_000)return 0;
 return elapsedMs<=10_000?150:elapsedMs<=20_000?120:100;
}
export function quizWeek(now:number){if(!Number.isFinite(now))throw new Error('Invalid time');const start=EPOCH+Math.floor((now-EPOCH)/WEEK)*WEEK;return {start,end:start+WEEK};}
export function quizDay(now:number){if(!Number.isFinite(now))throw new Error('Invalid time');return new Date(now+BANGKOK).toISOString().slice(0,10);}
