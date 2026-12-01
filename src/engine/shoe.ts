// The shoe: several decks shuffled together, with a cut card.
// When the cut card is reached, the current round finishes and the shoe is
// reshuffled before the next round (that's how real casinos do it).
import { createDeck, type Card } from './cards';
import { shuffleInPlace, type Rng } from './random';

export class Shoe {
  readonly numDecks: number;
  readonly penetration: number;
  private readonly rng: Rng;
  private cards: Card[] = [];
  private position = 0;
  private cutCardIndex = 0;
  /** How many times this shoe has been shuffled (handy for the UI and tests). */
  shuffleCount = 0;

  constructor(numDecks: number, penetration: number, rng: Rng = Math.random) {
    this.numDecks = numDecks;
    this.penetration = penetration;
    this.rng = rng;
    this.shuffle();
  }

  /**
   * Test helper: a shoe whose first cards come out in exactly this order,
   * followed by a normal shuffled shoe. Lets tests set up any situation.
   */
  static stacked(topCards: Card[], numDecks = 6, rng: Rng = Math.random): Shoe {
    const shoe = new Shoe(numDecks, 0.75, rng);
    shoe.cards = [...topCards, ...shoe.cards];
    shoe.cutCardIndex = topCards.length + shoe.cutCardIndex;
    return shoe;
  }

  shuffle(): void {
    const cards: Card[] = [];
    for (let d = 0; d < this.numDecks; d++) cards.push(...createDeck());
    this.cards = shuffleInPlace(cards, this.rng);
    this.position = 0;
    this.cutCardIndex = Math.floor(this.cards.length * this.penetration);
    this.shuffleCount++;
  }

  draw(): Card {
    // Safety net: only reachable with an extreme penetration setting.
    if (this.position >= this.cards.length) this.shuffle();
    return this.cards[this.position++];
  }

  /** True once the cut card has come out. Checked between rounds. */
  get cutCardReached(): boolean {
    return this.position >= this.cutCardIndex;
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
