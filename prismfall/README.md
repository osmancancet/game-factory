# 💎 Prismfall

Bölüm haritalı, can sistemli, hamle limitli bir match-3. **8 dünya × 15 bölüm = 120 bölüm**,
her dünyanın sonunda bir boss. Para modeli tamamen reklam: banner + interstitial + **4 ödüllü
(rewarded) yerleşim**.

Bu oyun `../GAME-FACTORY.md` (mimari/kalite) ve `../PUBLISH-RUNBOOK.md` (yayın) spesifikasyonlarına
göre üretildi. İkisinin kopyası burada: `AGENTS.md` ve `PUBLISH-RUNBOOK.md`.

---

## Hızlı başlangıç

```bash
npm install
npm start                 # Expo Go / dev client

npm run typecheck         # uygulama + scriptler, temiz olmalı
npm run smoke             # motor değişmezleri (40 kontrol)
npm run test:combos       # özel taş + kombo davranışı (tam iddialar)
npm run verify:levels     # 60 bölümün adalet doğrulaması

npm run assets            # icon / adaptive-icon / splash PNG üret
npm run sounds            # 14 ses efekti WAV üret
```

> Expo Go'da ve web'de reklam SDK'sı bağlı değildir. Oyun **reklamsız, hatasız** çalışır:
> banner slotları sıfır yüksekliğe iner, ödüllü teklifler "Devam Et" olur (bkz. `src/ads/native.ts`).

---

## Adalet: tahmin değil, ölçüm

`GAME-FACTORY.md` §5 der ki: *"Adalet matematiktir, vibes değil."* Bir koşu oyununda bunu
`zıplama apeksi ≥ en yüksek engel` ile kanıtlarsın. Match-3'te böyle kapalı bir formül yok,
o yüzden ampirik karşılığını kurduk.

**Referans bot** (`src/game/policy.ts`): tek-adım açgözlü. Birkaç yasal hamleyi simüle eder,
bölümün *ilan edilen hedefine* en çok ilerleyeni oynar. İleri görüşü yok, zincir kurmayı bilmez —
yani insandan bariz kötüdür. Bu bir **alt sınırdır**: botun %60 geçtiği bölümü insan rahat geçer.

Neden rastgele bot değil? Çünkü hedeflerin yarısı **nişan gerektiriyor** ("tüm jöleyi temizle").
Rastgele oyuncu nişan almaz, dolayısıyla kazanma oranı ihmal ettiği köşe hücresine takılır —
ölçümle: alt-köşe jöle hücresi rastgele oyunun sadece **%34**'ünde temizleniyor, merkez hücre **%75**.
O ölçüye göre bölüm boyutlandırsaydık jöle bölümleri saçmalar, `collect` bölümleri bedava olurdu.

### İki script

| komut | ne yapar |
| --- | --- |
| `npm run calibrate:levels` | Her bölümün gerçek üretim hızını ölçer, hedef boyutunu **hedef kazanma oranına** oturtur, `src/constants/levelTable.ts`'yi yazar (120 bölüm ~30-40 dk) |
| `npm run verify:levels` | Bitmiş bölümleri **hiç görülmemiş** taş dağıtımlarında oynar ve her birinin tolerans içinde olduğunu doğrular |

> Motorda bir şey değiştirdiysen (kombo etkisi, boss saldırısı, sandık dayanıklılığı…) kalibrasyon
> **bayatlar**. Boss'a dondurma saldırısı eklendiğinde bölüm 60'ın çekirdek canı 35'ten 25'e düştü —
> sayıyı kimse elle ayarlamadı, ölçüm ayarladı. Sıra: `calibrate:levels` → `verify:levels`.

Kalibratör iki farklı yöntem kullanır, çünkü hedefin *boyutu* botun davranışını değiştiriyor mu
diye ayrılır:

- **collect / boss-hp** — atıl. Bot, 10 mu 40 mı gerektiğine bakmadan aynı şekilde renk kovalar.
  Tek bir örnekleme turu tüm dağılımı verir; doğru hedef onun `(1-p)` yüzdeliğidir.
- **jelly / crates / drop** — hedefin kendisi *tahtadır*. Kaç jöle, kaç sandık, kaç çekirdek
  olduğu hem düzeni hem botun tercihlerini değiştirir. Kazanma oranı sayıya göre monoton
  azaldığından ikili arama yapılır.

Sayılar kaba bir kaldıraç (bir sandık ± %15 puan oynatır). **Hamle bütçesi** ince kaldıraçtır —
ve zaten §5'in ayarlamanı söylediği şeydir. Bu yüzden sayı kabaca seçilir, hamle hedefe ince ayarlanır.

**İkisi de ikili aramayla bulunur, argmin'le değil.** Kazanma oranı hamle sayısına göre monoton
artar; öyleyse gürültülü bir ızgaranın en yakın noktasını seçmek yanlıştır. Her ızgara noktası
80 örneklik bir tahmindir (standart hata ~%5.5) ve hedeften uzak bir noktanın şanslı okuması
doğru cevabı yenebilir. Bu teorik değil: bölüm 66'nın gerçek eğrisi %56'yı 25 hamlede kesiyordu,
ama 35 hamlede fluke bir %57.5 okuması (gerçek değeri %68) onu 1.5 puanla yendi ve yerel ince ayar
oradan çıkamadı. İkili arama buna dayanıklıdır: tek bir kötü okuma aralığı yalnızca bir adım kaydırır.

### Aşırı uyuma karşı: train / validate / test

Kalibrasyonun kendi tahtalarına ezberlemesi gerçek bir sorundu (holdout'ta ±%15 sapma ölçtük).
Üç **ayrık** taş dağıtımı seti kullanılıyor. Bir bölümün engel düzeni `levelId`'den gelir (her
cihazda aynı), taş dağıtımı ise deneme numarasından — yani deneme tabanını kaydırmak aynı tahtada
taze bulmacalar üretir.

| set | taban | kullanan |
| --- | --- | --- |
| train | 0 | hedef sayısının aranması |
| validate + audit | 5 000 / 7 500 | hamle bütçesinin seçimi (ikisinin ortalaması, varyansı yarıya indirir) |
| test | 10 000 | `verify:levels` — kalibratör buraya **hiç dokunmaz** |

Hedef eğrisi: dünya 1'in ilk bölümünde bot **%88**, dünya 8'in boss'unda **%31** kazanır
(her dünya içinde de %14 düşer). Bot insandan bariz kötü olduğu için bunlar alt sınırdır.

Bir sayıyı `config.ts`'te değiştirdiysen: `npm run calibrate:levels && npm run verify:levels`.

---

## Oynanış

**Takas** ile 3+ eşleştir. Özel taşa **dokunmak** onu patlatır (bir hamle harcar).

| eşleşme | özel taş | etki |
| --- | --- | --- |
| 4'lü yatay/dikey | Roket ↔ / ↕ | tüm satır / sütun |
| L veya T (5 taş) | Bomba ✸ | 3×3 |
| 5'li düz | Prizma ✵ | bir rengin tamamı |

İki özeli takas etmek kombo yapar: roket+roket = artı; roket+bomba = 3 satır + 3 sütun;
bomba+bomba = 5×5; prizma+özel = o rengin tamamı o özele dönüşür; prizma+prizma = tüm tahta.

**Engeller**

| engel | davranış |
| --- | --- |
| Buz ❄ | Taşı yerinde kilitler. Takas edilemez ama eşleşmeye katılabilir; eşleşince taş değil buz kalkar. **Donmuş bir özel taş ateşlenmez** — önce buzunu kırman gerekir. |
| Sandık 📦 | Duvar. Yanındaki her eşleşme çatlatır. Dünya 3'ten sonra 3 vuruş ister. |
| Obsidyen ◆ | Duvar. **Yandaki eşleşme hiçbir şey yapmaz** — sadece bir özel taşın patlaması kırar. Dünya 6'da girer ve geç oyunu "üçlü öğütmek" yerine *özel taş kurmak* üzerine çevirir. |
| Jöle 🟪 | Altlık. Üstündeki taş kalkınca bir katı temizlenir. |

**Prizma Çekirdeği ◈** — taş değil. Eşleşmez, patlamalara bağışıklıdır, sadece yerçekimiyle düşer
ve **tahtanın alt sırasına varınca** çıkar. Bir sandığın üstünde sıkıştıysa önce onu kırman gerekir.
Yapabileceğin tek hamle: çekirdeği **bir alt sıraya itmek** (bir hamleye mal olur, yanlara ya da
yukarı itilemez, buzlu bir taşın içine itilemez).

O itme kuralı estetik değil, zorunlu. Çekirdek kendi sütununda dikey eşleşmeyi bloke ediyor
(eşleşemez bir hücre), yani alt sıranın *bir üstüne* geldiğinde onu kurtarmanın tek yolu alt sırada
yatay bir eşleşme kalıyordu. Ölçtüm: referans bot dünya 5'in çekirdek bölümünü, **bütün yasal
hamleleri görse bile** %6'da geçiyordu. Hamle eklemek işe yaramıyordu — bu, "zamanı yetmiyor"
değil "takılmış" demektir. İtme hamlesi tıkanıklığı kaldırıyor ve oyuncuya kontrolü veriyor.

Çekirdek bölümleri iki şeyi daha farklı yapar: **palet 5 renkte sabit kalır** (çekirdek bölümü renk
avı değil lojistik bölümüdür; 6. renk eşleşmeleri kurutup sütunu durduruyordu — botun oranı %66'dan
%43'e düşüyordu) ve **buz yarıya iner**. Obsidyen ise hiç kullanılmaz: kırılamayan bir sütunun
altında sıkışmış çekirdek, okunamayan bir bölüm olurdu.

**Hedefler** — renk topla · tüm jöleyi temizle · tüm sandıkları kır · **N çekirdek indir** ·
boss çekirdeğini yok et.

**Boss** — her dünyanın 15. bölümü. Çekirdek sadece bir can torbası değil: **her 3 hamlede bir
karşılık verir** ve kendisine en yakın taşları dondurur, yani buz merkezden dışa doğru yayılır.
Ölümcül vuruşun olduğu hamlede ya da bölümü bitirdiğin hamlede karşılık vermez — cevap veremeyeceğin
bir saldırıyla kaybetmek ucuz ölümdür. Çekirdek canını kalibratör bu baskıyı ölçerek belirler.

**Kilitlenme kurtarması üç kademeli.** Tahtada hamle kalmazsa önce karıştırılır. Ama `shuffle`
sadece *çözülmüş* taşları yeniden dağıtır — boss dondurmasıyla katılaşmış bir tahtayı kurtaramaz.
O zaman buz tek tek eritilir. O da yetmezse bölüm kaybedilmiş sayılır. Hiçbir durumda oyuncu
`status: 'playing'` olan ölü bir tahtada sonsuza kadar bırakılmaz.

5 saniye hareketsiz kalırsan oyun sana geçerli bir hamle gösterir — takılan oyuncu, çıkan oyuncudur.

**Can ekonomisi** — 5 kalp, her biri 30 dk'da dolar. Kaybetmek 1 kalp götürür. Bölümü *hamle
yaptıktan sonra* terk etmek de 1 kalp götürür; hiç oynamadan çıkmak bedavadır.

Bunun bedava tahta çevirmeye yol açmamasının sebebi ince: **bir bölümün taş dağıtımı yalnızca
kaybedince yeniden atılır**, girince değil. Deneme sayacı `failLevel`'da artar, `startLevel`'da
değil. Çıkıp geri geldiğinde seni aynı tahta bekler.

**Tekrar oynama ekonomisi** — kazanmak can harcamaz, yani tekrar oynamak bedavadır. Bu yüzden her
ödemenin idempotent olması gerekir: boss bonusu ve artan-hamle bonusu **bir kez** ödenir, yıldız
altını ise sadece eski rekorunun *üstüne* koyduğun kadar öder. Aksi halde geçilmiş bir boss'u
tekrar tekrar oynamak sınırsız altın basardı.

### Dünya ritmi

Her dünya 15 bölüm ve aynı ritmi izler — aynı fikir arka arkaya gelmez, kaybolur ve tahtada daha
çok şey varken geri döner:

```
1 topla · 2 jöle · 3 sandık · 4 çekirdek · 5 çift-renk
6 jöle  · 7 sandık · 8 topla · 9 çekirdek · 10 jöle+sandık
11 jöle · 12 topla · 13 çekirdek · 14 jöle+sandık · 15 BOSS
```

Yeni fikirler zamana yayılır: dünya 3'te palet 6 renge çıkar ve sandıklar 3 vuruşa dayanır,
dünya 6'da obsidyen girer. Her biri girdiğinde kalibratör hedefleri yeniden ölçer.

---

## Reklamlar

`src/ads/adConfig.ts` **tek kaynaktır**. Şu an `USE_TEST_ADS = true` (Google Test ID'leri).

| tür | nerede | kural |
| --- | --- | --- |
| Banner | Menü, Mağaza, Başarımlar, bölüm sonu ekranları | **Oyun sırasında asla** (§6) |
| Interstitial | Sadece kaybettikten sonra "tekrar dene" | 90sn cooldown · ilk 3 bölüm muaf · ödüllüden sonra 30sn boşluk |
| **Ödüllü** ×4 | aşağıda | oyuncu başlatır, hiç zorlama yok |

Dört ödüllü yerleşim (senin istediğin "reklam izleyip ekstra hak"):

1. **Can bitti → +1 kalp** (`App.tsx`) — 30 dk beklemek yerine. Bölüme giren *tek kapı*
   `tryStart`, yani kalpsiz oyuncuyu geri çeviren ve ona bu teklifi sunan tek yer orası.
2. **Hamle bitti → +5 hamle** (`GameScreen`) — en yüksek dönüşümlü an. Deneme başına
   **en fazla 2 kez** (`CONTINUE.maxRewardedContinuesPerAttempt`), böylece reklam bölümü çözmez.
3. **Bölüm sonu → 2× altın** (`GameScreen`) — pozitif anda, isteğe bağlı.
4. **Bölüm öncesi → bedava güçlendirici** (`GameScreen`) — sadece **ilk denemede**; tekrar
   denerken zaten kaybetme ekranında teklif alıyor, üst üste bindirmiyoruz.

### Reklam yüklenmezse ne olur?

`AD_POLICY.grantRewardWhenAdUnavailable = true` → **ödül yine verilir**.

Gerekçe: oyuncuyu *bizim* dolgu hatamız yüzünden bölüm ortasında mahsur bırakmak, tutundurmada
kaybettirdiğimizi reklam gelirinden fazlasıyla aşar; ödüllü reklamın dolgu oranı zaten yüksek ve
bu durum güvenilir şekilde suistimal edilemez. Ödülü kesin olarak reklama bağlamak istersen bayrağı
`false` yap. Reklamı **kendi kapatan** oyuncu ödülü alamaz — o onun tercihidir.

Dört sonuç var: `earned` (ödül verilir), `dismissed` (oyuncu kapattı, ödül yok), `unavailable`
(bizim hatamız, politikaya göre ödül verilir) ve `busy`. Sonuncusu şart: ödüllü reklam nesnesi
modül düzeyinde **tek**, ve App'in "canın bitti" diyaloğu bir GameScreen teklifinin üstüne
oturabilir. İki istek aynı anda dinleyici eklerse tek `EARNED_REWARD` iki sözü birden çözer —
bir izleme, iki ödül. `busy` bunu keser ve **asla ödül vermez**.

---

## His (juice)

Motor ne olduğunu dürüstçe anlatır — `fall`, `spawn`, `clear`, `special`, `blast`, `freeze`
olayları yayar — ve `BoardView` bunları harekete çeviren **tek** yerdir. Oyun durumunu yeniden
türetmez; son hamlenin hikâyesini oynatır.

- Taşlar **geldikleri yerden** düşer. Bir taş tek çözümde birkaç kez düşebilir (boşluğa iner,
  altında zincir patlayınca yine iner), o yüzden olay zinciri ileri sarılıp her taşın *asıl*
  başlangıcı taşınır. Düşüş hızlanarak iner, azıcık aşar, yayla oturur — ağırlık hissi budur.
- Temizlenen her taş bir patlama bırakır (prizma+prizma tüm tahtayı temizlediği için üst sınır var).
- Skor balonu ve `×N ZİNCİR` yazısı, ekran sarsıntısı zincirin derinliğiyle büyür.
- Geçersiz takas iki taşı birbirine itip geri bırakır. Hiçbir şeye mal olmaz — dürüst bir tahmindi.

**Ses** kodla sentezlenir (`npm run sounds`), stok ses yok. Hepsi C majör pentatonik dizide:
pentatonik dizide yarım-ton çakışması olmadığı için zincir merdiveni (`match1..match6`) nota nota
tırmanırken her basamak bir öncekiyle uyumlu kalır. Uzun bir zincir *kulağa* ödül gibi gelmelidir.
Ses katmanı haptics gibi çökmez: modül yoksa, cihaz ses oturumu açmazsa ya da oyuncu sessize aldıysa
oyun sadece sessiz çalışır. Telefonun sessiz anahtarına saygı gösterir, kimsenin podcast'ini kesmez.

---

## Mimari

```
App.tsx                  durum makinesi + "can bitti" ödüllü teklifi
src/
  constants/config.ts    ⭐ TÜM oynanış sayıları (§5: başka hiçbir yerde sabit yok)
  constants/levelTable.ts   ÜRETİLMİŞ — elle düzenleme, kalibratörü çalıştır
  constants/levels.ts    iskelet (eğrilerden) + ayar (ölçümden) = LevelSpec
  game/board.ts          ⭐ saf motor: eşleşme, özel taş, patlama, yerçekimi, karıştırma
  game/levelRun.ts       headless bölüm çalıştırıcı — oyun ve doğrulayıcı AYNI kodu sürer
  game/policy.ts         referans bot (kalibrasyon + doğrulama)
  game/useMatchEngine.ts React bağlayıcısı + ipucu + ses tetikleri
  ads/                   native probe · adConfig · AdManager
  audio/sfx.ts           çökmez ses katmanı
  store/gameStore.ts     zustand + persist (canlar, altın, yıldız, seri, görevler, ses)
  components/ · screens/
scripts/
  calibrate-levels.ts    ölçer → levelTable.ts yazar
  verify-levels.ts       holdout doğrulaması (CI kapısı)
  smoke-engine.ts        motor değişmezleri (booster, ödüllü devam, kilitlenme)
  combo-tests.ts         özel taş + kombo, deterministik tahtada tam iddialar
  testBoard.ts           ASCII'den tahta kurucu (sadece testler)
  make-assets.mjs        icon / adaptive-icon / splash PNG üretir
  make-sounds.mjs        14 ses efekti WAV sentezler
```

Motorun React'ten tamamen ayrı olması bilinçli: doğrulayıcının kanıtladığı kurallar,
oyuncunun oynadığı kurallarla **inşa gereği** aynı.

Canlar bir sayaçtan değil, **zaman damgasından** türetilir (`utils/lives.ts`), böylece uygulama
öldürülse de, cihaz uyusa da, iki gün sonra açılsa da doğru çalışır.

---

## ⛔ Mağazaya çıkmadan önce ZORUNLU

Şu an **hiçbiri hazır değil** — hepsi geliştiriciden gelmeli (`PUBLISH-RUNBOOK.md`):

- [ ] **AdMob**: 2 app ID + platform başına banner/interstitial/rewarded birimi.
      `src/ads/adConfig.ts` → ID'leri yaz, `USE_TEST_ADS = false`.
      `app.json` → `androidAppId` / `iosAppId`. **Şu anki değerler Google'ın test ID'leri;
      mağazaya gönderilirse otomatik red + hesap riski (§6).**
- [ ] **`app.json` → `extra.eas.projectId`**: `eas init` doldurur.
- [ ] **`eas.json` → submit profili**: `ascAppId`, `appleTeamId`, ASC API anahtarı.
- [ ] **Yasal sayfalar**: Gizlilik + Destek (FAZ 4, GitHub Pages ücretsiz).
- [ ] **App Store / Play kaydı elle açılır** (her iki API de yasaklar).
- [ ] **Yaş derecesi + App Privacy** elle (FAZ 10'da tam cevaplar var).
- [ ] Yeni bireysel Play hesabı → üretimden önce **12+ test kullanıcısıyla 14 gün kapalı test**.

Sürüm çıkmadan önce her seferinde:

```bash
npm run typecheck && npm run smoke && npm run test:combos && npm run verify:levels
grep -rnE 'DEMO|TEMP|TODO|FIXME' src   # boş dönmeli (§8.4)
npx expo export --platform android     # Metro gerçekten paketliyor mu?
```

---

## Bilinen mayınlar (önceden kapatıldı)

- **AdMob Kotlin metadata** → `plugins/withKotlinSkipMetadataCheck.js` `app.json`'da kayıtlı (§8.1).
- **Bundle ID çakışması** → `com.osmancancet.prismfall` (§8.2).
- **iPad ekran görüntüsü** → `supportsTablet: false` (§8.3).
- **`StyleSheet.absoluteFillObject`** RN 0.85'te **kaldırıldı** (tipten de runtime'dan da).
  Her yerde `absoluteFill` kullanılıyor — eskisi çalışma anında patlardı.
- **`expo-build-properties` iOS hedefi**: SDK 56 en az 16.4 ister. Override tamamen kaldırıldı;
  Expo'nun kendi varsayılanı tahminden güvenli.

## Yakalanmış bug'lar (bir daha kaçmasın diye testleri var)

Aşağıdakiler gerçek, sessiz hatalardı. Her biri artık bir testle çivilenmiş durumda.

**Motor**
- **Tüketilen prizma jöleyi temizlemiyordu.** Kombo kodu prizmanın ikinci kez patlamasını önlemek
  için `special`'ı sıfırlıyordu; prizmanın rengi zaten `NO_COLOR` olduğundan hücre "boş" görünüp
  temizleme mantığından atlanıyordu. Jöle bölümünde prizmayı jölenin üstünde patlatmak o jöleyi
  kalıcı olarak geçilemez yapıyordu. Artık `clearCells` "bu zaten patladı" listesi alıyor.
- **Donmuş özel taş patlıyor ama tükenmiyordu.** Patlatma kuyruğu `ice`'a bakmıyordu; buzlu bir
  roket tüm satırı temizliyor, sonra silme döngüsü buz dalına girip roketi tahtada bırakıyordu.
  Boss renkli özel taşları donduruyor, yani doğrudan ulaşılabilirdi.
- **Prizma çekirdeklerine renk dağıtılıyordu.** `createBoard`'ın dağıtım döngüsü sadece *duvarları*
  atlıyordu; çekirdek duvar değil. "Eşleşemez" diye tanımlanan nesne eşleşme gruplarına giriyordu.
- **Özel taş buzlu bir hücreye dövülüp buzu bedavaya siliyordu.** Artık çözülmüş bir hücre seçilir;
  grubun tamamı donmuşsa eşleşme sadece buz kırar, ödül vermez.
- **Kırılan sandığın altından "hayalet taş" çıkabiliyordu.** Engel hücresi hiç taş tutmamalı;
  `clearBlockerRemains` bunu artık garanti ediyor. Düşen bir çekirdeğin yolunu kesiyordu.
- **Prizma çekirdeğinin üstüne buz konabiliyordu.** Buz havuzu `freeFor()`'dan geliyordu, o da
  sadece *duvarları* dışlıyor. Donmuş bir çekirdek itilemez — cevabı olmayan bir bilmece.
- **`settle` kendini çağırıyordu.** Bir `perl` toplu-değişimi `collapse`'ı kendi sarmalayıcısının
  içinde de değiştirmişti; sonsuz özyineleme. `noUnusedLocals` "collapse hiç kullanılmıyor" diyerek
  ele verdi — bağımsız inceleme de yığın taşmasıyla doğruladı.
- **`shuffle` başarısız olunca oyun softlock oluyordu.** Buzla katılaşmış tahta karıştırılamaz.
  Kurtarma artık üç kademeli: karıştır → buz erit → kaybettir.

**Ekonomi ve durum**
- **Sonsuz altın musluğu.** `completeLevel` istatistikleri tekrar-oynamaya karşı koruyordu ama
  altını korumuyordu; kazanmak can harcamadığı için geçilmiş bir boss sonsuz kez oynanabiliyordu.
- **Bedava tahta çevirme.** Deneme sayacı girişte artıyordu, yani gir-çık = yeni dağıtım. Artık
  yalnızca kaybedince artar.
- **Tek reklam, iki ödül.** `showRewarded` modül düzeyinde tek bir reklam nesnesine dinleyici
  ekliyordu; iki teklif üst üste açıksa tek izleme iki ödül veriyordu. Artık aynı anda tek istek.
- **Bozuk kayıt haritayı çökertiyordu.** `totalStars()` doğrudan `r.stars` okuyordu; rehydrate
  artık her kaydı doğruluyor.
- **`expo-audio` modül kapsamında import ediliyordu.** Autolink olmayan bir derlemede bu, "sessizce
  çalışır" vaadine rağmen açılışta çökme demekti. Artık korumalı `require` ile tembel yükleniyor.

**Kalibrasyon**
- **Kendi tahtalarına ezberliyordu.** train/validate/test ayrımı eklendi.
- **Rastgele bot, nişan gerektiren hedefler için yanlış vekildi.** Hedef-farkındalıklı bota geçildi.

**Görsel / araç zinciri**
- **Expo Go'da SVG `url(#id)` referansları sessizce başarısız oluyor.** Expo Go kendi
  önceden derlenmiş react-native-svg native modülünü taşır; JS tarafı daha yeniyken
  gradient/clip fırça referansları çözülmez — gradient **siyah** dolguya düşer, clip yok
  sayılır. Tahtadaki her taşın üstünde koyu bir elips olarak ortaya çıktı. `Gem.tsx` bu
  yüzden bilinçli olarak **tamamen gradient'siz ve clip'siz**: hacim facet tonlarından,
  taç parlaklığı silüetin ışık odağına doğru ölçeklenmiş iç kopyalarından gelir (dışbükey
  şekillerde kırpma gerektirmez). Dosyanın başındaki yorum bu kısıtı anlatır.
- **`CI=1` ile başlatılan Metro dosya izleyicisini kapatır.** Her düzenlemeden sonra
  uygulama yeniden açılsa bile **başlangıçtaki bundle** servis edilir — "düzeltme işe
  yaramadı" sanrısının ta kendisi. Üç ayrı Gem düzeltmesi bu yüzden "etkisiz" göründü;
  gerçekte hiç yüklenmemişlerdi. Geliştirmede Metro'yu daima izleme modunda başlat
  (`npx expo start`, CI değişkeni olmadan).
- **Derin bağlantıyla bölüm açma:** `exp://…/--/?level=N` (yayında `prismfall://?level=N`)
  doğrudan bölüme girer. Bildirim/pazarlama linkleri için standart; `tryStart` üzerinden
  geçtiği için kalp ve kilit ekonomisini atlayamaz.
- **Bot `drop` hedefine kördü.** Çekirdek dibe varana kadar `goalProgress` sıfır kalıyordu, yani
  çekirdeği altı sıra aşağı itmek "hiçbir şey yapmamak"la aynı görünüyordu. Kalibratör bu çırpınmayı
  "bu bölüm çok zor" diye okuyup bütün çekirdek bölümlerini 2 çekirdeğe indiriyordu — 24 bölüm
  birbirinin aynısı oluyordu. Bota **her inen sıra için kısmi kredi** verildi (`coreDescent`).
- **Hamle ayarlayıcısı gürültülü ızgaranın argmin'ini alıyordu.** Monoton bir yanıtta bu, uzaktaki
  şanslı bir okumanın doğru cevabı yenmesine izin verir. İkili aramaya geçildi.

> Dördü de aynı dersin farklı yüzleri: **ölçü aracın gerçeği temsil etmiyorsa, ürettiğin zorluk
> eğrisi oyuncunun değil aracının zayıflığıdır.** Her seferinde çözüm sayıları oynamak değil,
> ölçüyü düzeltmek oldu — bir kez de mekaniğin kendisini.
