const crypto = require('crypto');
const https = require('https');
const fs = require('fs');

const KEY_ID = process.env.EXPO_ASC_KEY_ID;
const ISSUER_ID = process.env.EXPO_ASC_ISSUER_ID;
const P8 = fs.readFileSync(process.env.EXPO_ASC_API_KEY_PATH, 'utf8');
const PATH = process.argv[2];

const b64url = (b) => Buffer.from(b).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const now = Math.floor(Date.now() / 1000);
const input =
  b64url(JSON.stringify({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' })) +
  '.' +
  b64url(JSON.stringify({ iss: ISSUER_ID, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' }));
const sig = crypto.sign('sha256', Buffer.from(input), { key: crypto.createPrivateKey(P8), dsaEncoding: 'ieee-p1363' });
const jwt = input + '.' + b64url(sig);

https
  .get({ hostname: 'api.appstoreconnect.apple.com', path: PATH, headers: { Authorization: 'Bearer ' + jwt } }, (res) => {
    let d = '';
    res.on('data', (c) => (d += c));
    res.on('end', () => {
      try {
        const o = JSON.parse(d);
        if (o.data) {
          const arr = Array.isArray(o.data) ? o.data : [o.data];
          if (!arr.length) return console.log('(empty) http=' + res.statusCode);
          arr.forEach((x) =>
            console.log(
              (x.attributes && (x.attributes.version || x.attributes.name) ? (x.attributes.version || x.attributes.name) + ' | ' : '') +
                'state=' + (x.attributes && x.attributes.processingState) +
                ' expired=' + (x.attributes && x.attributes.expired) +
                ' id=' + x.id,
            ),
          );
        } else {
          console.log('http=' + res.statusCode + ' ' + d.slice(0, 300));
        }
      } catch (e) {
        console.log('ERR', e.message, d.slice(0, 200));
      }
    });
  })
  .on('error', (e) => console.log('HTTP_ERR', e.message));
