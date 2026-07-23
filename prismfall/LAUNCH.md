# Prismfall — Yayın Kontrol Listesi

Oyun kod tarafında yayına hazır: 120 kalibre bölüm, reklam altyapısı, can/market/başarım
sistemleri tamam. Eksik olan tek şey **senin hesaplarından gelecek gerçek kimlikler**.
Bu belge, her değerin nereden alınacağını ve dosyada tam olarak nereye yazılacağını gösterir.

> ⚠️ Şu an oyun **Google'ın TEST reklam kimlikleriyle** çalışıyor. Bu haliyle mağazaya
> gönderilirse reklam geliri OLMAZ ve Google hesabını riske atar. Aşağıdaki adımlar
> tamamlanmadan mağazaya yükleme yapma.

---

## 1. Hesaplar (bir kez açılır)

| Hesap | Ücret | Adres |
|---|---|---|
| Google Play Console (Android) | $25 (tek sefer) | https://play.google.com/console |
| Apple Developer (iOS) | $99/yıl | https://developer.apple.com |
| AdMob (reklam geliri) | Ücretsiz | https://admob.google.com |
| Expo (build almak için) | Ücretsiz | https://expo.dev |

## 2. AdMob kimlikleri → koda yazılacak yerler

AdMob panelinde **uygulamayı kaydet** (Android + iOS ayrı ayrı), sonra her platform için
**3 reklam birimi** oluştur: Banner, Geçiş reklamı (Interstitial), Ödüllü (Rewarded).

Toplam **2 uygulama kimliği + 6 birim kimliği** alacaksın:

| Alınan değer | Biçim | Yazılacağı yer |
|---|---|---|
| Android uygulama kimliği | `ca-app-pub-…~…` | `app.json` → `plugins` → `react-native-google-mobile-ads` → `androidAppId` (satır 43'teki test kimliğinin yerine) |
| iOS uygulama kimliği | `ca-app-pub-…~…` | aynı blokta `iosAppId` (satır 44) |
| iOS banner / geçiş / ödüllü | `ca-app-pub-…/…` | `src/ads/adConfig.ts` → `REAL_UNITS.ios` |
| Android banner / geçiş / ödüllü | `ca-app-pub-…/…` | `src/ads/adConfig.ts` → `REAL_UNITS.android` |

6 birim kimliğinin hepsi yazıldıktan sonra `src/ads/adConfig.ts` içinde:

```ts
export const USE_TEST_ADS = false;
```

Kontrol: `AdManager.assertAdConfigSane()` eksik/yarım yapılandırmayı konsola hata olarak
basar — build alıp konsolda hata olmadığını doğrula.

## 3. Expo / EAS build

```bash
npm install -g eas-cli
eas login
eas init          # app.json → extra.eas.projectId otomatik dolar
eas build --profile production --platform android   # ve/veya ios
```

Mağaza gönderim bilgileri (`ascAppId` vb.) `eas.json` → `submit.production` bölümüne yazılır;
sonra `eas submit` kullanılabilir. Ayrıntılı akış: `PUBLISH-RUNBOOK.md`.

## 4. Mağaza zorunlulukları

- **Gizlilik politikası URL'si** — iki mağaza ve AdMob için zorunlu. (Ücretsiz üreticiler
  var; barındırma için GitHub Pages yeterli.)
- **Google Play "Veri güvenliği" formu** — reklam kimliği (AD_ID) kullanıldığını beyan et
  (izin `app.json`'da zaten tanımlı).
- **Apple gizlilik etiketleri** — "reklam verisi / kimlik" beyanı + App Tracking
  Transparency metni zaten `app.json` → `userTrackingUsageDescription` içinde.
- **AdMob UMP izin mesajı** — AB kullanıcıları için AdMob panelinden (Gizlilik ve
  mesajlaşma) etkinleştir.
- **app-ads.txt** — kendi alan adın varsa köküne AdMob'un verdiği satırı koy (önerilir).

## 5. Mağaza görselleri

- Telefon ekran görüntüleri (Android: en az 2; iOS: 6.7" ve 6.1" boyutları)
- Google Play tanıtım grafiği: 1024×500
- Kısa açıklama (80 karakter) + uzun açıklama — Türkçe
- Uygulama simgesi zaten hazır: `assets/icon.png`

## 6. Son kontrol (kod tarafı)

```bash
npm run typecheck        # tip hatası yok
npm run verify:levels    # 120 bölümün hepsi kazanılabilir
npm run smoke            # motor duman testi
```
