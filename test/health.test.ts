import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHealthServer} from '../src/health.js';
test('health endpoint reports readiness and exposes no other routes',async()=>{
 let ready=false;const server=createHealthServer(async()=>ready);
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 try {const addr=server.address();if(!addr||typeof addr==='string')throw new Error('no address');const url=`http://127.0.0.1:${addr.port}`;
 assert.equal((await fetch(`${url}/health`)).status,503);ready=true;assert.equal((await fetch(`${url}/health`)).status,200);assert.equal((await fetch(`${url}/missing`)).status,404);
 }finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});
