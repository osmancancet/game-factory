const crypto = require('crypto'), https = require('https'), fs = require('fs');
const P8 = fs.readFileSync(process.env.EXPO_ASC_API_KEY_PATH, 'utf8');
const APP = '6789210321', VERSION = 'ca909fda-329c-4b9d-b54e-6754276099e5';
const b64u = b => Buffer.from(b).toString('base64').replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
function tok(){const n=Math.floor(Date.now()/1000);const i=b64u(JSON.stringify({alg:'ES256',kid:process.env.EXPO_ASC_KEY_ID,typ:'JWT'}))+'.'+b64u(JSON.stringify({iss:process.env.EXPO_ASC_ISSUER_ID,iat:n,exp:n+900,aud:'appstoreconnect-v1'}));return i+'.'+b64u(crypto.sign('sha256',Buffer.from(i),{key:crypto.createPrivateKey(P8),dsaEncoding:'ieee-p1363'}));}
function api(m,p,b){return new Promise(r=>{const d=b?JSON.stringify(b):null;const h={Authorization:'Bearer '+tok()};if(d)h['Content-Type']='application/json';const q=https.request({hostname:'api.appstoreconnect.apple.com',path:p,method:m,headers:h},s=>{let x='';s.on('data',c=>x+=c);s.on('end',()=>r({status:s.statusCode,json:x?(()=>{try{return JSON.parse(x)}catch{return null}})():null,raw:x}));});q.on('error',e=>r({status:0,raw:String(e)}));if(d)q.write(d);q.end();});}

(async () => {
  // cleanup: delete any non-submitted (draft) reviewSubmissions
  const list = await api('GET', `/v1/apps/${APP}/reviewSubmissions?limit=20`);
  for (const s of (list.json && list.json.data || [])) {
    if (!s.attributes.submittedDate) { const d = await api('DELETE', '/v1/reviewSubmissions/' + s.id); console.log('cleanup draft', s.id, '->', d.status); }
  }

  let r = await api('POST', '/v1/reviewSubmissions', { data: { type: 'reviewSubmissions', attributes: { platform: 'IOS' }, relationships: { app: { data: { type: 'apps', id: APP } } } } });
  if (r.status >= 300) return console.log('create FAIL', r.status, r.raw.slice(0,600));
  const sub = r.json.data.id; console.log('submission:', sub);

  r = await api('POST', '/v1/reviewSubmissionItems', { data: { type: 'reviewSubmissionItems', relationships: { reviewSubmission: { data: { type: 'reviewSubmissions', id: sub } }, appStoreVersion: { data: { type: 'appStoreVersions', id: VERSION } } } } });
  if (r.status >= 300) {
    const ae = r.json && r.json.errors && r.json.errors[0] && r.json.errors[0].meta && r.json.errors[0].meta.associatedErrors;
    console.log('add item -> ' + r.status + ' — REMAINING BLOCKERS:');
    if (ae) Object.keys(ae).forEach(k => ae[k].forEach(e => console.log('  • ' + (e.detail || e.title)))); else console.log(r.raw.slice(0,700));
    return;
  }
  console.log('version added: OK');

  r = await api('PATCH', '/v1/reviewSubmissions/' + sub, { data: { type: 'reviewSubmissions', id: sub, attributes: { submitted: true } } });
  if (r.status >= 300) return console.log('SUBMIT FAIL', r.status, r.raw.slice(0,700));
  console.log('\n🎉🎉 SUBMITTED FOR REVIEW — state:', r.json.data.attributes.state, '| submission', sub);
})();
