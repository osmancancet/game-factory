/**
 * Root state machine: menu / map / playing / shop / achievements.
 *
 * Two things live here rather than in a screen:
 *
 *   - the fourth rewarded placement (out of lives -> +1 heart). Every path into
 *     a level goes through `tryStart`, so there is exactly one place that can
 *     turn away a player with no hearts, and exactly one place that offers them
 *     the ad instead of a 30-minute wait.
 *
 *   - the level's attempt number as a React key. Retrying remounts GameScreen
 *     with a fresh deal, so no stale engine can survive a retry.
 */
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { initAds } from './src/ads/AdManager';
import { initAudio, releaseAudio, setSoundEnabled } from './src/audio/sfx';
import { RewardedOffer } from './src/components/RewardedOffer';
import { LIVES, TOTAL_LEVELS } from './src/constants/config';
import { COLORS } from './src/constants/theme';
import { T } from './src/constants/strings';
import { AchievementsScreen } from './src/screens/AchievementsScreen';
import { GameScreen } from './src/screens/GameScreen';
import { MapScreen } from './src/screens/MapScreen';
import { MenuScreen } from './src/screens/MenuScreen';
import { ShopScreen } from './src/screens/ShopScreen';
import { useGameStore } from './src/store/gameStore';

export default function App() {
  const screen = useGameStore((s) => s.screen);
  const activeLevel = useGameStore((s) => s.activeLevel);
  const go = useGameStore((s) => s.go);
  const startLevel = useGameStore((s) => s.startLevel);
  const exitLevel = useGameStore((s) => s.exitLevel);
  const grantLife = useGameStore((s) => s.grantLife);
  const refreshLives = useGameStore((s) => s.refreshLives);
  const refreshDaily = useGameStore((s) => s.refreshDaily);
  const attempt = useGameStore((s) => (activeLevel ? s.attemptOf(activeLevel) : 0));

  const [outOfLives, setOutOfLives] = useState(false);
  const [pendingLevel, setPendingLevel] = useState<number | null>(null);

  useEffect(() => {
    void initAds();
    // The audio session opens once; the persisted mute flag decides whether
    // anything ever comes out of it.
    void initAudio().then(() => setSoundEnabled(useGameStore.getState().soundOn));
    refreshDaily();
    refreshLives();
    return releaseAudio;
  }, [refreshDaily, refreshLives]);

  // Hearts accrue in the background; settle them the moment the app is looked at.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        refreshLives();
        refreshDaily();
      }
    });
    return () => sub.remove();
  }, [refreshDaily, refreshLives]);

  /** The only door into a level. No hearts -> offer the ad instead of a wait. */
  const tryStart = useCallback(
    (levelId: number) => {
      if (startLevel(levelId)) return;
      setPendingLevel(levelId);
      setOutOfLives(true);
    },
    [startLevel],
  );

  /**
   * Deep links: `prismfall://?level=N` (or, in Expo Go, `exp://…/--/?level=N`)
   * jumps straight into a level. The standard hook for notification and
   * marketing links — and it routes through `tryStart`, so it cannot bypass
   * hearts or the unlock gate: a locked id just leaves the player on the menu.
   */
  useEffect(() => {
    const startFromUrl = (url: string | null) => {
      if (!url) return;
      const match = /[?&]level=(\d+)/.exec(url);
      if (!match) return;
      const id = Number(match[1]);
      if (Number.isInteger(id) && id >= 1 && id <= TOTAL_LEVELS) tryStart(id);
    };
    void Linking.getInitialURL().then(startFromUrl);
    const sub = Linking.addEventListener('url', (e) => startFromUrl(e.url));
    return () => sub.remove();
  }, [tryStart]);

  const onLifeGranted = useCallback(() => {
    grantLife(LIVES.rewardedRefill);
    const level = pendingLevel;
    setPendingLevel(null);
    // Only dismiss the dialog if the level actually opens. Otherwise the player
    // would be left on the map with a heart, no dialog, and no level.
    if (level === null || startLevel(level)) setOutOfLives(false);
  }, [grantLife, pendingLevel, startLevel]);

  const onLifeDeclined = useCallback(() => {
    setOutOfLives(false);
    setPendingLevel(null);
    // Turning down the ad while mid-level would strand the player on a dead
    // board with no dialog and nothing to press. Send them back to the map.
    if (screen === 'playing') exitLevel();
  }, [exitLevel, screen]);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <View style={styles.root}>
          {screen === 'menu' && (
            <MenuScreen
              onPlay={() => go('map')}
              onShop={() => go('shop')}
              onAchievements={() => go('achievements')}
            />
          )}

          {screen === 'map' && <MapScreen onPlay={tryStart} onBack={() => go('menu')} />}

          {screen === 'playing' && activeLevel !== null && (
            <GameScreen
              // A new attempt is a new board: remount rather than reset in place.
              key={`${activeLevel}:${attempt}`}
              levelId={activeLevel}
              attempt={attempt}
              onExit={exitLevel}
              onNextLevel={tryStart}
              onRetry={() => tryStart(activeLevel)}
            />
          )}

          {screen === 'shop' && <ShopScreen onBack={() => go('menu')} />}
          {screen === 'achievements' && <AchievementsScreen onBack={() => go('menu')} />}

          {/* rewarded #4 — out of hearts */}
          <RewardedOffer
            visible={outOfLives}
            placement="out_of_lives"
            icon="heart"
            tint={COLORS.heart}
            title={T.outOfLives}
            body={T.outOfLivesBody}
            cta={T.refillLifeCta}
            declineLabel={T.back}
            onGranted={onLifeGranted}
            onDeclined={onLifeDeclined}
          />
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
});
