import { expect, it } from 'vitest';
import { randomAction } from '../../bots/randomBot';
import { seededRng } from '../../engine/deck';
import { applyAction, legalActions } from '../../engine/hand';
import { BOTS, botAction, dealHand, finishWithoutYou, loadHands, replay, saveHand, toSaved, YOU } from '../table';

function fakeStorage() {
  const saved = new Map<string, string>();
  return {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  };
}

it('saved hands replay exactly', () => {
  const storage = fakeStorage();
  const rng = seededRng(4);
  const played = Array.from({ length: 200 }, (_, n) => {
    let state = dealHand(n % 6, 1000 + n);
    while (state.toAct !== null) {
      state = applyAction(state, state.toAct === YOU ? randomAction(legalActions(state), rng) : botAction(state, rng));
    }
    saveHand(toSaved(state, n), storage);
    return state;
  });
  const saved = loadHands(storage);
  expect(saved).toHaveLength(200);
  saved.forEach((hand, n) => expect(replay(hand)).toEqual(played[n]));
});

it('finishes the hand after you fold', () => {
  const rng = seededRng(5);
  for (let seed = 1; seed <= 100; seed++) {
    let state = dealHand(3, seed); // you are first to act
    state = finishWithoutYou(applyAction(state, { type: 'fold' }), rng);
    expect(state.result).not.toBeNull();
    expect(state.players.reduce((sum, p) => sum + p.stack, 0)).toBe(1200);
  }
});

it('keeps the latest 500 hands and skips damaged ones', () => {
  const storage = fakeStorage();
  const hand = { at: 1, seed: 1, button: 0, bots: BOTS.map((b) => b.style), actions: 'f f f f f' };
  storage.setItem(
    'poker-trainer-hands',
    JSON.stringify({ hands: [...Array(499).fill(hand), { junk: true }, { ...hand, actions: 'x' }] }),
  );
  saveHand({ ...hand, at: 2 }, storage);
  saveHand({ ...hand, at: 3 }, storage);
  const hands = loadHands(storage);
  expect(hands).toHaveLength(500);
  expect(hands.at(-1)!.at).toBe(3);
});
