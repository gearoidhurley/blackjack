import { useState, type CSSProperties } from 'react';
import type { Card } from '../engine';
import { cardId, dealerSlot, playerSlot } from './animation/schedule';
import { useAnimatedNumber } from './animation/useAnimatedNumber';
import { BetPanel } from './components/BetPanel';
import { ChipStack } from './components/Chip';
import { Controls } from './components/Controls';
import { HandView, type CardItem } from './components/HandView';
import { describeTotal, formatChips } from './format';
import { TIMING, useGame } from './useGame';
import { SettingsPanel } from './components/SettingsPanel';
import { useSettings } from '../settings/useSettings';

export function App() {
  const { settings, update: updateSettings } = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const g = useGame(settings);
  const { game, bet, busy } = g;
  const round = game.roundNumber;
  const shownBankroll = useAnimatedNumber(g.displayBankroll, TIMING.cardDuration > 0 ? 700 : 0);

  /** Turn engine cards into what's on the table right now: only cards whose moment has come. */
  const toItems = (cards: Card[], slot: (i: number) => string, faceDownAt = -1): CardItem[] =>
    cards
      .map((card, i) => {
        const id = cardId(round, slot(i), card);
        return { id, card, faceDown: i === faceDownAt, moved: g.isMoved(id) };
      })
      .filter((item) => g.hasStarted(item.id));

  /** Cards that have landed and are face up, used for the total shown above a hand. */
  const counted = (items: CardItem[]) => items.filter((it) => g.hasLanded(it.id) && !it.faceDown).map((it) => it.card);

  // Dealer: the hole card (index 1) stays face down until its flip time.
  const dealerItems = toItems(game.dealerCards, dealerSlot, g.holeFaceDown ? 1 : -1);
  const dealerCounted = counted(dealerItems).filter((_, i) => i === 0 || g.holeCounted);
  const dealerTotal = describeTotal(dealerCounted, { finished: g.holeCounted });

  const settled = game.phase === 'roundOver' && !busy;

  // Hand animation timings come from one place (schedule.ts) so CSS and code agree.
  const motionVars = {
    '--card-ms': `${TIMING.cardDuration}ms`,
    '--flip-ms': `${TIMING.flipDuration}ms`,
  } as CSSProperties;

  return (
    <div className={`app face-${settings.cardFace} back-${settings.cardBack}`} style={motionVars}>
      <header className="topbar">
        <h1>Blackjack</h1>
        <div className="topbar-right">
          <div className="bankroll">
            Bankroll <strong>{formatChips(shownBankroll)}</strong>
          </div>
          <button
            className="link-button"
            disabled={!g.betting || busy}
            onClick={() => window.confirm(`Reset your bankroll to ${formatChips(game.rules.startingBankroll)}?`) && g.reset()}
          >
            Reset
          </button>
          <button className="icon-button" onClick={() => setSettingsOpen(true)} aria-label="Settings" title="Settings">
            ⚙
          </button>
        </div>
      </header>

      <main className="table">
        <div className="shoe" aria-hidden="true" />

        <section className="dealer-area">
          <div className="area-label">Dealer</div>
          {dealerItems.length > 0 ? (
            <HandView cards={dealerItems} totalText={dealerTotal} />
          ) : (
            <div className="hand placeholder" />
          )}
        </section>

        {/* With 3-4 split hands we need the room, so the rules banner steps aside. */}
        {game.playerHands.length <= 2 && (
          <div className="table-rules">
            Blackjack pays 3 to 2 · Dealer stands on soft 17 · Insurance pays 2 to 1
          </div>
        )}

        <RoundMessage net={game.lastRoundNet} visible={settled} insurance={game.insuranceResult} busy={busy} />

        <section className="player-area">
          <div className={`player-hands hands-${game.playerHands.length}`}>
            {game.playerHands.length > 0 ? (
              game.playerHands.map((hand, h) => {
                const items = toItems(hand.cards, (i) => playerSlot(h, i));
                return (
                  <HandView
                    key={h}
                    cards={items}
                    totalText={describeTotal(counted(items), {
                      canBeBlackjack: !hand.fromSplit,
                      finished: hand.done && !busy,
                    })}
                    bet={hand.bet}
                    doubled={hand.doubled}
                    active={game.phase === 'playerTurn' && h === game.activeHandIndex && game.playerHands.length > 1}
                    outcome={settled ? hand.outcome : null}
                    payout={hand.payout}
                  />
                );
              })
            ) : (
              // Before the first deal: an empty betting circle showing your chips.
              <div className="bet-spot">{bet > 0 && <ChipStack amount={bet} />}</div>
            )}
          </div>
          <div className="area-label">You</div>
        </section>
      </main>

      <footer className="footer">
        {g.betting && !busy ? (
          <BetPanel
            game={game}
            bet={bet}
            onAddChip={g.addChip}
            onClear={g.clearBet}
            onDeal={g.deal}
            onReset={g.reset}
          />
        ) : (
          <Controls game={game} act={g.act} busy={busy} />
        )}
        <div className="shoe-info">
          {game.reshuffledThisRound && <span className="reshuffle">Shoe reshuffled · </span>}
          {g.betting && !busy && `Min ${game.rules.minBet} · Max ${game.rules.maxBet} · `}
          {game.shoe.cardsRemaining} cards left in the shoe
        </div>
      </footer>

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={updateSettings}
        shoe={game.shoe}
      />
    </div>
  );
}

interface RoundMessageProps {
  net: number;
  visible: boolean;
  busy: boolean;
  insurance: 'won' | 'lost' | null;
}

function RoundMessage({ net, visible, busy, insurance }: RoundMessageProps) {
  if (!visible) {
    // Mid-round: let the player know the peek happened and the insurance bet is gone.
    return (
      <div className="round-message">
        {insurance === 'lost' && !busy && <span className="insurance-note">No dealer blackjack. Insurance lost.</span>}
      </div>
    );
  }
  const text = net > 0 ? `You won ${formatChips(net)}` : net < 0 ? `You lost ${formatChips(-net)}` : 'Break even';
  return (
    <div className={`round-message show ${net > 0 ? 'good' : net < 0 ? 'bad' : ''}`}>
      {text}
      {insurance && <span className="insurance-note">Insurance {insurance}</span>}
    </div>
  );
}
