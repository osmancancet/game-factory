// General App Store Connect API client.
// Usage: node asc.js <METHOD> <path> [bodyJsonFile]
const crypto = require('crypto');
const https = require('https');
const fs = require('fs');

const KEY_ID = process.env.EXPO_ASC_KEY_ID;
const ISSUER_ID = process.env.EXPO_ASC_ISSUER_ID;
const P8 = fs.readFileSync(process.env.EXPO_ASC_API_KEY_PATH, 'utf8');

const method = process.argv[2] || 'GET';
const path = process.argv[3];
const bodyFile = process.argv[4];
const body = bodyFile ? fs.readFileSync(bodyFile, 'utf8') : null;

const b64url = (b) => Buffer.from(b).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const now = Math.floor(Date.now() / 1000);
const input =
  b64url(JSON.stringify({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' })) +
  '.' +
  b64url(JSON.stringify({ iss: ISSUER_ID, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' }));
const sig = crypto.sign('sha256', Buffer.from(input), { key: crypto.createPrivateKey(P8), dsaEncoding: 'ieee-p1363' });
const jwt = input + '.' + b64url(sig);

const headers = { Authorization: 'Bearer ' + jwt };
if (body) headers['Content-Type'] = 'application/json';

const req = https.request(
  { hostname: 'api.appstoreconnect.apple.com', path, method, headers },
  (res) => {
    let d = '';
    res.on('data', (c) => (d += c));
    res.on('end', () => {
      console.log('HTTP ' + res.statusCode);
      try {
        console.log(JSON.stringify(JSON.parse(d), null, 2));
      } catch {
        console.log(d);
      }
    });
  },
);
req.on('error', (e) => console.log('HTTP_ERR', e.message));
if (body) req.write(body);
req.end();
