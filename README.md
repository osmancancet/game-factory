# 🎮 Oyun Fabrikası — başlangıç kiti

GeoRush kalitesinde hyper-casual oyunları seri üretmek için yeniden kullanılabilir kit.

## Yeni oyuna nasıl başlanır
1. Yeni bir oyun klasörü aç.
2. Buradan şunları o klasöre kopyala:
   - `GAME-FACTORY.md`  → klasörde **`AGENTS.md`** (veya `CLAUDE.md`) olarak
   - `PUBLISH-RUNBOOK.md`
   - `tooling/`  (ASC API + build/promo scriptleri)
   - `plugins/withKotlinSkipMetadataCheck.js`  (AdMob Android build fix — ŞART)
3. Claude'a oyunu **tek cümleyle** tarif et (tema + ana mekanik).
4. Claude GAME-FACTORY.md'ye göre oyunu kurar, PUBLISH-RUNBOOK.md'ye göre yayınlar.

## Dosyalar
| Dosya | Ne |
| --- | --- |
| `GAME-FACTORY.md` | *Ne inşa edilecek* — mimari, motor deseni, kalite, tuzaklar |
| `PUBLISH-RUNBOOK.md` | *Nasıl yayınlanır* — 11 faz, komutlar, manuel adımların tam cevapları |
| `tooling/` | Çalışan ship scriptleri (asc.js, submit, screenshots, promo…) |
| `plugins/` | AdMob Kotlin metadata fix config-plugin'i |

> tooling/ içindeki id'ler/metinler GeoRush'ın — dolu örnek olarak bırakıldı, her oyunda değiştir.
