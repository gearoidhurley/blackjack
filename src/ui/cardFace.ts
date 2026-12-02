// Which card-face style is in use, shared with every card on the page.
//
// React "context" lets the page set this once and any PlayingCard read it,
// without passing it through every component in between.
import { createContext, useContext } from 'react';
import type { Card } from '../engine';
import type { CardFace } from '../settings/settings';

export const CardFaceContext = createContext<CardFace>('classic');

export const useCardFace = () => useContext(CardFaceContext);

/**
 * Picture for a card in the Traditional style: the CC0 "English pattern" set by
 * Dmitry Fomin (see public/cards/traditional/LICENSE.md). BASE_URL keeps the
 * path right both locally and on GitHub Pages.
 */
export function traditionalImage(card: Card): string {
  return `${import.meta.env.BASE_URL}cards/traditional/${card.rank}-${card.suit}.svg`;
}
