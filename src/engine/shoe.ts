// The shoe: several decks shuffled together, with a cut card.
// When the cut card is reached, the current round finishes and the shoe is
// reshuffled before the next round (that's how real casinos do it).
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
    shoe.cards = [...topCards, ...shoe.cards];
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

  shuffle(): void {
    if (this.nextConfig) {
      this.config = this.nextConfig;
      this.nextConfig = null;
    }
    const cards: Card[] = [];
    for (let d = 0; d < this.config.numDecks; d++) cards.push(...createDeck());
    this.cards = shuffleInPlace(cards, this.rng);
    this.position = 0;
    this.cutCardIndex = Math.floor(this.cards.length * this.config.penetration);
    this.shuffleCount++;
  }

  draw(): Card {
    // Safety net: only reachable with an extreme penetration setting.
    if (this.position >= this.cards.length) this.shuffle();
    return this.cards[this.position++];
  }

  /** Every card dealt since the last shuffle, in order (used for card counting). */
  dealtSinceShuffle(): readonly Card[] {
    return this.cards.slice(0, this.position);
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
