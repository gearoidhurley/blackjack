import { beforeAll, describe, expect, it } from 'vitest';
import { seededRng } from '../../engine/deck';
import { applyAction, startHand } from '../../engine/hand';
import { parseCards } from '../../engine/cards';
import { equity } from '../../engine/equity';
import { viewToAct } from '../../engine/view';
import { decide } from '../decide';
import handOrder from '../handOrder.json';
import { estimateEquity, handClass, topShare } from '../handStrength';
import type { StyleId } from '../styles';
import { measure, playBotHand, type Stats } from './table';

const TABLE: StyleId[] = ['regular', 'station', 'nit', 'maniac', 'regular', 'station'];

describe('10,000 hands between bots', () => {
  it('never create or lose a chip, never get stuck, and never see an illegal action', () => {
    let showdowns = 0;
    for (let seed = 1; seed <= 10_000; seed++) {
      const end = playBotHand(TABLE, seed % 6, seed, (state) => {
        const chips = state.players.reduce((sum, p) => sum + p.stack + (state.result ? 0 : p.totalBet), 0);
        if (chips !== 1200) expect.fail(`Hand ${seed}: ${chips} chips`);
      });
      if (end.result!.showdown) showdowns++;
    }
    expect(showdowns).toBeGreaterThan(500);
  }, 60_000);
  it('play out the same way from the same seed', () => {
    expect(playBotHand(TABLE, 2, 99)).toEqual(playBotHand(TABLE, 2, 99));
  });
});

describe('each style plays like its description', () => {
  let stats: Record<string, Stats>;
  const rate = (style: StyleId, part: keyof Stats, of: keyof Stats = 'hands') => stats[style][part] / stats[style][of];
  beforeAll(() => {
    stats = measure(TABLE, 6_000, 50_000);
  }, 60_000);

  it('calling station: calls too much, rarely raises', () => {
    expect(rate('station', 'vpip')).toBeGreaterThan(0.4);
    expect(rate('station', 'pfr')).toBeLessThan(0.08);
    expect(rate('station', 'folds', 'faced')).toBeLessThan(0.25);
    expect(rate('station', 'raises', 'calls')).toBeLessThan(0.6);
  });
  it('nit: plays few hands, folds to pressure', () => {
    expect(rate('nit', 'vpip')).toBeLessThan(0.14);
    expect(rate('nit', 'folds', 'faced')).toBeGreaterThan(0.52);
  });
  it('maniac: raises and bluffs too much', () => {
    expect(rate('maniac', 'pfr')).toBeGreaterThan(0.35);
    expect(rate('maniac', 'raises', 'calls')).toBeGreaterThan(rate('regular', 'raises', 'calls'));
  });
  it('solid regular: sits between the nit and the maniac', () => {
    expect(rate('regular', 'vpip')).toBeGreaterThan(0.16);
    expect(rate('regular', 'vpip')).toBeLessThan(0.28);
    expect(rate('regular', 'pfr', 'vpip')).toBeGreaterThan(0.6);
    expect(rate('regular', 'folds', 'faced')).toBeGreaterThan(rate('station', 'folds', 'faced'));
    expect(rate('regular', 'folds', 'faced')).toBeLessThan(rate('nit', 'folds', 'faced'));
  });
  it('good play beats bad play', () => {
    expect(rate('regular', 'won')).toBeGreaterThan(0);
    expect(rate('station', 'won')).toBeLessThan(0);
    expect(rate('maniac', 'won')).toBeLessThan(0);
  });
});

describe('bots only know what a player could see', () => {
  it('the view holds no hidden card, deck or seed', () => {
    const state = startHand({ stacks: Array(6).fill(200), button: 0, smallBlind: 1, bigBlind: 2, seed: 123456 });
    const view = viewToAct(state);
    expect(Object.keys(view).sort()).toEqual(
      ['bigBlind', 'board', 'currentBet', 'hole', 'legal', 'log', 'players', 'pot', 'seat', 'street'].sort(),
    );
    for (const player of view.players) {
      expect(Object.keys(player).sort()).toEqual(['position', 'stack', 'status', 'streetBet', 'totalBet']);
    }
    expect(JSON.stringify(view)).not.toContain('123456');
  });
  it('swapping everyone else’s cards and the deck changes nothing', () => {
    let compared = 0;
    for (let seed = 1; seed <= 300; seed++) {
      let state = startHand({ stacks: Array(6).fill(200), button: seed % 6, smallBlind: 1, bigBlind: 2, seed });
      const rng = seededRng(seed);
      while (state.toAct !== null) {
        const seat = state.toAct;
        const hidden = [...state.players.flatMap((p, i) => (i === seat ? [] : p.hole)), ...state.deck].reverse();
        const swapped = {
          ...state,
          players: state.players.map((p, i) => (i === seat ? p : { ...p, hole: hidden.splice(0, 2) })),
          deck: hidden,
        };
        const roll = Math.floor(rng() * 1e9);
        const action = decide(viewToAct(state), TABLE[seat], seededRng(roll));
        expect(decide(viewToAct(swapped), TABLE[seat], seededRng(roll))).toEqual(action);
        compared++;
        state = applyAction(state, action);
      }
    }
    expect(compared).toBeGreaterThan(1_500);
  });
});

describe('hand strength', () => {
  it('ranks all 169 starting hands sensibly', () => {
    expect(new Set(handOrder).size).toBe(169);
    expect(handOrder[0]).toBe('AA');
    expect(topShare(parseCards('Ah Ad'))).toBeCloseTo(6 / 1326, 10);
    expect(topShare(parseCards('7h 2d'))).toBeGreaterThan(0.9);
    expect(handClass(parseCards('Kd Ad'))).toBe('AKs');
    expect(handClass(parseCards('9c Th'))).toBe('T9o');
  });
  it('estimates equity close to the exact answer', () => {
    // Against any hand at all, on a flop: compare with checking every opponent hand.
    const [hole, board] = [parseCards('Ah Qd'), parseCards('Qs 7c 2h 9d')];
    let exact = 0;
    let hands = 0;
    for (let a = 0; a < 52; a++)
      for (let b = a + 1; b < 52; b++) {
        if ([...hole, ...board].some((card) => card === a || card === b)) continue;
        exact += equity([hole, [a, b]], board)[0];
        hands++;
      }
    expect(Math.abs(estimateEquity(hole, board, [1], 20_000, seededRng(3)) - exact / hands)).toBeLessThan(0.015);
  });
});
