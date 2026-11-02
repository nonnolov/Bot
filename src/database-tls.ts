import {X509Certificate} from 'node:crypto';
import {rootCertificates, type ConnectionOptions} from 'node:tls';

export function databaseTlsOptions(value?: string): ConnectionOptions {
 if (!value?.trim()) return {rejectUnauthorized: true};
 const normalized = value.replaceAll('\\n', '\n').trim();
 const pattern = /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g;
 const certificates = normalized.match(pattern) ?? [];
 if (!certificates.length || normalized.replace(pattern, '').trim()) {
  throw new Error('SUPABASE_CA_CERT must contain only PEM CA certificates');
 }
 for (const pem of certificates) {
  let certificate: X509Certificate;
  try { certificate = new X509Certificate(pem); }
  catch { throw new Error('SUPABASE_CA_CERT contains an invalid certificate'); }
  if (!certificate.ca) throw new Error('SUPABASE_CA_CERT must contain CA certificates');
 }
 return {rejectUnauthorized: true, ca: [...rootCertificates, ...certificates]};
}
