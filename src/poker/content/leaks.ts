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

export const LEAKS: Record<
  LeakId,
  { name: string; /** Its drill, once that skill is built. */ skill?: SkillId; skillNumber: number }
> = {
  'open-loose': { name: 'Entering pots with hands that are too weak', skill: 'open', skillNumber: 1 },
  'open-tight': { name: 'Not raising hands worth opening', skill: 'open', skillNumber: 1 },
  'preflop-size': { name: 'Raising far too big before the flop', skill: 'open', skillNumber: 1 },
  'facing-loose': { name: 'Playing too many hands against a raise', skill: 'facing', skillNumber: 2 },
  'facing-tight': { name: 'Folding too much against a raise', skill: 'facing', skillNumber: 2 },
  'call-loose': { name: 'Calling when the price is too high', skill: 'maths', skillNumber: 3 },
  'fold-tight': { name: 'Folding when the price is good', skill: 'maths', skillNumber: 3 },
  'missed-value': { name: 'Checking or calling with hands worth a bet', skillNumber: 5 },
  'bad-bet': { name: 'Betting or raising when it costs money', skillNumber: 6 },
};
