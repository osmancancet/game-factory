// Upload App Store screenshots (6.7" iPhone) via the App Store Connect API.
const crypto = require('crypto');
const https = require('https');
const fs = require('fs');
const path = require('path');

const KEY_ID = process.env.EXPO_ASC_KEY_ID;
const ISSUER_ID = process.env.EXPO_ASC_ISSUER_ID;
const P8 = fs.readFileSync(process.env.EXPO_ASC_API_KEY_PATH, 'utf8');

const LOC_ID = '25a76152-367e-4750-9aef-25356e4961b0'; // appStoreVersionLocalization (tr)
const DISPLAY_TYPE = 'APP_IPHONE_67'; // 1290x2796
const DIR = '/Users/osmancancetlenbik/Desktop/PROJE-VE-MOCKUPLAR/GeoRush-store/screenshots/appstore';
const FILES = ['1-gameplay.png', '2-skins.png', '3-missions.png', '4-score.png'];

const b64url = (b) => Buffer.from(b).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function token() {
  const now = Math.floor(Date.now() / 1000);
  const input =
    b64url(JSON.stringify({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' })) +
    '.' +
    b64url(JSON.stringify({ iss: ISSUER_ID, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' }));
  const sig = crypto.sign('sha256', Buffer.from(input), { key: crypto.createPrivateKey(P8), dsaEncoding: 'ieee-p1363' });
  return input + '.' + b64url(sig);
}

function api(method, p, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const headers = { Authorization: 'Bearer ' + token() };
    if (data) headers['Content-Type'] = 'application/json';
    const req = https.request({ hostname: 'api.appstoreconnect.apple.com', path: p, method, headers }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve({ status: res.statusCode, json: d ? JSON.parse(d) : null, raw: d }));
    });
    req.on('error', (e) => resolve({ status: 0, raw: String(e) }));
    if (data) req.write(data);
    req.end();
  });
}

// Raw upload to Apple's blob storage per an uploadOperation.
function putChunk(op, buf) {
  return new Promise((resolve) => {
    const u = new URL(op.url);
    const headers = {};
    (op.requestHeaders || []).forEach((h) => (headers[h.name] = h.value));
    const slice = buf.subarray(op.offset, op.offset + op.length);
    headers['Content-Length'] = slice.length;
    const req = https.request(
      { hostname: u.hostname, path: u.pathname + u.search, method: op.method, headers },
      (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => resolve(res.statusCode));
      },
    );
    req.on('error', () => resolve(0));
    req.write(slice);
    req.end();
  });
}

async function ensureSet() {
  const r = await api('GET', `/v1/appStoreVersionLocalizations/${LOC_ID}/appScreenshotSets?limit=50`);
  const existing = (r.json && r.json.data || []).find((s) => s.attributes.screenshotDisplayType === DISPLAY_TYPE);
  if (existing) {
    console.log('screenshot set exists:', existing.id);
    return existing.id;
  }
  const c = await api('POST', '/v1/appScreenshotSets', {
    data: {
      type: 'appScreenshotSets',
      attributes: { screenshotDisplayType: DISPLAY_TYPE },
      relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: LOC_ID } } },
    },
  });
  if (c.status >= 300) throw new Error('create set failed ' + c.status + ' ' + c.raw.slice(0, 300));
  console.log('created screenshot set:', c.json.data.id);
  return c.json.data.id;
}

async function uploadOne(setId, file) {
  const buf = fs.readFileSync(path.join(DIR, file));
  const md5 = crypto.createHash('md5').update(buf).digest('hex');
  // 1. reserve
  const r = await api('POST', '/v1/appScreenshots', {
    data: {
      type: 'appScreenshots',
      attributes: { fileName: file, fileSize: buf.length },
      relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: setId } } },
    },
  });
  if (r.status >= 300) return console.log(`  ${file}: RESERVE FAIL ${r.status} ${r.raw.slice(0, 200)}`);
  const id = r.json.data.id;
  const ops = r.json.data.attributes.uploadOperations || [];
  // 2. upload chunks
  for (const op of ops) {
    const sc = await putChunk(op, buf);
    if (sc >= 300 || sc === 0) return console.log(`  ${file}: CHUNK FAIL http=${sc}`);
  }
  // 3. commit
  const c = await api('PATCH', '/v1/appScreenshots/' + id, {
    data: { type: 'appScreenshots', id, attributes: { uploaded: true, sourceFileChecksum: md5 } },
  });
  console.log(`  ${file}: ${c.status < 300 ? 'OK' : 'COMMIT FAIL ' + c.status + ' ' + c.raw.slice(0, 200)} (id ${id})`);
}

(async () => {
  const setId = await ensureSet();
  for (const f of FILES) await uploadOne(setId, f);
  console.log('done.');
})().catch((e) => console.log('ERROR', e.message));
