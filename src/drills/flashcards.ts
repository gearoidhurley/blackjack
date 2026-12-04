// The flashcard decks: count plays (Illustrious 18, plus the Fab 4 when the
// table has surrender) and the full basic-strategy chart. Both follow the
// table rules you've chosen, so the right answers are the ones the trainer
// uses at the table.
import {
  deviationsFor,
  representativeCards,
  strategyChart,
  type Action,
  type Card,
  type CardValue,
  type ChartCell,
  type Deviation,
  type Rank,
  type Rng,
  type StrategyRules,
} from '../engine';

export interface Flashcard {
  /** Stable ID, for the card's saved record. */
  id: string;
  /** Short name, e.g. "16 vs 10" or "Soft 18 vs 9". */
  name: string;
}

export interface Question {
  card: Flashcard;
  /** Your cards and the dealer's up-card to show. */
  player: Card[];
  dealerUp: Card;
  /** The true count to show (count plays only). */
  trueCount?: number;
  /** The buttons to offer. */
  options: Action[];
  answer: Action;
}

const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
const TENS: readonly Rank[] = ['10', 'J', 'Q', 'K'];

/** A real card for a strategy value (tens come out as 10, J, Q or K). */
function cardFor(value: CardValue, rng: Rng): Card {
  const rank: Rank = value === 1 ? 'A' : value === 10 ? TENS[Math.floor(rng() * 4)] : (String(value) as Rank);
  return { rank, suit: SUITS[Math.floor(rng() * 4)] };
}

/** The buttons for a hand: hit, stand, double, plus split for pairs and surrender where allowed. */
function handOptions(rules: StrategyRules, pair: boolean): Action[] {
  const options: Action[] = ['hit', 'stand', 'double'];
  if (pair) options.push('split');
  if (rules.surrender === 'late') options.push('surrender');
  return options;
}

// ---------- Count plays ----------

export const deviationId = (d: Deviation) => `dev:${d.name}`;

/** The count-play cards for these rules. */
export function deviationCards(rules: StrategyRules): (Flashcard & { deviation: Deviation })[] {
  return deviationsFor(rules).map((d) => ({ id: deviationId(d), name: d.name, deviation: d }));
}

/**
 * A question for one count play. The true count is picked near the index
 * (two below to two above), so you practise both sides of the switch.
 */
export function deviationQuestion(rules: StrategyRules, card: Flashcard & { deviation: Deviation }, rng: Rng): Question {
  const d = card.deviation;
  const trueCount = d.index - 2 + Math.floor(rng() * 5);
  const answer = (trueCount >= d.index ? d.atOrAbove : d.below) as Action;
  const dealerUp = cardFor(d.up, rng);
  if (d.hand.kind === 'insurance') {
    // Any ordinary two-card hand: insurance is a side bet on the dealer, not on your hand.
    return { card, player: [cardFor(10, rng), cardFor(7, rng)], dealerUp, trueCount, options: ['insurance', 'no-insurance'], answer };
  }
  const values = d.hand.kind === 'pair' ? [d.hand.value, d.hand.value] : representativeCards(d.hand.total, false);
  return {
    card,
    player: values.map((v) => cardFor(v as CardValue, rng)),
    dealerUp,
    trueCount,
    options: handOptions(rules, d.hand.kind === 'pair'),
    answer,
  };
}

// ---------- Basic strategy ----------

type Row = { kind: 'hard' | 'soft' | 'pair'; key: number };

const UP_NAMES: Record<number, string> = { 1: 'A' };
const upName = (up: CardValue) => UP_NAMES[up] ?? String(up);

function rowName({ kind, key }: Row): string {
  if (kind === 'hard') return `Hard ${key}`;
  if (kind === 'soft') return `Soft ${key}`;
  return key === 1 ? 'A,A' : `${key},${key}`;
}

/** The chart's rows that make sensible flashcards: hard 8-17, soft 13-20, every pair. */
const ROWS: readonly Row[] = [
  ...Array.from({ length: 10 }, (_, i): Row => ({ kind: 'hard', key: 8 + i })),
  ...Array.from({ length: 8 }, (_, i): Row => ({ kind: 'soft', key: 13 + i })),
  ...([1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const).map((key): Row => ({ kind: 'pair', key })),
];
const UPS: readonly CardValue[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 1];

export interface BasicCard extends Flashcard {
  row: Row;
  up: CardValue;
}

/** Every basic-strategy card: each row of the chart against each dealer card. */
export function basicCards(): BasicCard[] {
  return ROWS.flatMap((row) =>
    UPS.map((up) => ({ id: `basic:${row.kind}${row.key}v${up}`, name: `${rowName(row)} vs ${upName(up)}`, row, up })),
  );
}

/** What a chart cell means on your first two cards (when doubling and surrender are open). */
export function playForCell(cell: ChartCell): Action {
  switch (cell) {
    case 'H':
      return 'hit';
    case 'S':
      return 'stand';
    case 'D':
    case 'Ds':
      return 'double';
    case 'P':
      return 'split';
    default:
      return 'surrender'; // Rh, Rs, Rp
  }
}

export function basicQuestion(rules: StrategyRules, card: BasicCard, rng: Rng): Question {
  const chart = strategyChart(rules);
  const column = chart.upCards.indexOf(card.up);
  const { kind, key } = card.row;
  const cell = (kind === 'hard' ? chart.hard : kind === 'soft' ? chart.soft : chart.pairs)[key][column];
  const values: CardValue[] =
    kind === 'pair' ? [key as CardValue, key as CardValue] : kind === 'soft' ? [1, (key - 11) as CardValue] : representativeCards(key, false);
  return {
    card,
    player: values.map((v) => cardFor(v, rng)),
    dealerUp: cardFor(card.up, rng),
    options: handOptions(rules, kind === 'pair'),
    answer: playForCell(cell),
  };
}
