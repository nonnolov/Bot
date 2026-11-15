import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rankQuizScores} from '../src/quiz-leaderboard.js';
test('ranks by score then earliest time at final score and limits to ten',()=>{const rows=Array.from({length:12},(_,i)=>({user:String(i),score:100,achievedAt:100-i}));const result=rankQuizScores(rows);assert.equal(result.length,10);assert.equal(result[0].user,'11');assert.equal(result[9].user,'2');});
test('higher scores outrank earlier lower scores',()=>{const result=rankQuizScores([{user:'a',score:100,achievedAt:1},{user:'b',score:120,achievedAt:100}]);assert.equal(result[0].user,'b');});
