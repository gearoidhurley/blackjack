import { BetPanel } from './components/BetPanel';
import { ChipStack } from './components/Chip';
import { Controls } from './components/Controls';
import { HandView } from './components/HandView';
import { describeTotal, formatChips } from './format';
import { useGame } from './useGame';

export function App() {
  const { game, act, bet, betting, addChip, clearBet, deal, reset } = useGame();
  const roundOver = game.phase === 'roundOver';
  const dealerHidden = game.dealerCards.length > 0 && !game.holeCardRevealed;

  // While the hole card is down, only count the up-card.
  const dealerTotal = dealerHidden
    ? describeTotal([game.dealerCards[0]])
    : describeTotal(game.dealerCards, { finished: true });

  return (
    <div className="app">
      <header className="topbar">
        <h1>Blackjack</h1>
        <div className="topbar-right">
          <div className="bankroll">
            Bankroll <strong>{formatChips(game.bankroll)}</strong>
          </div>
          <button
            className="link-button"
            disabled={!betting}
            onClick={() => window.confirm(`Reset your bankroll to ${formatChips(game.rules.startingBankroll)}?`) && reset()}
          >
            Reset
          </button>
        </div>
      </header>

      <main className="table">
        <section className="dealer-area">
          <div className="area-label">Dealer</div>
          {game.dealerCards.length > 0 ? (
            <HandView cards={game.dealerCards} hiddenCount={dealerHidden ? 1 : 0} totalText={dealerTotal} />
          ) : (
            <div className="hand placeholder" />
          )}
        </section>

        <div className="table-rules">
          Blackjack pays 3 to 2 · Dealer stands on soft 17 · Insurance pays 2 to 1
        </div>

        <RoundMessage net={game.lastRoundNet} visible={roundOver} insurance={game.insuranceResult} />

        <section className="player-area">
          <div className="player-hands">
            {game.playerHands.length > 0 ? (
              game.playerHands.map((hand, i) => (
                <HandView
                  key={i}
                  cards={hand.cards}
                  totalText={describeTotal(hand.cards, { canBeBlackjack: !hand.fromSplit, finished: hand.done })}
                  bet={hand.bet}
                  doubled={hand.doubled}
                  active={game.phase === 'playerTurn' && i === game.activeHandIndex && game.playerHands.length > 1}
                  outcome={hand.outcome}
                  payout={hand.payout}
                />
              ))
            ) : (
              // Before the first deal: an empty betting circle showing your chips.
              <div className="bet-spot">{bet > 0 && <ChipStack amount={bet} />}</div>
            )}
          </div>
          <div className="area-label">You</div>
        </section>
      </main>

      <footer className="footer">
        {betting ? (
          <BetPanel game={game} bet={bet} onAddChip={addChip} onClear={clearBet} onDeal={deal} onReset={reset} />
        ) : (
          <Controls game={game} act={act} />
        )}
        <div className="shoe-info">
          {game.reshuffledThisRound && <span className="reshuffle">Shoe reshuffled · </span>}
          {game.shoe.cardsRemaining} cards left in the shoe
        </div>
      </footer>
    </div>
  );
}

function RoundMessage({ net, visible, insurance }: { net: number; visible: boolean; insurance: 'won' | 'lost' | null }) {
  if (!visible) {
    // Mid-round: let the player know the peek happened and the insurance bet is gone.
    return (
      <div className="round-message">
        {insurance === 'lost' && <span className="insurance-note">No dealer blackjack. Insurance lost.</span>}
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
