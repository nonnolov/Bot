import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { configureProxy } from '../src/proxy.js';
test('proxy enables gateway connections and preserves direct mode',()=>{
 const ws = createRequire(import.meta.url)('ws');
 const original=ws.WebSocket;
 assert.equal(configureProxy(undefined),null);
 assert.equal(ws.WebSocket,original);
 const dispatcher=configureProxy('http://127.0.0.1:8080');
 assert.ok(dispatcher);
 assert.notEqual(ws.WebSocket,original);
 ws.WebSocket=original;
 void dispatcher.close();
});
