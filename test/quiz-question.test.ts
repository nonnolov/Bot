import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chooseQuestion,shuffleAnswers,type QuizQuestion} from '../src/quiz-question.js';
const bank:QuizQuestion[]=[{id:'1',text:'one',answers:['a','b','c','d'],correct:0},{id:'2',text:'two',answers:['w','x','y','z'],correct:2}];
test('unseen questions are exhausted before repeating',()=>{assert.equal(chooseQuestion(bank,new Set(['1']),()=>0).question.id,'2');const result=chooseQuestion(bank,new Set(['1','2']),()=>0);assert.equal(result.reset,true);assert.equal(result.question.id,'1');});
test('shuffling preserves the correct answer',()=>{const result=shuffleAnswers(bank[1],()=>0);assert.equal(result.answers[result.correct],'y');assert.deepEqual([...result.answers].sort(),['w','x','y','z']);});
test('rejects empty banks and invalid randomness',()=>{assert.throws(()=>chooseQuestion([],new Set(),()=>0));assert.throws(()=>chooseQuestion(bank,new Set(),()=>1));});
