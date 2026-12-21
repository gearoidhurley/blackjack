import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, normalisePenetration, saveSettings, SETTINGS_KEY, tableRulesOf } from './settings';
import { RULE_PRESETS } from '../engine';

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe('settings', () => {
  it('checks the sound settings', () => {
    const storage = {
      getItem: () => JSON.stringify({ soundOn: 'loud', volume: 3, haptics: 1 }),
    };
    const loaded = loadSettings(storage);
    expect([loaded.soundOn, loaded.volume, loaded.haptics]).toEqual([DEFAULT_SETTINGS.soundOn, DEFAULT_SETTINGS.volume, DEFAULT_SETTINGS.haptics]);
  });

  it('defaults when nothing is saved', () => {
    expect(loadSettings(fakeStorage())).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips through storage (survives a refresh)', () => {
    const storage = fakeStorage();
    const mine = { numDecks: 2, penetration: 0.6, cardFace: 'traditional', theme: 'neon', dealerTalk: false, showCount: true, fastAnimations: true, trainer: true, betUnit: 25, betSpread: 12, hitSplitAces: true, resplitAces: true, minBet: 25, maxBet: 1000, spots: 7, dealerHitsSoft17: true, blackjackPayout: 1.2, doubleOn: '9-11', doubleAfterSplit: false, holeCard: 'none', originalBetsOnly: true, surrender: 'late', soundOn: false, volume: 0.25, haptics: false } as const;
    saveSettings(mine, storage);
    expect(loadSettings(storage)).toEqual(mine);
  });

  it('a No limit table maximum is saved as null and comes back as no limit', () => {
    const storage = fakeStorage();
    saveSettings({ ...DEFAULT_SETTINGS, maxBet: Infinity }, storage);
    expect(JSON.parse(storage.getItem(SETTINGS_KEY)!).maxBet).toBeNull();
    expect(loadSettings(storage).maxBet).toBe(Infinity);
  });

  it('replaces only the bad fields with defaults', () => {
    const storage = fakeStorage({
      [SETTINGS_KEY]: JSON.stringify({ numDecks: 3, penetration: 0.8, cardFace: 'neon', theme: 'pink', dealerTalk: 'yes', cardBack: 'green', showCount: 'yes', fastAnimations: 1, trainer: 'on', betUnit: 2.5, betSpread: 7, hitSplitAces: 'yes', resplitAces: 0, minBet: 50, maxBet: 20, spots: 8 }),
    });
    expect(loadSettings(storage)).toEqual({
      numDecks: 6, // 3 isn't an option
      penetration: 0.8,
      cardFace: 'classic', // unknown style
      theme: 'classic', // unknown theme
      dealerTalk: true, // not a true/false
      showCount: false, // not a true/false
      fastAnimations: false, // not a true/false
      trainer: false, // not a true/false
      betUnit: null, // not a whole number
      betSpread: 8, // not one of the choices
      hitSplitAces: false, // not a true/false: one card only
      resplitAces: false, // not a true/false: not allowed
      minBet: 10, // max below min: both limits fall back together
      maxBet: 500,
      spots: 1, // 8 isn't an option
      // Table rules weren't saved: Las Vegas Strip.
      dealerHitsSoft17: false,
      blackjackPayout: 1.5,
      doubleOn: 'any',
      doubleAfterSplit: true,
      holeCard: 'peek',
      originalBetsOnly: false,
      surrender: 'none',
      // Sound settings weren't saved either: the defaults.
      soundOn: true,
      volume: 0.6,
      haptics: true,
    });
  });

  it('turns a retired card face (Large index, Four-colour) back into Classic', () => {
    for (const old of ['large', 'four-colour']) {
      const storage = fakeStorage({ [SETTINGS_KEY]: JSON.stringify({ ...DEFAULT_SETTINGS, cardFace: old }) });
      expect(loadSettings(storage).cardFace).toBe('classic');
    }
  });

  it('ignores settings that no longer exist (the old card-back choice)', () => {
    const storage = fakeStorage({ [SETTINGS_KEY]: JSON.stringify({ ...DEFAULT_SETTINGS, cardBack: 'blue' }) });
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('older saves (from before Fast animations) keep normal speed', () => {
    const { fastAnimations: _, trainer: _t, betUnit: _u, betSpread: _s, ...old } = DEFAULT_SETTINGS;
    const storage = fakeStorage({ [SETTINGS_KEY]: JSON.stringify({ ...old, showCount: true }) });
    expect(loadSettings(storage)).toEqual({ ...DEFAULT_SETTINGS, showCount: true, fastAnimations: false });
  });

  it('split aces default to one card only, no re-splitting (also for older saves)', () => {
    expect(DEFAULT_SETTINGS.hitSplitAces).toBe(false);
    expect(DEFAULT_SETTINGS.resplitAces).toBe(false);
    const { hitSplitAces: _h, resplitAces: _r, ...old } = DEFAULT_SETTINGS;
    const storage = fakeStorage({ [SETTINGS_KEY]: JSON.stringify(old) });
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('table rules default to Las Vegas Strip (also for older saves), and bad values fall back', () => {
    const { dealerHitsSoft17: _a, holeCard: _b, surrender: _c, ...old } = DEFAULT_SETTINGS;
    const loaded = loadSettings(fakeStorage({ [SETTINGS_KEY]: JSON.stringify({ ...old, doubleOn: '8-12', blackjackPayout: 2 }) }));
    expect(tableRulesOf(loaded)).toEqual(RULE_PRESETS.find((p) => p.id === 'vegas-strip')!.rules);
  });

  it('plays one spot by default (also for older saves)', () => {
    expect(DEFAULT_SETTINGS.spots).toBe(1);
    const { spots: _, ...old } = DEFAULT_SETTINGS;
    expect(loadSettings(fakeStorage({ [SETTINGS_KEY]: JSON.stringify(old) })).spots).toBe(1);
  });

  it('ignores corrupted data', () => {
    expect(loadSettings(fakeStorage({ [SETTINGS_KEY]: '{not json' }))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(fakeStorage({ [SETTINGS_KEY]: '[1,2]' }))).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps penetration within 50-90% in 5% steps', () => {
    expect(normalisePenetration(0.75)).toBe(0.75);
    expect(normalisePenetration(0.73)).toBe(0.75);
    expect(normalisePenetration(0.2)).toBe(0.5);
    expect(normalisePenetration(0.99)).toBe(0.9);
  });
});
