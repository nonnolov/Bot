export type QuizStanding={user:string;score:number;achievedAt:number};
export function rankQuizScores(rows:readonly QuizStanding[]):QuizStanding[]{
 if(rows.some(row=>!row.user||!Number.isSafeInteger(row.score)||row.score<0||!Number.isSafeInteger(row.achievedAt)))throw new Error('Invalid quiz standing');
 if(new Set(rows.map(row=>row.user)).size!==rows.length)throw new Error('Duplicate quiz player');
 return [...rows].sort((a,b)=>b.score-a.score||a.achievedAt-b.achievedAt||a.user.localeCompare(b.user)).slice(0,10);
}
