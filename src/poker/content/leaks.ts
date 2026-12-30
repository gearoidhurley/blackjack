// The kinds of mistake the coach looks for, and the skill that fixes each one.
import type { SkillId } from './skills';

export type LeakId =
  | 'open-loose'
  | 'open-tight'
  | 'facing-loose'
  | 'facing-tight'
  | 'preflop-size'
  | 'call-loose'
  | 'fold-tight'
  | 'missed-value'
  | 'bad-bet';

export const LEAKS: Record<LeakId, { name: string; skill: SkillId }> = {
  'open-loose': { name: 'Entering pots with hands that are too weak', skill: 'open' },
  'open-tight': { name: 'Not raising hands worth opening', skill: 'open' },
  'preflop-size': { name: 'Raising far too big before the flop', skill: 'open' },
  'facing-loose': { name: 'Playing too many hands against a raise', skill: 'facing' },
  'facing-tight': { name: 'Folding too much against a raise', skill: 'facing' },
  'call-loose': { name: 'Calling when the price is too high', skill: 'maths' },
  'fold-tight': { name: 'Folding when the price is good', skill: 'maths' },
  'missed-value': { name: 'Checking or calling with hands worth a bet', skill: 'value' },
  'bad-bet': { name: 'Betting or raising when it costs money', skill: 'bluff' },
};
