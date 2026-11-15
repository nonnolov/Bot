import {test} from 'node:test';
import assert from 'node:assert/strict';
import {answerQuiz,makeQuizSession} from '../src/quiz-session.js';
const question={id:'q',text:'Question?',answers:['A','B','C','D'] as [string,string,string,string],correct:1 as const};
test('answer recorded only once and late answers score zero',()=>{const s=makeQuizSession('u',question,1000);const first=answerQuiz(s,'u',1,11000);assert.equal(first.score,150);assert.throws(()=>answerQuiz(first,'u',1,11001));assert.equal(answerQuiz(s,'u',1,31001).score,0);});
test('another user cannot answer and invalid options are rejected',()=>{const s=makeQuizSession('u',question,1000);assert.throws(()=>answerQuiz(s,'v',1,1100));assert.throws(()=>answerQuiz(s,'u',4,1100));});
