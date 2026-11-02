import {test} from 'node:test';
import assert from 'node:assert/strict';
import {secureDatabaseUrl} from '../src/database-url.js';
test('requires PostgreSQL with verified TLS and rejects transaction pooling',()=>{
 assert.throws(()=>secureDatabaseUrl('postgres://u:p@example.com/db?sslmode=disable'));
 assert.throws(()=>secureDatabaseUrl('postgres://u:p@example.com:6543/db'));
 assert.throws(()=>secureDatabaseUrl('https://example.com'));
 assert.throws(()=>secureDatabaseUrl('postgres://u:p@example.com/db?ssl=0'));
 assert.throws(()=>secureDatabaseUrl('postgres://u:p@example.com/db?port=6543'));
 const url=secureDatabaseUrl('postgres://u:p@example.com:5432/db?sslmode=require');
 assert.equal(new URL(url).searchParams.has('sslmode'),false);
});
