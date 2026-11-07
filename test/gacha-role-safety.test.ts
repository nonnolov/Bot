import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hasUnsafeRoleOverwrite} from '../src/gacha-role-safety.js';

test('rejects any channel overwrite that grants a prize role permissions',()=>{
 assert.equal(hasUnsafeRoleOverwrite([0n,0n]),false);
 assert.equal(hasUnsafeRoleOverwrite([0n,1024n]),true);
 assert.equal(hasUnsafeRoleOverwrite([8192n]),true);
});
