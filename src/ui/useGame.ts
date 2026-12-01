// The bridge between React and the engine.
//
// The engine is an ordinary object that changes itself when you call
// game.hit(), game.stand() etc. React doesn't notice those changes on its own,
// so every action goes through `act`, which runs the engine method and then
// bumps a counter. Changing that counter is what tells React "redraw now".
//
// This hook also holds the bet you're building with chips, and saves your
// bankroll after every action.
import { useReducer, useState } from 'react';
import { BlackjackGame, DEFAULT_RULES, seededRng } from '../engine';
import { clearSession, loadSession, saveSession } from '../stats/session';
import { canAddChip, maxAllowedBet } from './chips';

/** Optional `?seed=123` in the address makes the shuffle repeatable (handy for testing). */
function createGame(bankroll?: number): BlackjackGame {
  const seed = Number(new URLSearchParams(window.location.search).get('seed'));
  return new BlackjackGame({ bankroll, ...(seed ? { rng: seededRng(seed) } : {}) });
}

export function useGame() {
  const [game, setGame] = useState(() => createGame(loadSession()?.bankroll));
  const [pendingBet, setPendingBet] = useState(() => loadSession()?.lastBet ?? DEFAULT_RULES.minBet);
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  const betting = game.phase === 'betting' || game.phase === 'roundOver';
  // If you can no longer afford your last bet, start from zero instead.
  const bet = pendingBet <= maxAllowedBet(game.bankroll, game.rules) ? pendingBet : 0;

  const act = (action: (game: BlackjackGame) => void) => {
    action(game);
    saveSession({ bankroll: game.bankroll, lastBet: bet });
    redraw();
  };

  const addChip = (value: number) => {
    if (betting && canAddChip(bet, value, game.bankroll, game.rules)) setPendingBet(bet + value);
  };

  const clearBet = () => setPendingBet(0);

  const deal = () => act((g) => g.startRound(bet));

  /** Start over with a fresh bankroll and a fresh shoe. */
  const reset = () => {
    clearSession();
    setGame(createGame());
    setPendingBet(DEFAULT_RULES.minBet);
  };

  return { game, act, bet, betting, addChip, clearBet, deal, reset };
}
