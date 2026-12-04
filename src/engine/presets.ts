// Ready-made sets of table rules, as played in well-known places.
// Changing any one rule afterwards makes it "Custom".
import type { TableRules } from './rules';

export type PresetId = 'european' | 'vegas-strip' | 'atlantic-city';

export interface RulePreset {
  id: PresetId;
  name: string;
  /** One line describing it. */
  summary: string;
  rules: TableRules;
}

export const RULE_PRESETS: readonly RulePreset[] = [
  {
    id: 'european',
    name: 'European',
    summary: 'No hole card, 6 decks, stands on soft 17, double on 9–11 only, double after split',
    rules: {
      numDecks: 6,
      dealerHitsSoft17: false,
      blackjackPayout: 1.5,
      doubleOn: '9-11',
      doubleAfterSplit: true,
      holeCard: 'none',
      originalBetsOnly: false,
      surrender: 'none',
    },
  },
  {
    id: 'vegas-strip',
    name: 'Las Vegas Strip',
    summary: '6 decks, stands on soft 17, double any two cards, double after split, dealer peeks',
    rules: {
      numDecks: 6,
      dealerHitsSoft17: false,
      blackjackPayout: 1.5,
      doubleOn: 'any',
      doubleAfterSplit: true,
      holeCard: 'peek',
      originalBetsOnly: false,
      surrender: 'none',
    },
  },
  {
    id: 'atlantic-city',
    name: 'Atlantic City',
    summary: '8 decks, stands on soft 17, double after split, late surrender, dealer peeks',
    rules: {
      numDecks: 8,
      dealerHitsSoft17: false,
      blackjackPayout: 1.5,
      doubleOn: 'any',
      doubleAfterSplit: true,
      holeCard: 'peek',
      originalBetsOnly: false,
      surrender: 'late',
    },
  },
];

/**
 * Which preset these rules are, or 'custom'. "Original bets only" is a
 * European option, so either choice still counts as European.
 */
export function presetOf(rules: TableRules): PresetId | 'custom' {
  for (const preset of RULE_PRESETS) {
    const keys = Object.keys(preset.rules) as (keyof TableRules)[];
    const matches = keys.every((k) => (k === 'originalBetsOnly' && preset.id === 'european') || rules[k] === preset.rules[k]);
    if (matches) return preset.id;
  }
  return 'custom';
}
