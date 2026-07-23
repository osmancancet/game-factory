# 🚀 Build & Ship Runbook — from repo to the App Store

> **Ne bu:** GeoRush'ı **derleyip yayınlarken izlediğimiz her adımın** operasyonel kaydı —
> gerçek komutlar, API akışları, bindiğimiz tuzaklar ve manuel adımların **tam cevapları**.
> Sıradaki oyunda bunu takip et; sadece kendi değerlerini (`<...>`) doldur.
>
> Eşlik eden dosya: **GAME-FACTORY.md** (mimari/kalite speci). Bu dosya = *nasıl yayınlanır*.

## Kısaltmalar / değişkenler (her oyun için doldur)
```
EXPO_TOKEN            = expo.dev access token
ASC_KEY_ID           = App Store Connect API Key ID          (ör. LWA374LYQ9)
ASC_ISSUER_ID        = App Store Connect Issuer ID (uuid)
ASC_P8               = ~/Downloads/AuthKey_<ASC_KEY_ID>.p8
APPLE_TEAM_ID        = 10 karakter (Developer → Membership)
BUNDLE_ID            = com.<handle>.<game>   (GLOBAL BENZERSİZ olmalı)
ASC_APP_ID           = App Store Connect app'in numeric id'si (app oluşturulunca)
ASC_VERSION_ID       = editable appStoreVersion id (state PREPARE_FOR_SUBMISSION)
JDK                  = ~/.local-jdk/.../Contents/Home  (Temurin 17)
ANDROID_HOME         = ~/Library/Android/sdk
```

---

## FAZ 0 — Sağlık kontrolü
```bash
npm run typecheck                    # temiz olmalı
grep -rnE 'DEMO|TEMP|TODO|FIXME' src  # bırakılmış demo/flag var mı? (varsa temizle)
```

## FAZ 1 — (Opsiyonel) Hızlı yerel Android APK
> Test/ekran görüntüsü için hızlı. Store AAB'sini EAS üretsin (düzgün keystore).
```bash
# JDK yoksa Temurin 17 indir (mac arm64):
curl -fL -o /tmp/jdk.tgz "https://api.adoptium.net/v3/binary/latest/17/ga/mac/aarch64/jdk/hotspot/normal/eclipse"
mkdir -p ~/.local-jdk && tar -xzf /tmp/jdk.tgz -C ~/.local-jdk
export JAVA_HOME=~/.local-jdk/*/Contents/Home ANDROID_HOME=~/Library/Android/sdk
export PATH=$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH
npx expo prebuild -p android --clean --no-install
echo "sdk.dir=$ANDROID_HOME" > android/local.properties
cd android && ./gradlew assembleRelease --no-daemon   # → app/build/outputs/apk/release/app-release.apk
```
⚠️ **AdMob Kotlin hatası** → `plugins/withKotlinSkipMetadataCheck.js` config-plugin ŞART (GAME-FACTORY §8.1).

## FAZ 2 — EAS kurulum
```bash
npm i -g eas-cli
# eas.json: preview(apk) + production(app-bundle/ios) + submit profilleri
EXPO_TOKEN=<...> eas init --non-interactive --force     # app.json'a projectId yazar
```

## FAZ 3 — Gerçek AdMob ID'leri
- AdMob konsolu → 2 app (Android+iOS) → her birine **Banner + Interstitial** birimi (6 ID).
- `src/ads/adConfig.ts` → 4 unit ID + `USE_TEST_ADS=false`.
- `app.json` → androidAppId + iosAppId + `userTrackingUsageDescription`.

## FAZ 4 — Yasal sayfalar (ücretsiz, GitHub Pages)
```bash
gh auth status                       # osmancancet olarak giriş olmalı
mkdir site && cd site                # index.html (privacy) + support.html
git init -b main && git add . && git commit -m "privacy"
gh repo create <game>-privacy --public --source=. --push
# Pages'i aç:
echo '{"source":{"branch":"main","path":"/"}}' | gh api -X POST /repos/<user>/<game>-privacy/pages --input -
# → https://<user>.github.io/<game>-privacy/  ve  /support.html
```

## FAZ 5 — iOS build (EAS bulut + ASC API anahtarı)
> Xcode gerekmez. İlk build kimlik bilgilerini kurar → interaktif; `expect` ile sürülür.

**Önce `app.json`:** `ios.supportsTablet=false` (iPad ekran görüntüsü istemesin) ·
`ios.config.usesNonExemptEncryption=false` · `bundleIdentifier=<BUNDLE_ID benzersiz!>`.
> ⚠️ `com.<game>.app` genelde ALINMIŞ → `com.<handle>.<game>` kullan.

```bash
export EXPO_TOKEN=<...> EAS_BUILD_NO_EXPO_GO_WARNING=true
export EXPO_ASC_API_KEY_PATH=<ASC_P8> EXPO_ASC_KEY_ID=<...> EXPO_ASC_ISSUER_ID=<...>
export EXPO_APPLE_TEAM_ID=<APPLE_TEAM_ID> EXPO_APPLE_TEAM_TYPE=INDIVIDUAL
# İlk kez kimlik üretimi interaktif → expect ile "Individual" + "Y" onayları:
```
`ios-build.exp`:
```expect
#!/usr/bin/expect -f
set timeout 600
spawn eas build -p ios --profile production --no-wait
expect {
  -re {Select your Apple Team Type} { send "\033\[B\033\[B\r"; exp_continue }   ;# Individual
  -re {\(y/N\)} { send "y\r"; exp_continue }
  -re {\(Y/n\)} { send "\r";  exp_continue }
  eof {}
}
```
> Sonraki build'ler artık `--non-interactive` çalışır (kimlikler EAS'te kayıtlı).
> **App Store Connect'te app kaydını ELLE oluştur** (API yasak): Apps → + → New App
> (Platform iOS, bundle id'yi seç, SKU ver). Numeric id = `ASC_APP_ID`.

## FAZ 6 — iOS binary yükleme (DOĞRUDAN altool = en güvenilir)
> `eas submit` de yapar ama ağ kesintisinde takılabildi. Xcode varsa doğrudan yükle:
```bash
# .ipa'yı EAS'ten indir:
URL=$(eas build:view <BUILD_ID> --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).artifacts.applicationArchiveUrl))')
curl -fL -o app.ipa "$URL"
# Anahtarı altool'un beklediği yere koy + yükle:
mkdir -p ~/.appstoreconnect/private_keys && cp <ASC_P8> ~/.appstoreconnect/private_keys/
xcrun altool --upload-app --type ios --file app.ipa --apiKey <ASC_KEY_ID> --apiIssuer <ASC_ISSUER_ID>
# "UPLOAD SUCCEEDED" → build birkaç dk'da PROCESSING → VALID
```

## FAZ 7 — Store metadata (ASC API ile)
Tüm ASC işleri için tek workhorse — **JWT (ES256) imzalı istemci** (`asc.js`, Ek'te tam hali).
İhtiyaç olan id'ler:
```bash
# editable version id:
node asc.js GET "/v1/apps/<ASC_APP_ID>/appStoreVersions"          # state PREPARE_FOR_SUBMISSION
# version localization (ör. tr) + appInfo localization + appInfo id:
node asc.js GET "/v1/appStoreVersions/<VER>/appStoreVersionLocalizations"
node asc.js GET "/v1/apps/<ASC_APP_ID>/appInfos"
node asc.js GET "/v1/appInfos/<APPINFO>/appInfoLocalizations"
```
PATCH'ler:
- `appStoreVersionLocalizations/<id>` → `description, keywords(≤100), promotionalText, supportUrl, marketingUrl`
- `appInfoLocalizations/<id>` → `subtitle(≤30), privacyPolicyUrl`
- `appInfos/<id>` relationships → `primaryCategory=GAMES` + `primarySubcategoryOne/Two`
  ⚠️ **`GAMES_ARCADE` YOK** → `GAMES` + alt kategori (ör. `GAMES_CASUAL`, `GAMES_ACTION`).

## FAZ 8 — Ekran görüntüleri (emülatör + sips + ASC upload)
```bash
# emülatör + sistem imajı (bir kez):
yes | sdkmanager "emulator" "system-images;android-34;google_apis;arm64-v8a"
avdmanager create avd -n g_pixel -k "system-images;android-34;google_apis;arm64-v8a" -d pixel_6 --force
$ANDROID_HOME/emulator/emulator -avd g_pixel -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect &
adb wait-for-device
adb install app-release.apk
adb shell monkey -p <package> 1                 # launch
adb shell input tap <x> <y>                     # menülerde gez (koordinatları screencap'ten bul)
adb exec-out screencap -p > shot.png
# sips ile boyutlandır:
sips -c 2160 1080 shot.png --out play/shot.png                 # Play (≤2:1)
sips --resampleWidth 1290 play/shot.png --out t.png; sips -p 2796 1290 --padColor 0f1010 t.png --out appstore/shot.png  # App Store 6.7"
```
**App Store'a yükleme (ASC API):** set oluştur → reserve → uploadOperations PUT → PATCH `uploaded:true`+md5
(`asc-upload-shots.js` mantığı; displayType `APP_IPHONE_67` = 1290×2796).

## FAZ 9 — Instagram promo (animasyonlu MP4)
```bash
# HTML/Canvas sahnesini Playwright ile kaydet → ffmpeg ile MP4:
node cli.js install chromium                     # playwright chromium
# render.js: chromium.launch → newContext({recordVideo,viewport:1080x1920}) → goto(file://) → wait → close → .webm
npm i ffmpeg-static
FF=$(node -e "console.log(require('ffmpeg-static'))")
"$FF" -i out.webm -c:v libx264 -pix_fmt yuv420p -r 30 -movflags +faststart -f lavfi -i anullsrc -shortest promo.mp4
```

## FAZ 10 — App Store'a gönderme (blocker'lar + tam cevaplar)
`reviewSubmissionItem` eklerken 409 verirse eksikleri listeler. Hepsini gidermeden gönderilmez:

| Blocker | Çözüm |
|---|---|
| **contentRightsDeclaration** | PATCH `apps/<id>` → `"DOES_NOT_USE_THIRD_PARTY_CONTENT"` |
| **copyright** | PATCH `appStoreVersions/<id>` → `"2026 <Ad Soyad>"` |
| **appStoreReviewDetail yok** | POST `appStoreReviewDetails` → ad/soyad/telefon/e-posta, `demoAccountRequired:false` |
| **pricing missing** | ⛔ ELLE: Pricing and Availability → **Free** |
| **Age Rating** | ⛔ ELLE: aşağıdaki cevaplar → **4+** |
| **App Privacy published değil** | ⛔ ELLE: aşağıdaki + **Publish** |

**Age Rating cevapları (2025 anketi, 7 adım):** In-App Controls (Parental/Age Assurance) = **No** ·
Web/UGC/Messaging = **No** · **Advertising = Yes** · tüm içerik frekansları (Violence, Sexual,
Mature, Medical, Gambling…) = **None** · Contests/Loot Box/Gambling = **No/None** →
override **Not Applicable**, "Made for Kids" **seçme** → sonuç **4+**.

**App Privacy (Data collection):** işaretle → **Coarse Location, Device ID, Product Interaction,
Advertising Data**. Her biri için (Set Up): Purpose **Third-Party Advertising**, Linked **No**,
**Used to track = Yes** (binary'de ATT/IDFA olduğu için Yes ŞART) → **Publish**.

**Release tercihi + gönderme (API):**
```bash
node asc.js PATCH "/v1/appStoreVersions/<VER>" '{"data":{"type":"appStoreVersions","id":"<VER>","attributes":{"releaseType":"MANUAL"}}}'
# reviewSubmission oluştur → reviewSubmissionItem(version) → PATCH submitted:true
# (asc-submit.js akışı). Başarı → state WAITING_FOR_REVIEW.
```
> **MANUAL release** = Apple onaylayınca "Release" deyince yayınlanır (kontrol sende).
> Apple incelemesi ~24-48s, sonuç e-postayla.

## FAZ 11 — Google Play
- **AAB:** `eas build -p android --profile production` (config-plugin Kotlin fix şart).
- ⚠️ **Yeni bireysel hesap → "gerçek Android cihaz doğrulaması"** zorunlu (emülatör GEÇMEZ,
  fraud kontrolü). Herhangi bir Android telefonda **Google Play Console** app'i ile hesaba giriş.
- App'i Play Console'da **ELLE oluştur** (API yasak) → listeleme + **Data safety** + içerik derecesi.
- ⚠️ **Yeni bireysel hesap → üretimden önce 12+ test kullanıcısıyla 14 gün KAPALI TEST.**

---

## Ek — ASC API istemcisi (`asc.js`) — tüm ASC işlerinin motoru
```js
const crypto=require('crypto'),https=require('https'),fs=require('fs');
const P8=fs.readFileSync(process.env.EXPO_ASC_API_KEY_PATH,'utf8');
const [ ,, method='GET', path, bodyFile ] = process.argv;
const body = bodyFile ? fs.readFileSync(bodyFile,'utf8') : null;
const b64=b=>Buffer.from(b).toString('base64').replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const now=Math.floor(Date.now()/1000);
const inp=b64(JSON.stringify({alg:'ES256',kid:process.env.EXPO_ASC_KEY_ID,typ:'JWT'}))+'.'+
  b64(JSON.stringify({iss:process.env.EXPO_ASC_ISSUER_ID,iat:now,exp:now+900,aud:'appstoreconnect-v1'}));
const jwt=inp+'.'+b64(crypto.sign('sha256',Buffer.from(inp),{key:crypto.createPrivateKey(P8),dsaEncoding:'ieee-p1363'}));
const h={Authorization:'Bearer '+jwt}; if(body)h['Content-Type']='application/json';
const r=https.request({hostname:'api.appstoreconnect.apple.com',path,method,headers:h},res=>{
  let d='';res.on('data',c=>d+=c);res.on('end',()=>{console.log('HTTP',res.statusCode);try{console.log(JSON.stringify(JSON.parse(d),null,2))}catch{console.log(d)}});
}); if(body)r.write(body); r.end();
// kullanım: EXPO_ASC_* env + node asc.js GET "/v1/apps/<id>/appStoreVersions"
```

---

*GeoRush'ın gerçek yayın sürecinden çıkarıldı. Sıradaki oyunda bu sırayı takip et; `<...>` değerlerini doldur.*
