import {test} from 'node:test';
import assert from 'node:assert/strict';
import {quizScore,quizWeek,quizDay} from '../src/quiz-time.js';
test('quiz scoring respects response and timeout boundaries',()=>{for(const [ms,score] of [[0,150],[10000,150],[10001,120],[20000,120],[20001,100],[30000,100],[30001,0]] as const)assert.equal(quizScore(true,ms),score);assert.equal(quizScore(false,500),0);assert.throws(()=>quizScore(true,-1));});
test('weekly rounds and days use Bangkok time',()=>{const before=Date.parse('2026-11-15T12:59:59Z'),at=Date.parse('2026-11-15T13:00:00Z');assert.equal(quizWeek(before).end,at);assert.equal(quizWeek(at).start,at);assert.equal(quizWeek(at).end,at+7*86400000);assert.equal(quizDay(Date.parse('2026-11-14T17:00:00Z')),'2026-11-15');});
