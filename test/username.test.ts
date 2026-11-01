import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountUsername } from '../src/username.js';
test('uses the Discord account username, not the server nickname', async () => {
 assert.equal(await accountUsername({username:'account_name'},'123',async()=>({username:'unused'})),'account_name');
});
test('looks up absent members and falls back to their ID when lookup fails', async () => {
 assert.equal(await accountUsername(null,'123',async()=>({username:'account_name'})),'account_name');
 assert.equal(await accountUsername(null,'123',async()=>{throw new Error('unavailable')}),'123');
});
