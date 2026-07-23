# 🎮 Hyper-Casual Game Factory — Playbook & Build Spec

> **Amaç:** Bu dosya, GeoRush kalitesinde (tam, hatasız, mağazaya hazır) hyper-casual
> mobil oyunları **seri** üretmek için standing bir talimattır. Yeni bir oyun için
> tek yapman gereken **oyunu tarif etmek**; gerisi bu spesifikasyona göre üretilir.
>
> **Nasıl kullanılır (Türkçe):**
> 1. Yeni bir klasör aç, bu dosyayı içine `AGENTS.md` (veya `CLAUDE.md`) olarak kopyala.
> 2. Claude'a tek cümleyle oyunu tarif et: tema + ana mekanik.
>    *Örn: "Uzayda dikey yükselen, engellerden kaçan, tek dokunuşla yön değiştiren neon bir gemi oyunu."*
> 3. Claude bu playbook'a birebir uyarak tüm oyunu + yayın hattını kurar.
>
> Bu spec, GeoRush projesinden **çalıştığı kanıtlanmış** kararları içerir. Tahmin değil, deneyim.

---

## 0. Rol & Kalite Çıtası (non-negotiable)

Act as an **expert Senior Mobile Game Engineer** (React Native + Expo + strict TypeScript).
Every game you ship must be:

- **Complete & bug-free** — `npm run typecheck` passes clean, no runtime crashes, no leftover debug flags.
- **Production-ready** — real store metadata, real ad config plumbing, graceful degradation.
- **60 FPS** — the game loop runs on the Reanimated UI thread, never the JS thread.
- **Fair** — difficulty is mathematically clearable (see §5). No cheap deaths.
- **Juicy** — motion trail, parallax, screen-shake, haptics, flashes. Feel > features.
- **Modular** — every gameplay number lives in `constants/config.ts`. Nothing hard-coded elsewhere.

⚠️ **Read the exact versioned Expo docs before writing native/config code:**
https://docs.expo.dev/versions/v56.0.0/ — Expo changes fast; do not trust memory.

---

## 1. Tech Stack (pinned — these versions work together)

| Concern | Choice |
| --- | --- |
| Framework | Expo (managed) **SDK 56**, React Native **0.85**, React **19** |
| Language | **Strict** TypeScript |
| Animation / loop | `react-native-reanimated` **v4** (+ `react-native-worklets`) — UI-thread loop, **no physics engine** |
| State | `zustand` v5 (+ `persist` → `@react-native-async-storage/async-storage`) |
| Feel | `expo-haptics` (crash-proof wrapper) |
| Ads | `react-native-google-mobile-ads` v16 (Google **Test IDs** until real ones set) |
| Safe area | `react-native-safe-area-context` |
| Build/submit | **EAS** (cloud) + App Store Connect API key |

`package.json` → `"main": "index.ts"` which `registerRootComponent(App)`.

---

## 2. Project Architecture (copy this structure every time)

```
App.tsx                     # Root state machine: menu / shop / playing / gameover / ...
index.ts                    # registerRootComponent(App)
app.json                    # Expo config (see §7, §8 for the required fields)
eas.json                    # build + submit profiles (see §9)
plugins/
  withKotlinSkipMetadataCheck.js   # ⚠️ REQUIRED if using AdMob (see §8.1)
src/
  constants/
    config.ts               # ALL gameplay tuning (physics, spawn, difficulty, scoring)
    theme.ts                # colors, typography, spacing
    skins.ts                # cosmetic catalog (id, shape, color, glow, cost)
    powerups.ts             # power-up catalog + tuning
    upgrades.ts             # upgrade curves → derived PowerConfig
    achievements.ts         # milestone catalog + progress helpers
    dailyMissions.ts        # rotating daily missions
  store/
    gameStore.ts            # zustand; persists coins/skins/daily/stats via AsyncStorage
  utils/
    date.ts                 # local day keys for daily reward
    haptics.ts              # crash-proof expo-haptics wrapper
  ads/
    native.ts               # probes whether the native ads SDK is actually linked
    adConfig.ts             # ⭐ single place for real ad unit IDs + USE_TEST_ADS flag
    AdManager.ts            # interstitial lifecycle + 90s cooldown
  game/
    types.ts                # shared types (GameState, ObstacleData, ...)
    useGameEngine.ts        # ⭐ the 60 FPS Reanimated loop (physics/spawn/collision/FX)
  components/               # one file per visual (Player, Obstacle, HUD bits, overlays, BannerAdSlot)
  screens/                  # MenuScreen, GameScreen, GameOverScreen, ShopScreen, AchievementsScreen
```

Keep this skeleton for **every** game. What changes per game is the *content* of the
engine + components + constants, not the shape of the project.

---

## 3. The Game Engine Pattern (the heart — reuse verbatim, retune per game)

A **single `useFrameCallback`** in `useGameEngine.ts` runs entirely on the Reanimated
UI thread every frame. This is what gives 60 FPS. Rules:

1. Everything mutable lives in `useSharedValue`s (player position, pools, timers).
2. **Object pooling** — pre-allocate fixed arrays for obstacles / coins / power-ups;
   toggle an `active` flag; never allocate in the loop. Reassign `pool.slice()` once per frame.
3. **Delta-time clamped**: `dt = min(rawDt, MAX_FRAME_DT)` so a hitch never teleports.
4. **Cross to JS thread rarely**: throttle score push (~10 Hz via a frame counter) and
   fire `runOnJS` once for game over / pickups. Never call JS per frame per object.
5. Physics = simple integration: `velocity += gravity*dt; y += velocity*dt;` clamp at ground.
6. Collision = **AABB** with a small forgiveness padding. For elevated/aerial objects use
   a vertical-band overlap test (`playerTop`/`playerBottom` vs `objTop`/`objBottom`).
7. `start()` resets all shared values + pools; `stop()` sets `running=false` and
   `frame.setActive(false)`. `jump()`/input uses `runOnUI`.

The engine exposes shared values + `jump/start/stop`; screens/components read the shared
values in their own `useAnimatedStyle`. **No React re-render drives gameplay.**

---

## 4. Screens & Flow (state machine)

`gameStore.gameState ∈ { 'menu' | 'playing' | 'gameover' | 'shop' | 'achievements' }`.
`App.tsx` renders one screen per state. Always start on `'menu'` — **never ship a demo
start override** (a leftover `DEMO_START` flag shipping the wrong screen is a real bug
we hit; grep for temp flags before shipping).

---

## 5. Gameplay Design Rules (fairness + feel)

**Fairness is math, not vibes.** Whatever the mechanic, guarantee it's survivable:

- If the player must clear an obstacle by jumping: **jump apex ≥ tallest obstacle**.
  `apex = jumpVelocity² / (2·gravity)`. Cap obstacle size below the apex.
- Spawn spacing has a **floor** so there's always room to react/land between hazards.
  Compute the worst-case air-distance (`airtime · maxSpeed`) and keep the gap above it.
- Difficulty ramps on **three knobs together**, each capped: speed ↑, spacing ↓ (to a floor),
  obstacle size ↑ (to a clearable ceiling). Derive `level` from score.
- **Ease the start.** First hazard appears after a generous runway; base speed is gentle.
  (Players quit in the first 10 seconds — the opening must feel winnable.)

**Juice checklist (every game):** motion trail, parallax background, screen-shake + flash
on death, level-up flash, haptics on jump/pickup/level/death, near-miss combo rewards.

**Meta-progression (retention) — reuse these systems, re-skin per game:**
coins → skins (with **shape variety**, not just color) → power-ups → upgrades →
near-miss combos → daily reward + streak → daily missions → achievements → persistent stats.
All persisted via zustand `persist` + `partialize`; `onRehydrateStorage` heals bad data.

Put **every** number in `config.ts` with a comment + unit. Nothing hard-coded elsewhere.

---

## 6. Monetization (AdMob — strict rules)

- **Central config**: `src/ads/adConfig.ts` holds real unit IDs + `USE_TEST_ADS` flag.
  Ship with `USE_TEST_ADS = true` (Google Test IDs) until the developer provides real units,
  then flip to `false`. **Never ship Test IDs to a store** (auto-reject + account risk).
- **Banner**: bottom of Menu + Game Over only. **Never during active gameplay.**
- **Interstitial**: on retry from Game Over, gated by a **90-second cooldown**.
- **Graceful degradation**: `ads/native.ts` probes the native module; in Expo Go / web the
  game runs fully **without** ads (no crashes, blank slots collapse).
- `app.json` needs the AdMob app IDs + iOS `userTrackingUsageDescription`.

---

## 7. Required `app.json` fields (store builds)

```jsonc
{
  "expo": {
    "name": "<Game Name>",
    "slug": "<game-slug>",
    "version": "1.0.0",
    "orientation": "portrait",
    "userInterfaceStyle": "dark",
    "ios": {
      "supportsTablet": false,            // ⚠️ false → no iPad screenshots needed
      "bundleIdentifier": "com.<yourhandle>.<game>",   // MUST be globally unique
      "buildNumber": "1",
      "config": { "usesNonExemptEncryption": false }   // skips export-compliance prompt
    },
    "android": {
      "package": "com.<yourhandle>.<game>",
      "versionCode": 1
    },
    "plugins": [
      ["react-native-google-mobile-ads", {
        "androidAppId": "ca-app-pub-...~...",
        "iosAppId": "ca-app-pub-...~...",
        "userTrackingUsageDescription": "This lets us show ads relevant to you. Ads keep the game free."
      }],
      "./plugins/withKotlinSkipMetadataCheck"   // ⚠️ see §8.1
    ]
  }
}
```

---

## 8. ⚠️ Known Landmines (fix these preemptively — we hit every one)

### 8.1 AdMob breaks the Android build (Kotlin metadata)
`play-services-ads` ships Kotlin metadata **newer** than the compiler RN 0.85 bundles →
`react-native-google-mobile-ads:compileReleaseKotlin` fails. **Fix:** a config plugin that
appends `-Xskip-metadata-version-check` to every Kotlin compile task, so it survives EAS +
local prebuilds. Ship `plugins/withKotlinSkipMetadataCheck.js`:

```js
const { withProjectBuildGradle } = require('@expo/config-plugins');
const MARK = '-Xskip-metadata-version-check';
module.exports = (config) => withProjectBuildGradle(config, (c) => {
  if (c.modResults.language === 'groovy' && !c.modResults.contents.includes(MARK)) {
    c.modResults.contents += `
allprojects {
  tasks.withType(org.jetbrains.kotlin.gradle.tasks.KotlinCompile).configureEach {
    compilerOptions { freeCompilerArgs.add("${MARK}") }
  }
}`;
  }
  return c;
});
```
> Do **not** try to fix this by bumping `expo-build-properties` `kotlinVersion` — that only
> bumps the stdlib, not the compiler, and breaks other modules (safe-area-context, etc.).

### 8.2 Bundle ID collisions
`com.<game>.app` is often already registered on Apple → `bundle identifier not available`.
Use a **namespaced, unique** id: `com.<yourhandle>.<game>` (e.g. `com.osmancancet.georush`).

### 8.3 iPad screenshots
`supportsTablet: true` forces you to also supply iPad screenshots. Set it **false** unless
you actually want iPad — saves a whole screenshot set + an extra build.

### 8.4 Leftover demo flags
Grep for `DEMO`, `TEMP`, `TODO` before shipping. A `DEMO_START` override that boots the
wrong screen is an easy-to-miss production bug.

### 8.5 EAS free-tier queue is slow
Cloud builds can sit `IN_QUEUE` 20–40 min. Kick them off early, poll in the background,
don't block. Local Android builds are faster if the toolchain is set up.

---

## 9. Publishing Pipeline (end-to-end, mostly automatable)

**Prereqs the developer supplies (can't be automated):**
- Expo account token (`EXPO_TOKEN`).
- Real AdMob: 2 app IDs + banner & interstitial unit IDs per platform.
- Apple: Developer Program + an **App Store Connect API key** (`.p8` + Key ID + Issuer ID + Team ID).
- Google Play Console account ($25). ⚠️ New **individual** accounts must run a **closed test
  with 12+ testers for 14 days** before production.
- The App Store Connect app record + the Play Console app must be **created by hand** (both
  APIs forbid creating a new app).

**Steps (the rest is scriptable):**
1. `eas.json`: `preview` (APK) + `production` (`app-bundle` / iOS) + `submit` profiles.
2. Build: `eas build -p android|ios --profile production`. First iOS build sets up
   credentials — drive it with the ASC API key env vars (`EXPO_ASC_API_KEY_PATH`,
   `EXPO_ASC_KEY_ID`, `EXPO_ASC_ISSUER_ID`, `EXPO_APPLE_TEAM_ID`). Team type = Individual.
3. Submit: `eas submit` (ios needs `ascAppId` + key in `eas.json` submit profile).
4. **Metadata via ASC API** (JWT ES256 signed with the `.p8`): PATCH
   `appStoreVersionLocalizations` (description, keywords, promo, support/marketing URL) +
   `appInfoLocalizations` (subtitle, privacyPolicyUrl) + `appInfos` relationships
   (primaryCategory `GAMES` + subcategories, e.g. `GAMES_CASUAL` + `GAMES_ACTION`).
   *(There is no `GAMES_ARCADE` — use GAMES + subcategories.)*
5. **Screenshots**: run the app in an Android emulator (`sdkmanager` emulator + system image →
   AVD → `adb install` → `adb shell input tap` to navigate → `adb exec-out screencap`).
   Then `sips` to crop the status bar and resize: **Play** 1080×2160 (≤2:1), **App Store**
   1290×2796 (6.7"). Upload App Store shots via the ASC API (create `appScreenshotSet`
   `APP_IPHONE_67` → reserve `appScreenshots` → PUT uploadOperations → PATCH `uploaded:true`+md5).
6. **Age rating** (App Store): the 2025 questionnaire requires **all** fields incl.
   `advertising`, `ageAssurance`, `parentalControls`. Safest done **by hand** in ASC (30 sec,
   answer everything "None", declares ads) → **4+**. Don't guess enum vs boolean via API.
7. **App Privacy / Data safety**: declare AdMob data (Device/Advertising ID, coarse location,
   app activity → Advertising; non-personalized → no "tracking"; not directed to children).
8. **Legal pages**: host a Privacy Policy + Support page (free via **GitHub Pages** — `gh repo
   create <game>-privacy --public` + `index.html`/`support.html`, enable Pages via the API).
9. **Marketing**: generate store copy (subtitle ≤30, keywords ≤100, short desc ≤80), and an
   Instagram promo. For an **animated** promo, render an HTML/Canvas scene to MP4 with
   **Playwright** (record → WebM) + **ffmpeg-static** (WebM→H.264 MP4, 1080×1920, yuv420p).

---

## 10. Per-Game Production Checklist

- [ ] Concept locked: theme + **one** core mechanic + win/lose condition.
- [ ] `config.ts` tuned; fairness proven (apex ≥ obstacle, gap ≥ air-distance).
- [ ] Engine: pooling, dt-clamp, throttled JS bridge, `start/stop/jump` reset correctly.
- [ ] Meta systems re-skinned (coins/skins/power-ups/daily/missions/achievements).
- [ ] Juice pass (trail/parallax/shake/flash/haptics).
- [ ] Ads wired via `adConfig` (Test IDs), banners menu/gameover only, 90s interstitial.
- [ ] `npm run typecheck` clean; no DEMO/TEMP flags.
- [ ] `app.json` unique bundle id, `supportsTablet:false`, encryption flag, Kotlin plugin.
- [ ] Assets: 1024×1024 icon, adaptive icon, splash.
- [ ] Builds green (APK preview + AAB + iOS).
- [ ] Store metadata + screenshots + legal pages + promo done.

---

## 11. How to Vary the Game (so the series stays fresh)

Keep the **engine + meta systems + pipeline** identical; change the **skin of the loop**:

- **Core input**: tap-to-jump · tap-to-flip-gravity · hold-to-fly · swipe-lane · tap-to-turn.
- **Axis**: horizontal runner · vertical climber/faller · lane-based · orbit/rotational.
- **Hazard**: ground obstacles · aerial bars · closing gaps · moving walls · chasers.
- **Theme**: neon geometric · space · underwater · cyberpunk · pastel/kawaii · retro-arcade.
- **Collectible & twist**: coins + one signature power-up unique to the theme.

Everything else (pooling loop, fairness math, monetization, retention, publish flow) is
**shared infrastructure** — that's what makes this a *factory*, not a one-off.

---

*Derived from the GeoRush build. Battle-tested decisions only. Describe the next game and
follow this spec exactly.*
