// Writes the questions for skills 4 to 8 whose answers are exact, with their
// explanations. Every number is worked out here from the cards and chips shown.
import { STYLES, type StyleId } from '../bots/styles';
import { HANDS, topShare } from '../bots/handStrength';
import { TYPE_STATS, type ConceptSpot, type FlopKind } from '../content/concepts';
import { BET_SIZES } from '../content/maths';
import { CHARTS, frequency, HAND_CLASSES, shareOfHands } from '../content/ranges';
import { rankOf, RANKS, suitOf, type Card } from '../engine/cards';
import type { Rng } from '../engine/deck';
import { dealDraw } from '../engine/draws';
import { chanceToHit, handClassCombos, requiredEquity } from '../engine/equity';
import { evaluate } from '../engine/evaluator';
import { choices, chips, target, type MathsQuestion } from './maths';
import { isStrongDraw } from './range';

export interface ConceptQuestion extends MathsQuestion {
  /** Two flops to compare. */
  flops?: Card[][];
  /** Whether the options are moves, such as Bet and Check. */
  moves?: boolean;
}

/** Two choices closer than this share of the pot are both fine. */
const CLOSE = 0.04;

type Ask<T extends ConceptSpot['type']> = Extract<ConceptSpot, { type: T }>;
const NOTHING = { hole: [], board: [], pot: null, bet: null };
const percent = (share: number) => `${Math.round(share * 100)}%`;
const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)];

export function askConcept(spot: ConceptSpot, rng: Rng): ConceptQuestion {
  switch (spot.type) {
    case 'texture':
      return askTexture(spot, rng);
    case 'thin':
      return askThin(spot);
    case 'size':
      return askSize(spot, rng);
    case 'folds':
      return askFolds(spot, rng);
    case 'semi':
      return askSemi(spot, rng);
    case 'combos':
      return askCombos(spot, rng);
    case 'count':
      return askCount(spot, rng);
    case 'raiser':
      return askRaiser(spot, rng);
    case 'stats':
      return askStats(spot, rng);
  }
}

function dealCards(count: number, rng: Rng): Card[] {
  const cards = new Set<Card>();
  while (cards.size < count) cards.add(Math.floor(rng() * 52));
  return [...cards];
}

/** Deals until the cards fit. The limit only guards against a mistake in the code. */
function dealUntil<T>(deal: () => T | null): T {
  for (let i = 0; i < 100_000; i++) {
    const dealt = deal();
    if (dealt !== null) return dealt;
  }
  throw new Error('No cards fit this question');
}

// ---- Skill 4: reading the flop ----

export function flopKind(flop: Card[]): FlopKind | null {
  const suits = new Set(flop.map(suitOf)).size;
  const ranks = [...new Set(flop.map(rankOf))].sort((a, b) => a - b);
  if (ranks.length === 1) return null;
  if (ranks.length === 2) return suits === 3 ? 'paired' : null;
  if (suits === 1) return 'one-suit';
  const spread = ranks[2] - ranks[0];
  const connected = spread <= 3 && ranks[2] < 12 && ranks[0] > 1;
  // An ace is also low, so with a small card it is not far apart.
  const apart = ranks[1] - ranks[0] >= 4 && ranks[2] - ranks[1] >= 4 && !(ranks[2] === 12 && ranks[0] < 4);
  if (connected) return suits === 2 ? 'connected-two-suits' : 'connected';
  return apart ? (suits === 2 ? 'two-suits' : 'dry') : null;
}

/** The share of all hands that have a flush draw or an eight-out straight draw on this flop. */
export function drawShare(flop: Card[]): number {
  const possible = HANDS.filter((hand) => !hand.some((card) => flop.includes(card)));
  return possible.filter((hand) => isStrongDraw(hand as Card[], flop)).length / possible.length;
}

function askTexture({ flops: kinds }: Ask<'texture'>, rng: Rng): ConceptQuestion {
  const { flops, shares } = dealUntil(() => {
    const flops = kinds.map((kind) => {
      return dealUntil(() => {
        const flop = dealCards(3, rng);
        return flopKind(flop) === kind ? flop : null;
      });
    });
    if (rng() < 0.5) flops.reverse();
    const shares = flops.map(drawShare);
    return Math.abs(shares[0] - shares[1]) >= 0.03 ? { flops, shares } : null;
  });
  return {
    ...NOTHING,
    prompt: 'On which flop will more hands have a strong draw?',
    flops,
    options: ['Flop A', 'Flop B'],
    fine: [shares[0] > shares[1] ? 'Flop A' : 'Flop B'],
    reason: `${percent(shares[0])} of all hands have a flush draw or an eight-out straight draw on A, and ${percent(shares[1])} on B. More draws means more hands that will call a bet.`,
  };
}

// ---- Skill 5: value ----

function askThin({ worse, better }: Ask<'thin'>): ConceptQuestion {
  const close = worse === better;
  const wins = percent(worse / (worse + better));
  return {
    ...NOTHING,
    prompt: `River, and you act last. If you bet, ${worse} worse hands and ${better} better hands would call, all equally likely. Nobody would raise. Bet or check?`,
    options: ['Check', 'Bet'],
    fine: close ? ['Check', 'Bet'] : [worse > better ? 'Bet' : 'Check'],
    moves: true,
    reason: `When called you win ${worse} times out of ${worse + better}, which is ${wins}. A last bet earns money when that is above 50%. ${close ? 'Here it is exactly even, so either is fine.' : worse > better ? 'So bet.' : 'So check, even though you may well have the best hand.'}`,
  };
}

function askSize({ small, big }: Ask<'size'>, rng: Rng): ConceptQuestion {
  const pot = 12 * (1 + Math.floor(rng() * 10));
  const third = pot / 3;
  const [a, b] = [(small / 100) * third, (big / 100) * pot];
  const names = [`Bet ${third}`, `Bet ${pot}`];
  const close = Math.abs(a - b) < CLOSE * pot;
  const round = (n: number) => String(Math.round(n * 10) / 10);
  return {
    ...NOTHING,
    prompt: `River, the pot is ${pot} and you can’t lose. A bet of ${third} gets called ${small}% of the time, and a bet of ${pot} gets called ${big}% of the time. Which earns more?`,
    options: names,
    fine: close ? names : [a > b ? names[0] : names[1]],
    reason: `The small bet earns ${small}% of ${third}, about ${round(a)}. The big one earns ${big}% of ${pot}, about ${round(b)}.${close ? ' That is too close to matter.' : ''}`,
  };
}

// ---- Skill 6: bluffing ----

function askFolds({ bet: size }: Ask<'folds'>, rng: Rng): ConceptQuestion {
  const { before, bet } = chips(BET_SIZES[size], rng);
  const needed = (share: number) => (100 * share) / (1 + share);
  return {
    ...NOTHING,
    prompt: `The pot is ${before} and you bluff ${bet} with a hand that never wins if called. How often must they fold for you to break even?`,
    // The price a caller gets is the number people mix this up with, so offer it.
    ...choices(
      (100 * bet) / (before + bet),
      (100 * bet) / (before + 2 * bet),
      Object.values(BET_SIZES).map(needed),
      3,
      (n) => `${Math.round(n)}%`,
      rng,
    ),
    reason: `You risk ${bet} to win ${before}. ${bet} ÷ (${before} + ${bet}) = ${percent(bet / (before + bet))}.`,
  };
}

function askSemi({ kind, bet: size, folds }: Ask<'semi'>, rng: Rng): ConceptQuestion {
  const { hole, board, outs } = dealDraw(kind, 4, rng);
  const { before, bet } = chips(BET_SIZES[size], rng);
  const hit = chanceToHit(outs.length, 46, 1);
  const whenCalled = hit * (before + 2 * bet) - bet;
  const value = (folds / 100) * before + (1 - folds / 100) * whenCalled;
  const close = Math.abs(value) < CLOSE * before;
  const signed = (n: number) => (Math.round(n) === 0 ? 'about 0' : `${n > 0 ? '+' : '−'}${Math.abs(Math.round(n))}`);
  return {
    ...NOTHING,
    prompt: `The pot is ${before}. You can go all-in for ${bet}, and they fold ${folds}% of the time. If called, you win only by making ${target(kind, hole, board)}. If you check, assume you lose the pot.`,
    hole,
    board,
    options: ['Check', 'Bet'],
    fine: close ? ['Check', 'Bet'] : [value > 0 ? 'Bet' : 'Check'],
    moves: true,
    reason: `${folds}% of the time you win ${before}. The other ${100 - folds}% you hit ${outs.length} outs ${percent(hit)} of the time, which averages ${signed(whenCalled)}. Together that is ${signed(value)}${close ? ', so either is fine.' : value > 0 ? ', so bet.' : ', so check.'}`,
  };
}

// ---- Skill 7: ranges ----

const tens = (name: string) => name.replaceAll('T', '10');

function askCombos({ hand, seen }: Ask<'combos'>, rng: Rng): ConceptQuestion {
  const { hole, board, name } = dealUntil(() => {
    const cards = dealCards(5, rng);
    const high = 6 + Math.floor(rng() * 7);
    const low = hand === 'pair' ? high : high - 1 - Math.floor(rng() * 3);
    const [a, b] = [high, low].map((rank) => cards.filter((card) => rankOf(card) === rank).length);
    if (hand === 'pair' ? a !== seen : a + b !== seen) return null;
    const name = RANKS[high] + RANKS[low] + (hand === 'suited' ? 's' : '');
    return { hole: cards.slice(0, 2), board: cards.slice(2), name };
  });
  const known = new Set([...hole, ...board]);
  const all = hand === 'any' ? [`${name}s`, `${name}o`].flatMap(handClassCombos) : handClassCombos(name);
  const left = all.filter((combo) => !combo.some((card) => known.has(card))).length;
  const shown = tens(name.slice(0, 2));
  const says = {
    pair: 'A pair can be dealt 6 ways, because there are four cards of each rank.',
    any: 'Four cards of one rank and four of the other make 4 × 4 = 16 ways.',
    suited: 'There is one way in each suit, so 4.',
  }[hand];
  return {
    ...NOTHING,
    prompt: `How many ways can your opponent hold ${shown}${hand === 'suited' ? ' of the same suit' : ''}, given the cards you see?`,
    hole,
    board,
    ...choices(left, all.length, [1, 2, 3, 4, 6, 8, 9, 12, 16], 1, String, rng),
    reason: `${says} ${seen === 0 ? 'You can see none of those cards, so all of them are possible.' : `You can see ${seen === 1 ? 'one' : 'two'} of the cards they need, which leaves ${left}.`}`,
  };
}

/** Hands people really play, so the made-up range looks like one. */
const PLAYABLE = HAND_CLASSES.filter((name) => topShare(handClassCombos(name)[0]) <= 0.4);

function askCount({ bet: size, answer }: Ask<'count'>, rng: Rng): ConceptQuestion {
  const { before, bet, pot } = chips(BET_SIZES[size], rng);
  const needed = requiredEquity({ toCall: bet, pot });
  return dealUntil(() => {
    const cards = dealCards(7, rng);
    const [hole, board] = [cards.slice(0, 2), cards.slice(2)];
    const mine = evaluate(cards);
    // You need to beat something, or there is nothing to think about.
    if (mine === evaluate(board)) return null;
    const known = new Set(cards);
    const names = new Set<string>();
    while (names.size < 4) names.add(pick(PLAYABLE, rng));
    const groups = [...names].map((name) => {
      const combos = handClassCombos(name).filter((combo) => !combo.some((card) => known.has(card)));
      const results = new Set(combos.map((combo) => Math.sign(evaluate([...combo, ...board]) - mine)));
      return { name, count: combos.length, beatsYou: results.has(1), clear: results.size === 1 && !results.has(0) };
    });
    // Every hand in a group must win or lose together, or counting gets fiddly.
    if (!groups.every((g) => g.clear) || new Set(groups.map((g) => g.beatsYou)).size !== 2) return null;
    const sum = (list: typeof groups) => list.reduce((total, g) => total + g.count, 0);
    const [ahead, behind] = [groups.filter((g) => g.beatsYou), groups.filter((g) => !g.beatsYou)];
    const win = sum(behind) / sum(groups);
    if (Math.abs(win - needed) < 0.06 || win > needed !== (answer === 'Call')) return null;
    const write = (list: typeof groups) =>
      list
        .map((g) => `${tens(g.name)} (${g.count} way${g.count === 1 ? '' : 's'})`)
        .join(', ')
        .replace(/, ([^,]*)$/, ' and $1');
    return {
      prompt: `The pot was ${before} and they bet ${bet} on the river. Say they can only have ${groups
        .map((g) => tens(g.name))
        .join(', ')
        .replace(/, ([^,]*)$/, ' or $1')}. Call or fold?`,
      hole,
      board,
      pot,
      bet,
      options: ['Fold', 'Call'],
      fine: [answer],
      moves: true,
      reason: `You beat ${write(behind)}, and lose to ${write(ahead)}. That wins ${sum(behind)} out of ${sum(groups)}, or ${percent(win)}, and you need ${percent(needed)}. So ${answer.toLowerCase()}.`,
    };
  });
}

const SEATS = {
  UTG: 'under the gun',
  HJ: 'in the hijack',
  CO: 'in the cutoff',
  BTN: 'on the button',
  SB: 'in the small blind',
  BB: 'in the big blind',
};

function askRaiser({ chartId }: Ask<'raiser'>, rng: Rng): ConceptQuestion {
  const chart = CHARTS.find((c) => c.id === chartId)!;
  const width = shareOfHands(chart, 'raise');
  const top = (name: string) => topShare(handClassCombos(name)[0]);
  // The hands nearest the edge of the range, on both sides, are the ones worth knowing.
  const near = (names: string[]) => names.sort((a, b) => Math.abs(top(a) - width) - Math.abs(top(b) - width)).slice(0, 24);
  const out = pick(near(HAND_CLASSES.filter((name) => frequency(chart, name, 'raise') === 0 && top(name) > width)), rng);
  const inside = near(HAND_CLASSES.filter((name) => frequency(chart, name, 'raise') === 1 && top(name) <= width));
  const names = new Set([out]);
  while (names.size < 4) names.add(pick(inside, rng));
  const options = [...names].sort((a, b) => HAND_CLASSES.indexOf(a) - HAND_CLASSES.indexOf(b)).map(tens);
  return {
    ...NOTHING,
    prompt: `A solid player raises first ${SEATS[chart.hero]}. Going by the charts, which of these hands can’t they have?`,
    options,
    fine: [tens(out)],
    reason: `The chart raises about ${percent(width)} of hands there. It always raises the other three and never ${tens(out)}.`,
  };
}

// ---- Skill 8: player types ----

const STYLE_IDS = Object.keys(TYPE_STATS) as StyleId[];
const SIGNS: Record<StyleId, string> = {
  station: 'Playing many hands but hardly ever raising is a calling station.',
  nit: 'Playing so few hands is a nit.',
  maniac: 'Playing about half of all hands and raising most of them is a maniac.',
  regular: 'Playing about a fifth of hands and mostly raising them is a solid regular.',
};

function askStats({ style }: Ask<'stats'>, rng: Rng): ConceptQuestion {
  // Real numbers wobble, so these do a little too. The types stay far apart.
  const wobble = (share: number) => Math.round(100 * share * (0.88 + 0.24 * rng()));
  const vpip = wobble(TYPE_STATS[style].vpip);
  const pfr = Math.min(vpip, wobble(TYPE_STATS[style].pfr));
  return {
    ...NOTHING,
    prompt: `Over a few hundred hands a player has put chips in with ${vpip}% of hands and raised with ${pfr}%. What type are they?`,
    options: STYLE_IDS.map((id) => STYLES[id].name),
    fine: [STYLES[style].name],
    reason: `${SIGNS[style]} ${ADVICE[style]}`,
  };
}

const ADVICE: Record<StyleId, string> = {
  station: 'Bet your good hands and don’t bluff.',
  nit: 'Bluff more, and believe their bets.',
  maniac: 'Call more, and let them bet for you.',
  regular: 'Stick to solid play.',
};
