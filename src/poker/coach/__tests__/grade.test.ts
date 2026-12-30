import { describe, expect, it } from 'vitest';
import { parseCards } from '../../engine/cards';
import { applyAction, startHand, type Action } from '../../engine/hand';
import { viewToAct, type PlayerView } from '../../engine/view';
import { advise, gradeDecision } from '../grade';
import { isStrongDraw } from '../range';
import { playHands, TYPES } from './play';

const FOLD: Action = { type: 'fold' };
const CHECK: Action = { type: 'check' };
const CALL: Action = { type: 'call' };
const raiseTo = (to: number): Action => ({ type: 'raise', to });

/** Seat 0's view with chosen cards, after the given actions. */
function spot(button: number, actions: Action[], hole: string, board = ''): PlayerView {
  let state = startHand({ stacks: Array(6).fill(200), button, smallBlind: 1, bigBlind: 2, seed: 1 });
  for (const action of actions) state = applyAction(state, action);
  expect(state.toAct).toBe(0);
  return { ...viewToAct(state), hole: parseCards(hole), board: board ? parseCards(board) : [] };
}
/** You raise on the button, and only the regular in the big blind (seat 2) calls. */
const HEADS_UP = [FOLD, FOLD, FOLD, raiseTo(5), FOLD, CALL];

describe('before the flop', () => {
  const underTheGun = (hole: string) => spot(3, [], hole);
  it('follows the charts when they cover the spot', () => {
    expect(gradeDecision(underTheGun('Ah Ad'), raiseTo(5), TYPES)).toMatchObject({ verdict: 'good', cost: 0, basis: 'chart' });
    expect(gradeDecision(underTheGun('Ah Ad'), FOLD, TYPES)).toMatchObject({ verdict: 'blunder', leak: 'open-tight' });
    expect(gradeDecision(underTheGun('7h 2d'), FOLD, TYPES).verdict).toBe('good');
    expect(gradeDecision(underTheGun('7h 2d'), raiseTo(5), TYPES)).toMatchObject({ verdict: 'mistake', leak: 'open-loose' });
  });
  it('objects to a silly size, even with a great hand', () => {
    expect(gradeDecision(underTheGun('Ah Ad'), raiseTo(200), TYPES)).toMatchObject({ verdict: 'mistake', leak: 'preflop-size' });
  });
  it('estimates when the charts don’t cover the spot, and says so', () => {
    // You open on the button and the regular in the big blind 3-bets.
    const facing3bet = (hole: string) => spot(0, [FOLD, FOLD, FOLD, raiseTo(5), FOLD, raiseTo(20)], hole);
    const aces = gradeDecision(facing3bet('Ah Ad'), FOLD, TYPES);
    expect(aces).toMatchObject({ basis: 'estimate', leak: 'facing-tight' });
    expect(['mistake', 'blunder']).toContain(aces.verdict);
    expect(aces.reason).toContain('estimate');
    expect(aces.ranges).toHaveLength(1);
    expect(gradeDecision(facing3bet('7h 2d'), FOLD, TYPES).verdict).toBe('good');
  });
});

describe('after the flop', () => {
  // You check the flop and turn back; on the river the regular bets.
  const riverBet = (bet: number, hole: string, board: string) =>
    spot(0, [...HEADS_UP, CHECK, CHECK, CHECK, CHECK, raiseTo(bet)], hole, board);
  it('folding the nuts is a blunder', () => {
    const grade = gradeDecision(riverBet(11, 'Ah Kh', 'Qh Jh Th 2c 3d'), FOLD, TYPES);
    expect(grade).toMatchObject({ verdict: 'blunder', leak: 'fold-tight', basis: 'estimate' });
  });
  it('calling a big bet with nothing is a mistake, and folding is right', () => {
    const view = riverBet(11, '7h 5h', 'Ac Kd Jd 9s 2c');
    expect(gradeDecision(view, CALL, TYPES).leak).toBe('call-loose');
    expect(gradeDecision(view, FOLD, TYPES).verdict).toBe('good');
  });
  it('states the price from the pot odds: 11 to win 22 needs 33%', () => {
    expect(gradeDecision(riverBet(11, 'Ac 5h', 'As Kd Jd 9s 2c'), CALL, TYPES).reason).toContain('needs 33%');
  });
  it('checking the nuts back on the river misses value', () => {
    const view = spot(0, [...HEADS_UP, CHECK, CHECK, CHECK, CHECK, CHECK], 'Ah Kh', 'Qh Jh Th 2c 3d');
    expect(gradeDecision(view, CHECK, TYPES)).toMatchObject({ leak: 'missed-value', fine: ['raise'] });
    expect(gradeDecision(view, raiseTo(8), TYPES).verdict).toBe('good');
  });
  it('a hint is always an action the coach calls good', () => {
    let checked = 0;
    playHands(60, 'regular', 900, (state) => {
      const view = viewToAct(state);
      const hint = advise(view, TYPES);
      expect(hint.verdict).toBe('good');
      expect(() => applyAction(state, hint.action)).not.toThrow();
      checked++;
    });
    expect(checked).toBeGreaterThan(60);
  });
  it('knows a strong draw', () => {
    expect(isStrongDraw(parseCards('Ah 5h'), parseCards('Kh 9h 2c'))).toBe(true);
    expect(isStrongDraw(parseCards('9c 8d'), parseCards('7h 6s 2c'))).toBe(true);
    expect(isStrongDraw(parseCards('Ac Kd'), parseCards('7h 6s 2c'))).toBe(false);
    expect(isStrongDraw(parseCards('Ah 5h'), parseCards('Kh 9h 2c 3s 4d'))).toBe(false); // no cards to come
  });
});

it('never uses hidden cards: swapping them all changes no grade', () => {
  let compared = 0;
  playHands(80, 'station', 300, (state, action) => {
    const hidden = [...state.players.slice(1).flatMap((p) => p.hole), ...state.deck].reverse();
    const swapped = {
      ...state,
      players: state.players.map((p, seat) => (seat === 0 ? p : { ...p, hole: hidden.splice(0, 2) })),
      deck: hidden,
    };
    expect(gradeDecision(viewToAct(swapped), action, TYPES)).toEqual(gradeDecision(viewToAct(state), action, TYPES));
    compared++;
  });
  expect(compared).toBeGreaterThan(100);
});
