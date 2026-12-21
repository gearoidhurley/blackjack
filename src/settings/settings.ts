// Player settings: card design, shoe setup, the counting panel, the trainer, animation speed and table limits.
// Saved in the browser so they survive a refresh.
import type { DoubleOn, HoleCard, SurrenderRule, TableRules } from '../engine';
import { browserStorage, readJsonObject, writeJson, type ReadStorage, type WriteStorage } from '../storage';
import { isValidTableLimits, NO_LIMIT } from './tableLimits';
import { isValidBetUnit, SPREAD_OPTIONS } from './trainerSettings';

export const DECK_OPTIONS = [1, 2, 4, 6, 8] as const;
export type DeckCount = (typeof DECK_OPTIONS)[number];

/** How many betting spots you can play at once: up to seven, like a real table. */
export const SPOT_OPTIONS = [1, 2, 3, 4, 5, 6, 7] as const;
export type SpotCount = (typeof SPOT_OPTIONS)[number];

export const BLACKJACK_PAYOUTS = [1.5, 1.2] as const;
export const DOUBLE_ON_OPTIONS: readonly DoubleOn[] = ['any', '9-11', '10-11'];
export const HOLE_CARD_OPTIONS: readonly HoleCard[] = ['peek', 'none'];
export const SURRENDER_OPTIONS: readonly SurrenderRule[] = ['none', 'late'];

export const PENETRATION_MIN = 0.5;
export const PENETRATION_MAX = 0.9;
export const PENETRATION_STEP = 0.05;

export const CARD_FACES = [
  { id: 'classic', name: 'Classic' },
  // Public-domain English-pattern deck with pictured court cards.
  { id: 'traditional', name: 'Traditional' },
] as const;
export type CardFace = (typeof CARD_FACES)[number]['id'];

/** Table looks: felt, rail, card backs and accent colour. */
export const THEMES = [
  { id: 'classic', name: 'Classic green', felt: '#0d5c3a', dark: '#073a24', rail: '#6b3f1d', back: '#8e1b2c' },
  { id: 'midnight', name: 'Midnight blue', felt: '#1d3f86', dark: '#0a1738', rail: '#4b5a78', back: '#2a55b8' },
  { id: 'highroller', name: 'High roller', felt: '#2f2a24', dark: '#0e0c0a', rail: '#a37b2c', back: '#26211a' },
  { id: 'neon', name: 'Vegas neon', felt: '#43187a', dark: '#14062e', rail: '#19c8e6', back: '#c02a9c' },
] as const;
export type ThemeId = (typeof THEMES)[number]['id'];

export interface Settings {
  numDecks: DeckCount;
  // Table rules (presets set these together; changes start with the next shoe).
  dealerHitsSoft17: boolean;
  /** 1.5 = 3:2, 1.2 = 6:5. */
  blackjackPayout: number;
  doubleOn: DoubleOn;
  doubleAfterSplit: boolean;
  holeCard: HoleCard;
  originalBetsOnly: boolean;
  surrender: SurrenderRule;
  penetration: number;
  cardFace: CardFace;
  theme: ThemeId;
  /** The dealer says a few words during the hand. */
  dealerTalk: boolean;
  showCount: boolean;
  /** Animations in half the time. */
  fastAnimations: boolean;
  /** Review each hand after it finishes. */
  trainer: boolean;
  /** Trainer bet unit in chips; null = the table minimum. */
  betUnit: number | null;
  /** Trainer maximum bet, in units. */
  betSpread: number;
  /** Split aces: false = one card each (casino standard), true = play them normally. */
  hitSplitAces: boolean;
  /** Split aces may be split again if another ace arrives. */
  resplitAces: boolean;
  /** Table limits (per spot); changes apply from the next hand. maxBet Infinity = no limit. */
  minBet: number;
  maxBet: number;
  /** Betting spots played each round, 1 to 7. */
  spots: SpotCount;
  /** Sound effects on. */
  soundOn: boolean;
  /** Sound volume, 0 to 1. */
  volume: number;
  /** Vibrate on blackjack, bust and wins (phones that allow it). */
  haptics: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  numDecks: 6,
  // Las Vegas Strip rules.
  dealerHitsSoft17: false,
  blackjackPayout: 1.5,
  doubleOn: 'any',
  doubleAfterSplit: true,
  holeCard: 'peek',
  originalBetsOnly: false,
  surrender: 'none',
  penetration: 0.75,
  cardFace: 'classic',
  theme: 'classic',
  dealerTalk: true,
  showCount: false,
  fastAnimations: false,
  trainer: false,
  betUnit: null,
  betSpread: 8,
  hitSplitAces: false,
  resplitAces: false,
  minBet: 10,
  maxBet: 500,
  spots: 1,
  soundOn: true,
  volume: 0.6,
  haptics: true,
};

export const SETTINGS_KEY = 'blackjack.settings.v1';

/** Snap a penetration to the slider's 5% steps and keep it in range. */
export function normalisePenetration(value: number): number {
  const clamped = Math.min(PENETRATION_MAX, Math.max(PENETRATION_MIN, value));
  // Work in whole percent so 75% stays exactly 0.75 (not 0.7500000000000001).
  const stepPercent = Math.round(PENETRATION_STEP * 100);
  return (Math.round((clamped * 100) / stepPercent) * stepPercent) / 100;
}

/**
 * Load settings. Each field is checked on its own: a damaged or out-of-date
 * value falls back to its default without throwing away the others. Fields
 * that no longer exist (such as the old card-back choice) are ignored.
 */
export function loadSettings(storage: ReadStorage | undefined = browserStorage()): Settings {
  const data = readJsonObject(SETTINGS_KEY, storage);
  if (!data) return { ...DEFAULT_SETTINGS };
  const pick = <T>(valid: boolean, value: unknown, fallback: T): T => (valid ? (value as T) : fallback);
  const d = DEFAULT_SETTINGS;
  return {
    numDecks: pick((DECK_OPTIONS as readonly unknown[]).includes(data.numDecks), data.numDecks, d.numDecks),
    dealerHitsSoft17: pick(typeof data.dealerHitsSoft17 === 'boolean', data.dealerHitsSoft17, d.dealerHitsSoft17),
    blackjackPayout: pick((BLACKJACK_PAYOUTS as readonly unknown[]).includes(data.blackjackPayout), data.blackjackPayout, d.blackjackPayout),
    doubleOn: pick((DOUBLE_ON_OPTIONS as readonly unknown[]).includes(data.doubleOn), data.doubleOn, d.doubleOn),
    doubleAfterSplit: pick(typeof data.doubleAfterSplit === 'boolean', data.doubleAfterSplit, d.doubleAfterSplit),
    holeCard: pick((HOLE_CARD_OPTIONS as readonly unknown[]).includes(data.holeCard), data.holeCard, d.holeCard),
    originalBetsOnly: pick(typeof data.originalBetsOnly === 'boolean', data.originalBetsOnly, d.originalBetsOnly),
    surrender: pick((SURRENDER_OPTIONS as readonly unknown[]).includes(data.surrender), data.surrender, d.surrender),
    penetration:
      typeof data.penetration === 'number' && Number.isFinite(data.penetration)
        ? normalisePenetration(data.penetration)
        : d.penetration,
    cardFace: pick(CARD_FACES.some((f) => f.id === data.cardFace), data.cardFace, d.cardFace),
    theme: pick(THEMES.some((t) => t.id === data.theme), data.theme, d.theme),
    dealerTalk: pick(typeof data.dealerTalk === 'boolean', data.dealerTalk, d.dealerTalk),
    showCount: pick(typeof data.showCount === 'boolean', data.showCount, d.showCount),
    fastAnimations: pick(typeof data.fastAnimations === 'boolean', data.fastAnimations, d.fastAnimations),
    trainer: pick(typeof data.trainer === 'boolean', data.trainer, d.trainer),
    betUnit: pick(isValidBetUnit(data.betUnit), data.betUnit, d.betUnit),
    betSpread: pick((SPREAD_OPTIONS as readonly unknown[]).includes(data.betSpread), data.betSpread, d.betSpread),
    hitSplitAces: pick(typeof data.hitSplitAces === 'boolean', data.hitSplitAces, d.hitSplitAces),
    resplitAces: pick(typeof data.resplitAces === 'boolean', data.resplitAces, d.resplitAces),
    spots: pick((SPOT_OPTIONS as readonly unknown[]).includes(data.spots), data.spots, d.spots),
    soundOn: pick(typeof data.soundOn === 'boolean', data.soundOn, d.soundOn),
    volume: typeof data.volume === 'number' && data.volume >= 0 && data.volume <= 1 ? data.volume : d.volume,
    haptics: pick(typeof data.haptics === 'boolean', data.haptics, d.haptics),
    // The two limits only make sense together, so they're checked as a pair.
    // A maximum saved as null is "No limit".
    ...(isValidTableLimits(data.minBet, data.maxBet === null ? NO_LIMIT : data.maxBet)
      ? { minBet: data.minBet, maxBet: data.maxBet === null ? NO_LIMIT : (data.maxBet as number) }
      : { minBet: d.minBet, maxBet: d.maxBet }),
  };
}

export function saveSettings(settings: Settings, storage: WriteStorage | undefined = browserStorage()): void {
  // A file can't hold Infinity: "No limit" is saved as null.
  writeJson(SETTINGS_KEY, { ...settings, maxBet: settings.maxBet === NO_LIMIT ? null : settings.maxBet }, storage);
}

/** The table rules part of the settings. */
export function tableRulesOf(s: Settings): TableRules {
  return {
    numDecks: s.numDecks,
    dealerHitsSoft17: s.dealerHitsSoft17,
    blackjackPayout: s.blackjackPayout,
    doubleOn: s.doubleOn,
    doubleAfterSplit: s.doubleAfterSplit,
    holeCard: s.holeCard,
    originalBetsOnly: s.originalBetsOnly,
    surrender: s.surrender,
  };
}
