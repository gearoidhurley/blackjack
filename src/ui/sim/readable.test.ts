import { describe, expect, it } from 'vitest';
import type { SimResult } from '../../sim/simulate';
import { chance, chips, edgeText, headlineOf, signedChips, verdict, type Headline, riskVersusSessions } from './readable';

const h = (patch: Partial<Headline>): Headline => ({
  edge: 0.0013,
  margin: 0.0005,
  perHour: 12,
  risk: 0.7,
  bankrollFor5: 24_901,
  handsToBeatLuck: 500_000,
  ...patch,
});

describe('readable results', () => {
  it('rounds chips the way people say them', () => {
    expect(chips(24_901)).toBe('24,900');
    expect(chips(1_234_567)).toBe('1,230,000');
    expect(chips(955)).toBe('955');
    expect(chips(999.6)).toBe('1,000');
    expect(chips(2.34)).toBe('2.3');
    expect(chips(2)).toBe('2');
    expect(chips(-310.4)).toBe('−310');
    expect(chips(-0.01)).toBe('0');
    expect(signedChips(24_901)).toBe('+24,900');
    expect(signedChips(-5)).toBe('−5');
    expect(signedChips(0.001)).toBe('0');
  });

  it('shows edges and chances without extra digits', () => {
    expect(edgeText(0.0013)).toBe('+0.13%');
    expect(edgeText(-0.005)).toBe('−0.5%');
    expect(edgeText(0.00001)).toBe('0%');
    expect(chance(0.0004)).toBe('under 0.1%');
    expect(chance(0.004)).toBe('0.4%');
    expect(chance(0.234)).toBe('23%');
    expect(chance(1)).toBe('100%');
  });

  it('works out the headline numbers in chips', () => {
    const r = { edge: 0.01, edgeMargin95: 0.002, evPerHand: 0.02, sdPerHand: 1 } as SimResult;
    const out = headlineOf(r, 10, 300, 100); // 30 units
    expect(out.perHour).toBeCloseTo(20); // 0.02 units × 100 hands × 10 chips
    expect(out.risk).toBeCloseTo(Math.exp(-1.2));
    expect(out.bankrollFor5!).toBeCloseTo((-Math.log(0.05) / 0.04) * 10);
    expect(out.handsToBeatLuck).toBeCloseTo(2500);
  });

  it('colours the verdict: red, amber or green', () => {
    expect(verdict(h({ edge: -0.005, perHour: -5 }), 'flat', 1000)).toMatchObject({ tone: 'bad' });
    expect(verdict(h({ edge: -0.005, perHour: -5 }), 'flat', 1000).text).toContain('casino has the edge (0.5%)');
    const broke = verdict(h({}), 'count', 1000);
    expect(broke.tone).toBe('bad');
    expect(broke.text).toBe(
      'Counting this way gives you a small edge (+0.13%), but with 1,000 chips you’d most likely go broke before it pays off (70% risk).',
    );
    expect(verdict(h({ risk: 0.2 }), 'count', 1000).tone).toBe('warn');
    expect(verdict(h({ risk: 0.2 }), 'count', 1000).text).toContain('About 24,900 chips would bring that down to 5%');
    expect(verdict(h({ risk: 0.02 }), 'count', 50_000).tone).toBe('good');
    // An edge too small to be sure of: never green, and it says so.
    expect(verdict(h({ margin: 0.002, risk: 0.02 }), 'count', 1000).tone).toBe('warn');
    expect(verdict(h({ margin: 0.002, risk: 0.02 }), 'count', 1000).text).toContain('can’t be sure');
    // Going broke still comes first.
    expect(verdict(h({ margin: 0.002 }), 'count', 1000)).toMatchObject({ tone: 'bad' });
  });
});

describe('the risk card against the sessions', () => {
  it('explains the gap when the sessions go broke less often', () => {
    const text = riskVersusSessions(0.89, 0.51, 10_000);
    expect(text).toContain('51% went broke');
    expect(text).toContain('89%');
    expect(text).toContain('never stops the clock');
  });
  it('says when they are about the same', () => {
    expect(riskVersusSessions(0.52, 0.51, 100_000)).toContain('about the same');
  });
});
