import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rootCertificates} from 'node:tls';
import {databaseTlsOptions} from '../src/database-tls.js';
test('uses verified TLS and adds the trusted certificate without discarding standard roots',()=>{
 const defaults=databaseTlsOptions(undefined);assert.equal(defaults.rejectUnauthorized,true);assert.equal(defaults.ca,undefined);
 const ca=rootCertificates[0];const custom=databaseTlsOptions(ca.replaceAll('\n','\\n'));
 assert.equal(custom.rejectUnauthorized,true);assert.ok(Array.isArray(custom.ca));assert.ok(custom.ca.includes(ca.trim()));
});
test('rejects invalid certificate text rather than disabling verification',()=>{
 assert.throws(()=>databaseTlsOptions('not a certificate'));assert.throws(()=>databaseTlsOptions('-----BEGIN PRIVATE KEY-----\nsecret\n-----END PRIVATE KEY-----'));
});
