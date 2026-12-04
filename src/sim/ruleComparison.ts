// How much each rule moves the edge: the same simulation with one rule
// changed at a time, next to the published figure.
//
// Each variant is dealt from the same random seed as the table's own rules,
// so the two runs see largely the same cards and the difference between them
// is much steadier than either edge on its own.
import type { SimRules } from './simulate';

export interface RuleVariant {
  /** e.g. "Blackjack pays 6:5". */
  label: string;
  rules: SimRules;
  /** Published effect on the player's edge in % (approximate, from standard tables), or null. */
  published: number | null;
  /** Same number of decks as the table, so the two runs share shuffles (their difference is steadier). */
  sameShoe?: boolean;
  /** Only shows a difference when counting (penetration). */
  countingOnly?: boolean;
}

/** Player edge from the number of decks, compared with 6 decks (%). */
const DECKS_EFFECT: Record<number, number> = {
  1: 0.48,
  2: 0.19,
  4: 0.06,
  6: 0,
  8: -0.02,
};

export const COMPARE_DECKS = [1, 2, 6, 8] as const;
export const COMPARE_PENETRATIONS = [0.65, 0.75, 0.85] as const;

/** One rule changed at a time from the table's rules. */
export function ruleVariants(base: SimRules): RuleVariant[] {
  const variants: RuleVariant[] = [];
  const with_ = (patch: Partial<SimRules>) => ({ ...base, ...patch });

  const sixFive = base.blackjackPayout === 1.5;
  variants.push({
    label: sixFive ? 'Blackjack pays 6:5 (instead of 3:2)' : 'Blackjack pays 3:2 (instead of 6:5)',
    rules: with_({ blackjackPayout: sixFive ? 1.2 : 1.5 }),
    published: sixFive ? -1.39 : 1.39,
  });
  variants.push({
    label: base.dealerHitsSoft17 ? 'Dealer stands on soft 17 (S17)' : 'Dealer hits soft 17 (H17)',
    rules: with_({ dealerHitsSoft17: !base.dealerHitsSoft17 }),
    published: base.dealerHitsSoft17 ? 0.22 : -0.22,
  });
  const peek = base.holeCard === 'peek';
  variants.push({
    label: peek ? 'No hole card (European, ENHC)' : 'Hole card with peek (US)',
    rules: with_({ holeCard: peek ? 'none' : 'peek', originalBetsOnly: false }),
    published: peek ? -0.11 : 0.11,
  });
  const surrender = base.surrender === 'late';
  variants.push({
    label: surrender ? 'No surrender' : 'Late surrender',
    rules: with_({ surrender: surrender ? 'none' : 'late' }),
    published: surrender ? -0.08 : 0.08,
  });
  variants.push({
    label: base.doubleAfterSplit ? 'No double after split' : 'Double after split',
    rules: with_({ doubleAfterSplit: !base.doubleAfterSplit }),
    published: base.doubleAfterSplit ? -0.14 : 0.14,
  });
  for (const decks of COMPARE_DECKS) {
    if (decks === base.numDecks) continue;
    const from = DECKS_EFFECT[base.numDecks];
    variants.push({
      label: `${decks} deck${decks === 1 ? '' : 's'}`,
      rules: with_({ numDecks: decks }),
      published: from === undefined ? null : Math.round((DECKS_EFFECT[decks] - from) * 100) / 100,
    });
  }
  for (const penetration of COMPARE_PENETRATIONS) {
    if (Math.abs(penetration - base.penetration) < 0.001) continue;
    variants.push({
      label: `${Math.round(penetration * 100)}% of the shoe dealt`,
      rules: with_({ penetration }),
      published: null,
      countingOnly: true,
    });
  }
  return variants.map((v) => ({ ...v, sameShoe: v.rules.numDecks === base.numDecks }));
}
