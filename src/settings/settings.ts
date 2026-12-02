// Player settings: card design, shoe setup, the counting panel, animation speed and table limits.
// Saved in the browser so they survive a refresh.
import { browserStorage, readJsonObject, writeJson, type ReadStorage, type WriteStorage } from '../storage';
import { isValidTableLimits } from './tableLimits';

export const DECK_OPTIONS = [1, 2, 4, 6, 8] as const;
export type DeckCount = (typeof DECK_OPTIONS)[number];

export const PENETRATION_MIN = 0.5;
export const PENETRATION_MAX = 0.9;
export const PENETRATION_STEP = 0.05;

export const CARD_FACES = [
  { id: 'classic', name: 'Classic' },
  // Public-domain English-pattern deck with pictured court cards.
  { id: 'traditional', name: 'Traditional' },
] as const;
export type CardFace = (typeof CARD_FACES)[number]['id'];

export interface Settings {
  numDecks: DeckCount;
  penetration: number;
  cardFace: CardFace;
  showCount: boolean;
  /** Animations in half the time. */
  fastAnimations: boolean;
  /** Table limits; changes apply from the next hand. */
  minBet: number;
  maxBet: number;
}

export const DEFAULT_SETTINGS: Settings = {
  numDecks: 6,
  penetration: 0.75,
  cardFace: 'classic',
  showCount: false,
  fastAnimations: false,
  minBet: 10,
  maxBet: 500,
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
    penetration:
      typeof data.penetration === 'number' && Number.isFinite(data.penetration)
        ? normalisePenetration(data.penetration)
        : d.penetration,
    cardFace: pick(CARD_FACES.some((f) => f.id === data.cardFace), data.cardFace, d.cardFace),
    showCount: pick(typeof data.showCount === 'boolean', data.showCount, d.showCount),
    fastAnimations: pick(typeof data.fastAnimations === 'boolean', data.fastAnimations, d.fastAnimations),
    // The two limits only make sense together, so they're checked as a pair.
    ...(isValidTableLimits(data.minBet, data.maxBet)
      ? { minBet: data.minBet, maxBet: data.maxBet as number }
      : { minBet: d.minBet, maxBet: d.maxBet }),
  };
}

export function saveSettings(settings: Settings, storage: WriteStorage | undefined = browserStorage()): void {
  writeJson(SETTINGS_KEY, settings, storage);
}
