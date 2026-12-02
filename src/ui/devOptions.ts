// Options read from the page address, for testing.
//
//   ?seed=123            repeatable shuffle (works everywhere)
//   ?cards=8,10,8,7,8    deal these cards first, in this order (development only)
//   ?motion=off          skip animations (development only; for automated checks)
//
// Card order for ?cards is: player, dealer up-card, player, dealer hole card,
// then any further draws. Suits are assigned automatically.
import { RANKS, SUITS, type Card, type Rank } from '../engine';

/** Turn "8,10,K,a" into cards. Returns null if anything isn't a valid rank. */
export function parseCardList(text: string): Card[] | null {
  const parts = text.split(',').map((p) => p.trim().toUpperCase()).filter(Boolean);
  if (parts.length === 0) return null;
  const cards: Card[] = [];
  for (const [i, part] of parts.entries()) {
    if (!(RANKS as readonly string[]).includes(part)) return null;
    cards.push({ rank: part as Rank, suit: SUITS[i % SUITS.length] });
  }
  return cards;
}

export interface DevOptions {
  seed?: number;
  stackedCards?: Card[];
  noMotion?: boolean;
}

export function readDevOptions(search: string, isDev: boolean): DevOptions {
  const params = new URLSearchParams(search);
  const seed = Number(params.get('seed'));
  const cardsParam = params.get('cards');
  return {
    seed: Number.isInteger(seed) && seed > 0 ? seed : undefined,
    // Choosing the cards is a testing tool only; the public site ignores it.
    stackedCards: isDev && cardsParam ? (parseCardList(cardsParam) ?? undefined) : undefined,
    noMotion: isDev && params.get('motion') === 'off',
  };
}
