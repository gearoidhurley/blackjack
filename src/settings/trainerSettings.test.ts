import { describe, expect, it } from 'vitest';
import { effectiveUnit, parseBetUnit } from './trainerSettings';

describe('bet unit', () => {
  it('blank means "use the table minimum"', () => {
    expect(parseBetUnit('  ')).toEqual({ ok: true, unit: null });
    expect(effectiveUnit(null, 10)).toBe(10);
    expect(effectiveUnit(25, 10)).toBe(25);
  });

  it('accepts whole numbers, with commas', () => {
    expect(parseBetUnit('25')).toEqual({ ok: true, unit: 25 });
    expect(parseBetUnit('1,000')).toEqual({ ok: true, unit: 1000 });
  });

  it('rejects anything else with a clear message', () => {
    expect(parseBetUnit('0')).toEqual({ ok: false, error: 'The unit must be more than zero.' });
    expect(parseBetUnit('-5')).toEqual({ ok: false, error: 'The unit must be more than zero.' });
    expect(parseBetUnit('2.5')).toEqual({ ok: false, error: 'Whole chips only: no decimals.' });
    expect(parseBetUnit('ten')).toEqual({ ok: false, error: 'Numbers only, please (for example 25).' });
    expect(parseBetUnit('200000')).toEqual({ ok: false, error: 'The largest unit is 100,000.' });
  });
});
