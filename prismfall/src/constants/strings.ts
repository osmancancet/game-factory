/**
 * All player-facing copy, in one place.
 * The game ships in Turkish; swapping this file (or keying it by locale) is the
 * only change needed to localise.
 */
export const T = {
  appName: 'Prismfall',
  tagline: 'Prizmaları birleştir, krallıkları uyandır',

  play: 'OYNA',
  shop: 'Mağaza',
  achievements: 'Başarımlar',
  back: 'Geri',
  retry: 'Tekrar Dene',
  soundOn: 'Ses Açık',
  soundOff: 'Ses Kapalı',

  level: (n: number) => `Bölüm ${n}`,
  moves: 'Hamle',
  score: 'Skor',
  locked: 'Kilitli',
  bossFight: 'BOSS',

  goalCollect: (n: number) => `${n} taş topla`,
  goalJelly: (n: number) => `${n} jöle temizle`,
  goalCrates: (n: number) => `${n} sandık kır`,
  goalDrop: (n: number) => `${n} çekirdek indir`,
  goalBoss: 'Çekirdeği yok et',

  statIngredients: 'İndirilen çekirdek',

  levelComplete: 'Bölüm Tamam!',
  levelFailed: 'Hamlen Bitti',
  bossDefeated: 'Boss Yenildi!',
  starsEarned: (n: number) => `${n} yıldız`,
  worldUnlocked: (name: string) => `${name} açıldı!`,
  worldUnlockedBody: (tagline: string) => tagline,
  enterWorld: 'Yeni Dünyaya Gir',

  gameComplete: 'Prizma Ustası',
  gameCompleteBody: 'Sekiz krallığın hepsini uyandırdın. 120 bölüm, 8 boss, tek prizma.',

  noMovesShuffling: 'Hamle kalmadı — karıştırılıyor',

  // Lives
  livesFull: 'Canların dolu',
  outOfLives: 'Canın Bitti',
  outOfLivesBody: 'Yeni bir can bekleyebilir ya da reklam izleyip hemen devam edebilirsin.',
  nextLifeIn: (t: string) => `Sonraki can: ${t}`,

  // Rewarded ads — the four placements
  continueFree: 'Devam Et',
  adUnavailable: 'Reklam şu an hazır değil — hediye senden olsun!',
  adLoading: 'Reklam yükleniyor…',

  outOfMovesTitle: 'Bir Hamle Daha?',
  outOfMovesBody: (n: number) => `Reklam izle, +${n} hamle kazan ve bölümü kurtar.`,
  outOfMovesCta: (n: number) => `+${n} Hamle`,

  refillLifeCta: '+1 Can',

  doubleRewardTitle: 'Ödülünü İkiye Katla',
  doubleRewardBody: (coins: number) => `${coins} altın kazandın. Reklam izle, ${coins * 2} altın al.`,
  doubleRewardCta: 'Ödülü 2 Katla',
  claimReward: 'Ödülü Al',

  freeBoosterTitle: 'Bedava Güçlendirici',
  freeBoosterBody: 'Bölüme bir güçlendiriciyle başla — reklam izlemen yeterli.',
  freeBoosterCta: 'Güçlendirici Kap',
  skip: 'Gerek Yok',

  // Boosters
  boosterHammer: 'Çekiç',
  boosterHammerDesc: 'Seçtiğin tek taşı parçalar',
  boosterShuffle: 'Karıştır',
  boosterShuffleDesc: 'Tahtayı yeniden dağıtır',
  boosterRocket: 'Roket',
  boosterRocketDesc: 'Seçtiğin taşa roket yerleştirir',

  // Shop — how to earn coins
  shopEarnTitle: 'Altın Nasıl Kazanılır?',
  shopEarnLevels: 'Bölümleri geç, yıldız başına altın kazan',
  shopEarnDouble: 'Bölüm sonunda reklam izle, ödülünü ikiye katla',
  shopEarnDaily: 'Günlük ödülü ve görevleri kaçırma',

  // Daily
  dailyReward: 'Günlük Ödül',
  dailyStreak: (n: number) => `${n} günlük seri`,
  dailyClaim: 'Al',
  dailyMissions: 'Günlük Görevler',
  missionComplete: 'Tamamlandı',

  // Stats
  stats: 'İstatistikler',
  statLevelsCleared: 'Geçilen bölüm',
  statBestCascade: 'En uzun zincir',
  statTilesCleared: 'Kırılan taş',
  statAdsWatched: 'İzlenen reklam',
} as const;

/** mm:ss for the heart timer. */
export const formatCountdown = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};
