import { describe, expect, it } from 'vitest';
import { cuesFor, feelingOf, MIN_GAP_MS, VIBRATION } from './cues';

const schedule = (
  delays: Record<string, number>,
  extra: Partial<{ moved: string[]; flipDelay: number | null; totalMs: number }> = {},
) => ({
  delays,
  moved: [],
  flipDelay: null,
  totalMs: 1000,
  activeFrom: null,
  activeChanges: [],
  ...extra,
});

describe('sound cues', () => {
  it('plays a card sound as each card is dealt, and the flip', () => {
    const cues = cuesFor(schedule({ a: 0, b: 280, c: 560 }, { flipDelay: 900 }), null);
    expect(cues).toEqual([
      { sound: 'deal', at: 0 },
      { sound: 'deal', at: 280 },
      { sound: 'deal', at: 560 },
      { sound: 'flip', at: 900 },
    ]);
  });

  it('leaves out cards that only slide over after a split', () => {
    expect(cuesFor(schedule({ a: 0, b: 300 }, { moved: ['a'] }), null)).toEqual([{ sound: 'deal', at: 300 }]);
  });

  it('plays one card sound, not a pile, when everything moves at once', () => {
    const cues = cuesFor(schedule({ a: 0, b: 0, c: 0, d: MIN_GAP_MS - 1 }), null);
    expect(cues.filter((c) => c.sound === 'deal')).toHaveLength(1);
  });

  it('ends with a win or blackjack and the chips (a shower of them for a blackjack)', () => {
    const last = (feeling: 'win' | 'blackjack') => cuesFor(schedule({ a: 0 }, { totalMs: 1500 }), feeling).slice(1);
    expect(last('win')).toEqual([
      { sound: 'win', at: 1500 },
      { sound: 'chip', at: 1720 },
    ]);
    expect(last('blackjack')[0]).toEqual({ sound: 'blackjack', at: 1500 });
    expect(last('blackjack').slice(1).every((c) => c.sound === 'chip' && c.at > 1500)).toBe(true);
    expect(last('blackjack').length).toBeGreaterThan(last('win').length);
    expect(cuesFor(schedule({}), 'lose')).toEqual([]);
  });
});

describe('the round, as felt', () => {
  it('picks the best thing that happened', () => {
    expect(feelingOf(['lose', 'blackjack'])).toBe('blackjack');
    expect(feelingOf(['bust', 'win'])).toBe('win');
    expect(feelingOf(['bust', 'lose'])).toBe('bust');
    expect(feelingOf(['lose', 'surrender'])).toBe('lose');
    expect(feelingOf(['push', 'push'])).toBe('push');
    expect(feelingOf([null])).toBeNull();
  });

  it('vibrates for blackjack, wins and busts only', () => {
    expect(Object.keys(VIBRATION).sort()).toEqual(['blackjack', 'bust', 'win']);
  });
});
