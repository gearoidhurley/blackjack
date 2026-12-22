// The shoe: several decks shuffled together, with a cut card.
// When the cut card is reached, the current round finishes and the shoe is
// reshuffled before the next round (that's how real casinos do it). The cut
// card always leaves enough cards behind it to finish a round, so the shoe
// never runs out (and is never reshuffled) in the middle of a hand.
//
// The number of decks and the penetration can be changed, but only take
// effect at the next shuffle: a shoe in play is never altered.
import { createDeck, type Card } from './cards';
import { shuffleInPlace, type Rng } from './random';

export interface ShoeConfig {
  numDecks: number;
  /** Fraction of the shoe dealt before the cut card comes out (0.75 = 75%). */
  penetration: number;
}

/**
 * Cards always left behind the cut card: enough to finish any round, even
 * with several split hands. (Only matters for 1 or 2 decks at deep penetration.)
 */
export const SHOE_RESERVE = 15;

/** Where the cut card goes: the chosen penetration, but never into the reserve. */
export function cutCardIndexFor(numDecks: number, penetration: number): number {
  const total = numDecks * 52;
  return Math.min(Math.floor(total * penetration), total - SHOE_RESERVE);
}

/**
 * The order cards came out of the shoe: each card gets the next number as
 * it's drawn (1, 2, 3… across the whole session). The screen animates new
 * cards in this order, so they arrive exactly as they were dealt.
 */
const dealNumbers = new WeakMap<Card, number>();
let nextDealNumber = 1;

/** When this card was drawn (higher = later), or Infinity if it hasn't been. */
export function dealOrder(card: Card): number {
  return dealNumbers.get(card) ?? Infinity;
}

export class Shoe {
  private config: ShoeConfig;
  /** A change waiting for the next shuffle, or null if none. */
  private nextConfig: ShoeConfig | null = null;
  private readonly rng: Rng;
  private cards: Card[] = [];
  private position = 0;
  private cutCardIndex = 0;
  /** How many times this shoe has been shuffled (handy for the UI and tests). */
  shuffleCount = 0;

  constructor(numDecks: number, penetration: number, rng: Rng = Math.random) {
    this.config = validConfig({ numDecks, penetration });
    this.rng = rng;
    this.shuffle();
  }

  /**
   * Test helper: a shoe whose first cards come out in exactly this order,
   * followed by a normal shuffled shoe. Lets tests set up any situation.
   */
  static stacked(topCards: Card[], numDecks = 6, rng: Rng = Math.random, penetration = 0.75): Shoe {
    const shoe = new Shoe(numDecks, penetration, rng);
    // Copies, so each stacked card is its own object (and gets its own ID).
    shoe.cards = [...topCards.map((card) => ({ ...card })), ...shoe.cards];
    shoe.cutCardIndex = topCards.length + shoe.cutCardIndex;
    return shoe;
  }

  /** Decks and penetration of the shoe currently in play. */
  get numDecks(): number {
    return this.config.numDecks;
  }

  get penetration(): number {
    return this.config.penetration;
  }

  /** What the next shuffle will use (the pending change, or the current setup). */
  get nextShuffleConfig(): ShoeConfig {
    return this.nextConfig ?? this.config;
  }

  /** Change decks / penetration from the next shuffle onwards. */
  setNextShuffle(config: ShoeConfig): void {
    this.nextConfig = validConfig(config);
  }

  /** Move the cut card in the shoe being dealt (Heat: a suspicious dealer shuffles sooner). Later shoes aren't affected. */
  moveCutCard(penetration: number): void {
    this.cutCardIndex = cutCardIndexFor(this.config.numDecks, penetration);
  }

  shuffle(): void {
    if (this.nextConfig) {
      this.config = this.nextConfig;
      this.nextConfig = null;
    }
    const cards: Card[] = [];
    for (let d = 0; d < this.config.numDecks; d++) cards.push(...createDeck());
    this.cards = shuffleInPlace(cards, this.rng);
    this.position = 0;
    this.cutCardIndex = cutCardIndexFor(this.config.numDecks, this.config.penetration);
    this.shuffleCount++;
  }

  draw(): Card {
    // Safety net: the reserve behind the cut card means this never happens in play.
    if (this.position >= this.cards.length) this.shuffle();
    const card = this.cards[this.position++];
    dealNumbers.set(card, nextDealNumber++);
    return card;
  }

  /** Every card dealt since the last shuffle, in order (used for card counting). */
  dealtSinceShuffle(): readonly Card[] {
    return this.cards.slice(0, this.position);
  }

  /** The cards dealt from position `from` up to now (the simulator counts as it goes, without re-reading the whole shoe). */
  dealtSince(from: number): readonly Card[] {
    return this.cards.slice(from, this.position);
  }

  /** True once the cut card has come out. Checked between rounds. */
  get cutCardReached(): boolean {
    return this.position >= this.cutCardIndex;
  }

  /** How many cards are dealt before the cut card comes out. */
  get cutCardPosition(): number {
    return this.cutCardIndex;
  }

  get cardsDealt(): number {
    return this.position;
  }

  get cardsRemaining(): number {
    return this.cards.length - this.position;
  }

  get totalCards(): number {
    return this.cards.length;
  }
}

function validConfig({ numDecks, penetration }: ShoeConfig): ShoeConfig {
  if (!Number.isInteger(numDecks) || numDecks < 1) throw new Error('Number of decks must be a whole number of at least 1');
  if (!(penetration > 0 && penetration < 1)) throw new Error('Penetration must be between 0 and 1');
  return { numDecks, penetration };
}
