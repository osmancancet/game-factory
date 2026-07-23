const crypto = require('crypto');
const https = require('https');
const fs = require('fs');

const KEY_ID = process.env.EXPO_ASC_KEY_ID;
const ISSUER_ID = process.env.EXPO_ASC_ISSUER_ID;
const P8 = fs.readFileSync(process.env.EXPO_ASC_API_KEY_PATH, 'utf8');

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

function api(method, path, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const headers = { Authorization: 'Bearer ' + token() };
    if (data) headers['Content-Type'] = 'application/json';
    const req = https.request({ hostname: 'api.appstoreconnect.apple.com', path, method, headers }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve({ status: res.statusCode, body: d }));
    });
    req.on('error', (e) => resolve({ status: 0, body: String(e) }));
    if (data) req.write(data);
    req.end();
  });
}

const VLOC = '25a76152-367e-4750-9aef-25356e4961b0'; // appStoreVersionLocalization (tr)
const ALOC = '9b0e6b0d-674c-44c3-94bb-8dde31383710'; // appInfoLocalization (tr)
const APPINFO = '0fdead5c-ead9-467d-b550-bf6d3bc3e166';
const PRIVACY = 'https://osmancancet.github.io/georush-privacy/';
const SUPPORT = 'https://osmancancet.github.io/georush-privacy/support.html';

const description = `GeoRush, tek parmakla oynanan minimalist bir neon koşu oyunu.

Ekrana dokun, neon karen gelen geometrik engellerin üzerinden atlasın. Havadayken tekrar dokun — çift zıplama! Engelleri kıl payı geç, "yakın geçiş" komboları yap, altınları topla ve dünya hızlanıp renk bölgeleri değişirken nadir güçlendirmeleri kap.

ÖNE ÇIKANLAR
• Tek dokunuş kontrol, anında yeniden başla
• Çift zıplama + yerde VE havada engeller
• Cesur, sıkı atlayışları ödüllendiren kombo sistemi
• Güçlendirmeler: kalkan, altın mıknatısı, ağır çekim
• Şekil değiştiren 11 karakter — kare, daire, elmas, üçgen
• Günlük ödüller, seriler ve görevler
• Seviyeler ve neon "bölgeler" ile sonsuz çeşitlilik
• Akıcı 60 FPS, sade karanlık/neon tasarım

Sayaç yok, önüne çıkan ödeme duvarı yok — sadece: ne kadar ileri gidebilirsin?`;

const keywords = 'neon,koşu,arcade,zıpla,geometri,refleks,sonsuz,minimal,hızlı,dokun,kare,atari,dodge,oyun';
const subtitle = 'Tek dokunuşla neon geometri';
const promo =
  'Artık çift zıplama, havada engeller ve şekil değiştiren 11 karakter! Tek dokunuş, saf refleks — neonun derinliğine ne kadar dalabilirsin?';

(async () => {
  console.log('keywords len =', [...keywords].length, '| subtitle len =', [...subtitle].length, '| promo len =', [...promo].length);

  let r = await api('PATCH', '/v1/appStoreVersionLocalizations/' + VLOC, {
    data: {
      type: 'appStoreVersionLocalizations',
      id: VLOC,
      attributes: { description, keywords, promotionalText: promo, supportUrl: SUPPORT, marketingUrl: PRIVACY },
    },
  });
  console.log('\n[1] version localization ->', r.status, r.status >= 300 ? r.body.slice(0, 500) : 'OK (desc/keywords/promo/support/marketing)');

  r = await api('PATCH', '/v1/appInfoLocalizations/' + ALOC, {
    data: { type: 'appInfoLocalizations', id: ALOC, attributes: { subtitle, privacyPolicyUrl: PRIVACY } },
  });
  console.log('[2] appInfo localization ->', r.status, r.status >= 300 ? r.body.slice(0, 500) : 'OK (subtitle/privacyUrl)');

  r = await api('PATCH', '/v1/appInfos/' + APPINFO, {
    data: {
      type: 'appInfos',
      id: APPINFO,
      relationships: {
        primaryCategory: { data: { type: 'appCategories', id: 'GAMES_ARCADE' } },
        secondaryCategory: { data: { type: 'appCategories', id: 'GAMES_ACTION' } },
      },
    },
  });
  console.log('[3] categories ->', r.status, r.status >= 300 ? r.body.slice(0, 500) : 'OK (Arcade / Action)');
})();
