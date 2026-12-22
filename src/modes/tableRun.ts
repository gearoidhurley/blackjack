// Games with their own chips and shoe (Daily challenge, Heat). Only the seed
// and your moves are saved: the shoe always comes out the same for a seed, so
// playing the moves again puts you back exactly where you were, card for card.
import { BlackjackGame, seededRng, type Action, type Decision } from '../engine';
import { DEFAULT_SETTINGS, tableRulesOf, type Settings } from '../settings/settings';

export type Move = { bet: number } | { play: Action; forLess?: boolean } | { sitOut: true };

/** The table these games are played at: the same for everyone, whatever your own settings are. */
export const MODE_TABLE = {
  ...tableRulesOf(DEFAULT_SETTINGS),
  numDecks: 6,
  penetration: 0.75,
  minBet: 10,
  maxBet: 500,
  hitSplitAces: false,
  resplitAces: false,
} as const;

/** Your settings (looks, sound, speed) at that table. */
export const modeSettings = (settings: Settings): Settings => ({ ...settings, ...MODE_TABLE, spots: 1, trainer: false });

export const modeGame = (seed: number, bankroll: number) =>
  new BlackjackGame({ bankroll, rng: seededRng(seed), rules: { ...MODE_TABLE } });

/** The decision you're about to make: your cards, what's allowed and the count. */
export function decisionFor(game: BlackjackGame, action: Action): Decision {
  const dealerUp = game.dealerUpCard!;
  const count = game.countSnapshot();
  if (action === 'insurance' || action === 'no-insurance') {
    return { cards: [...game.insuranceHand!.cards], dealerUp, action, canDouble: false, canSplit: false, ...count };
  }
  return {
    cards: [...game.activeHand!.cards],
    dealerUp,
    action,
    canDouble: game.doubleAllowedByRules(),
    canSplit: game.splitAllowedByRules(),
    canSurrender: game.canSurrender(),
    ...count,
  };
}

/** Make a play on the game. */
export function applyPlay(game: BlackjackGame, action: Action, forLess = false): void {
  if (action === 'insurance' || action === 'no-insurance') game.resolveInsurance(action === 'insurance');
  else if (action === 'hit') game.hit();
  else if (action === 'stand') game.stand();
  else if (action === 'double') game.double(forLess ? { forLess: true } : undefined);
  else if (action === 'surrender') game.surrender();
  else game.split();
}

/** One run: notes each move, and what happened after each hand. */
export abstract class TableRun {
  readonly game: BlackjackGame;
  readonly moves: Move[] = [];

  constructor(seed: number, bankroll: number) {
    this.game = modeGame(seed, bankroll);
  }

  /** Called just before each move is made. */
  note(move: Move): void {
    this.moves.push(move);
  }

  /** Called once a hand is over. */
  abstract finishHand(): void;

  /** Make a move here (the table on screen makes its own). */
  make(move: Move): void {
    const { game } = this;
    if ('sitOut' in move) return;
    if ('bet' in move) {
      game.shuffleIfDue();
      this.note(move);
      game.startRound(move.bet);
    } else {
      this.note(move);
      applyPlay(game, move.play, move.forLess);
    }
    if (game.phase === 'roundOver') this.finishHand();
  }

  /** Play saved moves again. Anything that doesn't fit (a damaged save) stops there. */
  replay(moves: unknown): this {
    if (!Array.isArray(moves)) return this;
    for (const move of moves as Move[]) {
      const noted = this.moves.length;
      try {
        this.make(move);
      } catch {
        this.moves.length = noted;
        break;
      }
    }
    return this;
  }

  /** The bet before this one, for the Rebet button. */
  get lastBet(): number {
    for (let i = this.moves.length - 1; i >= 0; i--) {
      const m = this.moves[i];
      if ('bet' in m) return m.bet;
    }
    return 0;
  }
}
