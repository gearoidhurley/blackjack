import { useEffect, useRef, useState } from 'react';
import { browserStorage, readJsonObject, writeJson } from '../../storage';
import { categoryOf, evaluate } from '../engine/evaluator';
import { applyAction, type Action, type HandState } from '../engine/hand';
import { legalRaise, potShareBet, viewToAct, type PlayerView } from '../engine/view';
import { BIG_BLIND, botAction, botAt, dealHand, finishWithoutYou, saveHand, STACK, toSaved, YOU } from '../training/table';
import { Page } from './Page';
import { PlayTable } from './PlayTable';
import { bb } from './words';

const BOT_MS = 700;
/** Once you have folded there is less to follow. */
const BOT_MS_FOLDED = 250;
/** Stops a double tap on your last action from also skipping the result. */
const DOUBLE_TAP_MS = 350;
const SETTINGS_KEY = 'poker-trainer-table';

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export function PlayPage() {
  const [hand, setHand] = useState(() => dealHand(Math.floor(Math.random() * 6), newSeed()));
  const [chosen, setChosen] = useState<number | null>(null);
  const [showStyles, setShowStyles] = useState(() => readJsonObject(SETTINGS_KEY, browserStorage())?.showStyles !== false);
  const endedAt = useRef(0);
  const savedSeed = useRef<number | null>(null);

  const yourTurn = hand.toAct === YOU;
  const out = hand.players[YOU].status === 'folded';
  const view = yourTurn ? viewToAct(hand) : null;
  const raise = view?.legal.raise ?? null;
  const sizes = view && raise ? raiseSizes(view) : [];
  const to = raise ? Math.max(raise.min, Math.min(raise.max, chosen ?? sizes[1].to)) : 0;
  const step = hand.street === 'preflop' ? BIG_BLIND / 2 : BIG_BLIND;

  const finish = (ended: HandState) => {
    endedAt.current = performance.now();
    // Skipping at the very moment a hand ends must not save it twice.
    if (savedSeed.current === ended.config.seed) return;
    savedSeed.current = ended.config.seed;
    saveHand(toSaved(ended, Date.now()), browserStorage());
  };
  const act = (action: Action) => {
    const next = applyAction(hand, action);
    if (next.result) finish(next);
    setHand(next);
    setChosen(null);
  };
  const nextHand = () => {
    if (hand.result && performance.now() - endedAt.current < DOUBLE_TAP_MS) return;
    if (!hand.result) {
      if (!out) return;
      finish(finishWithoutYou(hand, Math.random));
    }
    setHand(dealHand((hand.config.button + 1) % hand.players.length, newSeed()));
    setChosen(null);
  };

  // Bots act one at a time, with a pause so that you can follow.
  useEffect(() => {
    if (hand.toAct === null || hand.toAct === YOU) return;
    const timer = setTimeout(() => act(botAction(hand, Math.random)), out ? BOT_MS_FOLDED : BOT_MS);
    return () => clearTimeout(timer);
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const onControl = (event.target as Element).closest('button, a, input');
      if ((event.key === ' ' || event.key === 'Enter') && !onControl) {
        event.preventDefault();
        nextHand();
      }
      if (!view) return;
      const key = event.key.toLowerCase();
      if (key === 'f' && view.legal.fold) act({ type: 'fold' });
      else if (key === 'c') act({ type: view.legal.check ? 'check' : 'call' });
      else if (key === 'r' && raise) act({ type: 'raise', to });
      else if (raise && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        setChosen(to + (event.key === 'ArrowUp' ? step : -step));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggleStyles = () => {
    setShowStyles(!showStyles);
    writeJson(SETTINGS_KEY, { showStyles: !showStyles }, browserStorage());
  };

  const legal = view?.legal;
  return (
    <Page title="Play hands">
      <div className="drill play">
        <PlayTable hand={hand} showStyles={showStyles} />
        <div className="answer-area">
          <p className="message play-message" aria-live="polite">
            {hand.result ? resultText(hand) : view ? turnText(view) : lastText(hand)}
          </p>
          {hand.result || out ? (
            <div className="actions">
              <button className="button primary" onClick={nextHand}>
                {hand.result ? 'Next hand' : 'Skip to next hand'} <kbd>Space</kbd>
              </button>
            </div>
          ) : (
            <div className="controls">
              <div className="sizes" role="group" aria-label="Raise size">
                <button
                  className="button"
                  aria-label="Smaller"
                  disabled={!raise || to <= raise.min}
                  onClick={() => setChosen(to - step)}
                >
                  −
                </button>
                {(sizes.length ? sizes : NO_SIZES).map((size) => (
                  <button
                    key={size.label}
                    className="button"
                    aria-pressed={raise !== null && size.to === to}
                    disabled={!raise}
                    onClick={() => setChosen(size.to)}
                  >
                    {size.label}
                  </button>
                ))}
                <button
                  className="button"
                  aria-label="Bigger"
                  disabled={!raise || to >= raise.max}
                  onClick={() => setChosen(to + step)}
                >
                  +
                </button>
              </div>
              <div className="actions">
                <button className="button fold" disabled={!legal?.fold} onClick={() => act({ type: 'fold' })}>
                  Fold <kbd>F</kbd>
                </button>
                <button className="button call" disabled={!legal} onClick={() => act({ type: legal!.check ? 'check' : 'call' })}>
                  {legal?.call ? `Call ${bb(legal.call)}` : 'Check'} <kbd>C</kbd>
                </button>
                <button className="button raise" disabled={!raise} onClick={() => act({ type: 'raise', to })}>
                  {!raise
                    ? 'Raise'
                    : to === raise.max
                      ? `All-in ${bb(to)}`
                      : view!.currentBet
                        ? `Raise to ${bb(to)}`
                        : `Bet ${bb(to)}`}{' '}
                  <kbd>R</kbd>
                </button>
              </div>
            </div>
          )}
        </div>
        <button className="link" onClick={toggleStyles}>
          {showStyles ? 'Hide playing styles' : 'Show playing styles'}
        </button>
        <p className="credit">
          Everyone starts each hand with {bb(STACK)}. The coach isn’t built yet, so nothing here is graded. Your last 500 hands
          are saved for it to review.
        </p>
      </div>
    </Page>
  );
}

/** Quick raise sizes. The second one is chosen to begin with. */
function raiseSizes(view: PlayerView): { label: string; to: number }[] {
  const max = view.legal.raise!.max;
  const pot = (share: number) => potShareBet(view, share);
  const quick =
    view.street !== 'preflop'
      ? [
          { label: '⅓', to: pot(1 / 3) },
          { label: '⅔', to: pot(2 / 3) },
          { label: 'Pot', to: pot(1) },
        ]
      : view.currentBet === view.bigBlind
        ? [2, 2.5, 3].map((n) => ({ label: `${n}bb`, to: n * view.bigBlind }))
        : [2.5, 3, 4].map((n) => ({ label: `${n}×`, to: n * view.currentBet }));
  const sizes = quick.map(({ label, to }) => ({ label, to: (legalRaise(view.legal, to) as { to: number }).to }));
  return [...sizes, { label: 'All-in', to: max }];
}
const NO_SIZES = ['⅓', '⅔', 'Pot', 'All-in'].map((label) => ({ label, to: -1 }));

const nameOf = (seat: number) => (seat === YOU ? 'You' : botAt(seat).name);

function turnText(view: PlayerView): string {
  if (view.legal.check) return `Your turn. You can check. The pot is ${bb(view.pot)}.`;
  return `Your turn. ${bb(view.legal.call)} to call, and the pot is ${bb(view.pot)}.`;
}

/** What just happened, while the others act. */
function lastText(hand: HandState): string {
  const last = hand.log.at(-1);
  if (!last) return 'New hand. The blinds are in.';
  const you = last.seat === YOU;
  const { action } = last;
  // The first raise after the flop is a bet.
  const first = !hand.log.slice(0, -1).some((entry) => entry.street === last.street && entry.action.type === 'raise');
  const verb = action.type === 'raise' && first && last.street !== 'preflop' ? 'bet' : action.type;
  const amount = action.type === 'raise' ? `${verb === 'bet' ? '' : ' to'} ${bb(action.to)}` : '';
  return `${nameOf(last.seat)} ${verb}${you ? '' : 's'}${amount}.`;
}

function resultText(hand: HandState): string {
  const { pots, payouts, showdown } = hand.result!;
  const winners = [...new Set(pots.flatMap((pot) => pot.winners))];
  const parts = winners.map((seat) => {
    const { hole } = hand.players[seat];
    const made = showdown ? ` with ${withArticle(categoryOf(evaluate([...hole, ...hand.board])))}` : '';
    return `${nameOf(seat)} ${seat === YOU ? 'win' : 'wins'} ${bb(payouts[seat])}${made}.`;
  });
  return `${parts.join(' ')}${showdown ? '' : ' Everyone else folded.'}`;
}

const withArticle = (category: string) =>
  ['two pair', 'three of a kind', 'four of a kind', 'one pair'].includes(category) ? category : `a ${category}`;
