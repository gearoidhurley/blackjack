// The bridge between React and the engine.
//
// The engine is an ordinary object that changes itself when you call
// game.hit(), game.stand() etc. React doesn't notice those changes on its own,
// so every action goes through `act`, which runs the engine method and then
// bumps a counter. Changing that counter is what tells React "redraw now".
import { useReducer, useState } from 'react';
import { BlackjackGame, seededRng } from '../engine';

/** Optional `?seed=123` in the address makes the shuffle repeatable (handy for testing). */
function createGame(): BlackjackGame {
  const seed = Number(new URLSearchParams(window.location.search).get('seed'));
  return new BlackjackGame(seed ? { rng: seededRng(seed) } : {});
}

export function useGame() {
  const [game, setGame] = useState(createGame);
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  const act = (action: (game: BlackjackGame) => void) => {
    action(game);
    redraw();
  };

  /** Start over with a fresh bankroll and a fresh shoe. */
  const reset = () => setGame(createGame());

  return { game, act, reset };
}
