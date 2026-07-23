/**
 * The level itself, plus the moments the game monetises.
 *
 * Three of the four rewarded placements live here:
 *   - before the level  -> free booster (first attempt only; a retry already gets an offer)
 *   - out of moves      -> +5 moves (bounded by CONTINUE.maxRewardedContinuesPerAttempt)
 *   - level complete    -> double the coins
 * The fourth (out of lives -> +1 heart) is upstream, on the map.
 *
 * No banner is mounted while the board is live (GAME-FACTORY §6). The
 * interstitial fires only on *retry from the fail screen*, and only once its
 * 90-second cooldown and the first-few-levels grace period have passed.
 *
 * This screen is remounted per attempt (App keys it on `levelId:attempt`), so
 * there is no stale-engine path when the player retries.
 */
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { maybeShowInterstitial, noteLevelCompleted } from '../ads/AdManager';
import { BannerAdSlot } from '../components/BannerAdSlot';
import { BoardView } from '../components/BoardView';
import { SceneBackground } from '../components/SceneBackground';
import { BoosterBar, HUD } from '../components/HUD';
import { Icon } from '../components/Icon';
import { RewardedOffer } from '../components/RewardedOffer';
import { Button, Panel, StarRow } from '../components/ui';
import { getBooster, type BoosterId } from '../constants/boosters';
import { CONTINUE, ECONOMY, TOTAL_LEVELS } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPE } from '../constants/theme';
import { T } from '../constants/strings';
import { getWorld } from '../constants/worlds';
import { useMatchEngine, type PendingBooster } from '../game/useMatchEngine';
import { applyRunStatsToMissions, useGameStore } from '../store/gameStore';

type Overlay =
  | 'none'
  | 'preLevel'
  | 'outOfMoves'
  | 'won'
  | 'lost'
  | 'doubleReward'
  | 'worldUnlocked'
  | 'finale';

interface GameScreenProps {
  levelId: number;
  attempt: number;
  onExit: () => void;
  onNextLevel: (levelId: number) => void;
  onRetry: () => void;
}

export function GameScreen({ levelId, attempt, onExit, onNextLevel, onRetry }: GameScreenProps) {
  const { width, height } = useWindowDimensions();
  const boosters = useGameStore((s) => s.boosters);
  const useBooster = useGameStore((s) => s.useBooster);
  const grantRandomBooster = useGameStore((s) => s.grantRandomBooster);
  const completeLevel = useGameStore((s) => s.completeLevel);
  const failLevel = useGameStore((s) => s.failLevel);
  const addCoins = useGameStore((s) => s.addCoins);
  const addStats = useGameStore((s) => s.addStats);
  const totalStars = useGameStore((s) => s.totalStars());

  const consumeBooster = useCallback(
    (booster: NonNullable<PendingBooster>) => {
      useBooster(booster);
    },
    [useBooster],
  );

  const engine = useMatchEngine(levelId, attempt, { onBoosterConsumed: consumeBooster });
  const { state } = engine;
  const world = getWorld(state.spec.world);

  // A retry has already been offered an ad on the fail screen; don't stack another.
  const [overlay, setOverlay] = useState<Overlay>(attempt === 1 ? 'preLevel' : 'none');
  const [earnedCoins, setEarnedCoins] = useState(0);
  const [banked, setBanked] = useState(false);

  // Fill the width; the board is the star of the screen, so give it the room.
  // The height cap keeps HUD + board + boosters on screen for short devices.
  const boardSize = Math.min(width - SPACING.sm * 2, 560, height - 280);

  /** Rolls the finished run into progress, coins, stats and missions — exactly once. */
  const bankWin = useCallback((): number => {
    if (banked) return earnedCoins;
    setBanked(true);

    // The store owns the whole payout, including the leftover-move bonus, so a
    // replay cannot be paid twice for the same level.
    const coins = completeLevel(levelId, engine.stars, state.score, state.movesLeft);

    addStats({
      tilesCleared: state.stats.tilesCleared,
      specialsCreated: state.stats.specialsCreated,
      bestCascade: state.stats.bestCascade,
    });
    applyRunStatsToMissions({
      tilesCleared: state.stats.tilesCleared,
      specialsCreated: state.stats.specialsCreated,
      bestCascade: state.stats.bestCascade,
      cratesBroken: state.stats.cratesBroken,
      jellyCleared: state.stats.jellyCleared,
      ingredientsDropped: state.stats.ingredientsDropped,
    });

    noteLevelCompleted();
    return coins;
  }, [
    addStats,
    banked,
    completeLevel,
    earnedCoins,
    engine.stars,
    levelId,
    state.movesLeft,
    state.score,
    state.stats,
  ]);

  useEffect(() => {
    if (state.status === 'won' && overlay !== 'won' && overlay !== 'doubleReward') {
      setEarnedCoins(bankWin());
      setOverlay('won');
    } else if (state.status === 'lost' && overlay === 'none') {
      setOverlay(engine.canBuyContinue ? 'outOfMoves' : 'lost');
    }
  }, [bankWin, engine.canBuyContinue, overlay, state.status]);

  /* ---------------------------------------------------------- boosters */

  const onUseBooster = useCallback(
    (id: BoosterId) => {
      if ((boosters[id] ?? 0) <= 0) return;
      const booster = getBooster(id);

      if (booster.needsTarget) {
        // Arm it; the engine charges only once a legal target is tapped.
        const target: PendingBooster = id === 'hammer' ? 'hammer' : 'rocket';
        engine.armBooster(engine.pendingBooster === target ? null : target);
        return;
      }
      // Untargeted (shuffle): charge only if the board actually re-dealt.
      if (engine.useShuffleBooster()) useBooster(id);
    },
    [boosters, engine, useBooster],
  );

  /* ------------------------------------------------------------ retry */

  /**
   * `failLevel` spends the heart and bumps the attempt counter, which reseeds the
   * deal — so the remount that `onRetry` triggers lands on a fresh board.
   * `setOverlay('lost')` rather than `'none'` keeps the win/lose effect from
   * re-deciding the overlay while the run is still in a lost state.
   */
  const retry = useCallback(async () => {
    failLevel(levelId);
    await maybeShowInterstitial();
    onRetry();
  }, [failLevel, levelId, onRetry]);

  const quitAfterLoss = useCallback(() => {
    failLevel(levelId);
    onExit();
  }, [failLevel, levelId, onExit]);

  /**
   * Abandoning a level costs a heart, but only once the player has played a move.
   * Backing out before touching anything is free — and harmless, because entering
   * a level no longer re-rolls its deal (see `startLevel`). The same board is
   * waiting when the player comes back.
   */
  const abandon = useCallback(() => {
    if (state.status === 'playing' && state.moveSeq > 0) failLevel(levelId);
    onExit();
  }, [failLevel, levelId, onExit, state.moveSeq, state.status]);

  /**
   * Beating a boss opens a world, and finishing the last one ends the game.
   * Both are the biggest moments the game has; walking straight back to the map
   * would throw them away.
   */
  const closeWin = useCallback(() => {
    if (levelId >= TOTAL_LEVELS) {
      setOverlay('finale');
      return;
    }
    if (state.spec.isBoss) {
      setOverlay('worldUnlocked');
      return;
    }
    onNextLevel(levelId + 1);
  }, [levelId, onNextLevel, state.spec.isBoss]);

  const nextWorld = state.spec.isBoss ? getWorld(state.spec.world + 1) : null;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <SceneBackground gradient={world.gradient} accent={world.accent} seed={state.spec.world} intensity={0.7} />

      <View style={styles.header}>
        <Button icon="close" variant="ghost" compact onPress={abandon} style={styles.close} />
      </View>

      <View style={styles.playArea}>
        <View style={styles.hud}>
          <HUD
            level={levelId}
            movesLeft={state.movesLeft}
            score={state.score}
            goals={state.spec.goals}
            progress={state.goalProgress}
            isBoss={state.spec.isBoss}
            accent={world.accent}
          />
        </View>

        <View style={styles.boardWrap}>
          <BoardView
            board={state.board}
            size={boardSize}
            selected={engine.selected}
            pendingBooster={engine.pendingBooster}
            hint={engine.hint}
            rejected={engine.rejected}
            fx={state.fx}
            cascade={state.lastCascade}
            gain={state.lastGain}
            moveSeq={state.moveSeq}
            accent={world.accent}
            onTouchCell={engine.touchCell}
            onSwipe={engine.swipe}
          />
          {state.shuffling && (
            <View style={styles.shuffleNotice}>
              <Text style={styles.shuffleText}>{T.noMovesShuffling}</Text>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <BoosterBar
            counts={boosters}
            armed={engine.pendingBooster}
            onUse={onUseBooster}
            disabled={state.status !== 'playing'}
          />
        </View>
      </View>

      {/* rewarded #1 — a free booster before the first attempt */}
      <RewardedOffer
        visible={overlay === 'preLevel'}
        placement="free_booster"
        icon="gift"
        title={T.freeBoosterTitle}
        body={T.freeBoosterBody}
        cta={T.freeBoosterCta}
        onGranted={() => {
          grantRandomBooster();
          setOverlay('none');
        }}
        onDeclined={() => setOverlay('none')}
      />

      {/* rewarded #2 — +5 moves when the board runs dry */}
      <RewardedOffer
        visible={overlay === 'outOfMoves'}
        placement="out_of_moves"
        icon="timer"
        tint={COLORS.star}
        title={T.outOfMovesTitle}
        body={T.outOfMovesBody(CONTINUE.movesPerRewardedContinue)}
        cta={T.outOfMovesCta(CONTINUE.movesPerRewardedContinue)}
        onGranted={() => setOverlay(engine.continueWithMoves() ? 'none' : 'lost')}
        onDeclined={() => setOverlay('lost')}
      />

      {/* rewarded #3 — double the coins on a win */}
      <RewardedOffer
        visible={overlay === 'doubleReward'}
        placement="double_reward"
        icon="coin"
        title={T.doubleRewardTitle}
        body={T.doubleRewardBody(earnedCoins)}
        cta={T.doubleRewardCta}
        declineLabel={T.claimReward}
        onGranted={() => {
          addCoins(earnedCoins * (ECONOMY.doubleRewardMultiplier - 1));
          closeWin();
        }}
        onDeclined={closeWin}
      />

      {overlay === 'won' && (
        <View style={styles.overlay}>
          <Panel style={styles.resultPanel}>
            <Text style={styles.resultTitle}>
              {state.spec.isBoss ? T.bossDefeated : T.levelComplete}
            </Text>
            <StarRow stars={engine.stars} size={40} />
            <Text style={styles.resultScore}>
              {T.score}: {state.score}
            </Text>
            <View style={styles.coinLine}>
              <Icon name="coin" size={22} color={COLORS.gold} />
              <Text style={styles.coinValue}>+{earnedCoins}</Text>
            </View>
            <Button
              label={T.doubleRewardCta}
              icon="play-ad"
              variant="gold"
              onPress={() => setOverlay('doubleReward')}
              style={styles.stretch}
            />
            <Button label={T.claimReward} variant="ghost" onPress={closeWin} />
          </Panel>
          <BannerAdSlot />
        </View>
      )}

      {overlay === 'lost' && (
        <View style={styles.overlay}>
          <Panel style={styles.resultPanel}>
            <Text style={styles.resultTitle}>{T.levelFailed}</Text>
            <Text style={styles.resultScore}>
              {T.score}: {state.score}
            </Text>
            <Button label={T.retry} icon="retry" variant="primary" onPress={retry} style={styles.stretch} />
            <Button label={T.back} variant="ghost" onPress={quitAfterLoss} />
          </Panel>
          <BannerAdSlot />
        </View>
      )}

      {overlay === 'worldUnlocked' && nextWorld && (
        <View style={styles.overlay}>
          <Panel style={[styles.resultPanel, { borderColor: nextWorld.accent }]}>
            <View style={[styles.celebrationRing, { borderColor: nextWorld.accent, shadowColor: nextWorld.accent }]}>
              <Icon name={nextWorld.icon} size={48} color={nextWorld.accent} />
            </View>
            <Text style={[styles.resultTitle, { color: nextWorld.accent }]}>
              {T.worldUnlocked(nextWorld.name)}
            </Text>
            <Text style={styles.resultSub}>{T.worldUnlockedBody(nextWorld.tagline)}</Text>
            <Button
              label={T.enterWorld}
              variant="gold"
              onPress={() => onNextLevel(levelId + 1)}
              style={styles.stretch}
            />
            <Button label={T.back} variant="ghost" onPress={onExit} />
          </Panel>
          <BannerAdSlot />
        </View>
      )}

      {overlay === 'finale' && (
        <View style={styles.overlay}>
          <Panel style={styles.resultPanel}>
            <View style={[styles.celebrationRing, { borderColor: COLORS.gold, shadowColor: COLORS.gold }]}>
              <Icon name="crown" size={48} color={COLORS.gold} />
            </View>
            <Text style={styles.resultTitle}>{T.gameComplete}</Text>
            <Text style={styles.resultSub}>{T.gameCompleteBody}</Text>
            <View style={styles.coinLine}>
              <Icon name="star" size={22} color={COLORS.star} />
              <Text style={[styles.coinValue, { color: COLORS.star }]}>
                {totalStars} / {TOTAL_LEVELS * 3}
              </Text>
            </View>
            <Button label={T.back} variant="gold" onPress={onExit} style={styles.stretch} />
          </Panel>
          <BannerAdSlot />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  header: { flexDirection: 'row', paddingHorizontal: SPACING.sm },
  close: { paddingHorizontal: SPACING.md },
  playArea: { flex: 1, justifyContent: 'space-evenly' },
  hud: { paddingHorizontal: SPACING.md },
  boardWrap: { alignItems: 'center', justifyContent: 'center' },
  footer: { paddingHorizontal: SPACING.md, paddingBottom: SPACING.sm },

  shuffleNotice: {
    position: 'absolute',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    backgroundColor: 'rgba(0,0,0,0.82)',
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  shuffleText: { ...TYPE.label, color: COLORS.text },

  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: COLORS.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  resultPanel: { width: '100%', maxWidth: 380, alignItems: 'center', gap: SPACING.md },
  resultTitle: { ...TYPE.title, color: COLORS.text, textAlign: 'center' },
  resultSub: { ...TYPE.label, color: COLORS.textDim, textAlign: 'center' },
  resultScore: { ...TYPE.body, color: COLORS.textDim },
  coinLine: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  coinValue: { ...TYPE.title, color: COLORS.gold },
  celebrationRing: {
    width: 88,
    height: 88,
    borderRadius: RADIUS.pill,
    borderWidth: 2.5,
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.6,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  stretch: { alignSelf: 'stretch' },
});
