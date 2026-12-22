import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { RANKS, SUITS } from '../engine';
import { CardFaceContext, traditionalImage } from './cardFace';
import type { Card } from '../engine';
import { cardId } from './animation/schedule';
import { useAnimatedNumber } from './animation/useAnimatedNumber';
import { BetPanel } from './components/BetPanel';
import { ChipTray, SpotPile } from './components/Chip';
import { ChipFlights } from './components/ChipFlights';
import { Controls } from './components/Controls';
import { HandView, type CardItem } from './components/HandView';
import { describeTotal, formatChips, feltText } from './format';
import { useGame, type TableMode } from './useGame';
import { GoldBurst } from './components/GoldBurst';
import { warmth } from './moments';
import { speedOf } from './animation/schedule';
import { SettingsPanel } from './components/SettingsPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { ShortcutsHelp } from './components/ShortcutsHelp';
import { listenForShortcuts } from './shortcuts';
import { BuyInDialog } from './components/BuyInDialog';
import { ShortOfChipsDialog } from './components/ShortOfChipsDialog';
import { SeatTable } from './components/SeatTable';
import { CountPanel } from './components/CountPanel';
import { TrainerReview } from './components/TrainerReview';
import { TrainerScoreView } from './components/TrainerScoreView';
import { countForDisplay } from './countView';
import type { Settings } from '../settings/settings';
import { SiteMenu } from './components/SiteMenu';
import { formatLimit } from '../settings/tableLimits';

/** Another game on this table: its own chips and shoe, plus what it adds to the screen. */
export interface AppMode extends TableMode {
  /** A strip under the top bar (hand number, heat…). `settling`: the hand is over but its cards are still moving, so don't give the result away. */
  strip: (table: { betweenHands: boolean; settling: boolean; redraw: () => void }) => ReactNode;
  /** Set when the game is over: shown in place of the betting panel once the cards have settled. */
  over: ReactNode | null;
  /** Hide the count (so the daily challenge is the same for everyone). */
  noCount?: boolean;
}

interface AppProps {
  mode?: AppMode;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  /** Another page (Drills, Simulator) is showing: the table stays set up behind it, hidden. */
  hidden?: boolean;
}

/** The blackjack table. */
export function App({ settings, updateSettings, hidden = false, mode }: AppProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [buyInOpen, setBuyInOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Keyboard shortcuts press the matching on-screen button (only if it's showing and enabled).
  // (Another game's table is a second copy of this screen: the main one already listens for both.)
  const isMode = mode !== undefined;
  useEffect(() => (isMode ? undefined : listenForShortcuts()), [isMode]);
  const g = useGame(settings, mode);

  // Traditional faces are pictures: start loading all 52 as soon as the style
  // is chosen, so a card is ready before it's dealt (the browser caches them).
  useEffect(() => {
    if (settings.cardFace !== 'traditional') return;
    for (const suit of SUITS) for (const rank of RANKS) new Image().src = traditionalImage({ rank, suit });
  }, [settings.cardFace]);
  const { game, bet, busy, timing } = g;
  // Chip moves tick the number quickly; hand results count up more slowly.
  const countMs = g.chips.moving ? timing.chipFly : Math.round(700 * speedOf(timing));
  const shownBankroll = useAnimatedNumber(g.displayBankroll, countMs);
  // Your chip stack and each betting circle's pile: where flying chips start and end.
  const trayRef = useRef<HTMLDivElement>(null);
  const pileRefs = useRef<(HTMLDivElement | null)[]>([]);

  /** Turn engine cards into what's on the table right now: only cards whose moment has come. */
  const toItems = (cards: Card[], faceDownAt = -1): CardItem[] =>
    cards
      .map((card, i) => {
        const id = cardId(card);
        return { id, card, faceDown: i === faceDownAt, moved: g.isMoved(id) };
      })
      .filter((item) => g.hasStarted(item.id));

  /** Cards that have landed and are face up, used for the total shown above a hand. */
  const counted = (items: CardItem[]) => items.filter((it) => g.hasLanded(it.id) && !it.faceDown).map((it) => it.card);

  // Once you start your next bet, last hand's cards and result are cleared away.
  const newBetStarted = g.showSpot && game.playerHands.length > 0;

  // Dealer: the hole card (index 1) stays face down until its flip time.
  const dealerItems = newBetStarted ? [] : toItems(game.dealerCards, g.holeFaceDown ? 1 : -1);
  const dealerCounted = counted(dealerItems).filter((_, i) => i === 0 || g.holeCounted);
  const dealerTotal = describeTotal(dealerCounted, { finished: g.holeCounted });

  const settled = game.phase === 'roundOver' && !busy;
  const betProblem = bet > 0 && !g.chips.moving ? g.betProblem : null;
  const betHint =
    betProblem ??
    (bet === 0
      ? g.spotCount > 1
        ? `Pick a chip, then tap a circle · min ${formatChips(game.rules.minBet)} per spot · empty circles sit out`
        : `Table minimum ${formatChips(game.rules.minBet)}`
      : '');
  /**
   * Seats at the table: while betting, your Spots setting; while a hand is
   * (or last hand's cards are) on the table, the seats that round was dealt at.
   * Two or three seats use the casino-style seat layout.
   */
  const seats = g.showSpot ? g.spotCount : game.seatCount;
  const seatLayout = seats > 1;
  /** Hands to fit on the table (single-spot layout): sets how small the cards are drawn. */
  const handsShown = g.showSpot ? 1 : game.playerHands.length;
  const betweenHands = g.betting && !busy;
  // Up or down for the session: the bankroll shown minus everything bought in.
  // It counts alongside the bankroll, so the two always move together.
  const sessionResult = useAnimatedNumber(g.upDown, countMs);
  const shownInPlay = useAnimatedNumber(g.inPlay, countMs);

  const countProps = {
    show: settings.showCount,
    onToggle: (showCount: boolean) => updateSettings({ showCount }),
    view: countForDisplay(game, g.hasLanded, g.holeCounted),
    trainer: settings.trainer,
    onTrainerToggle: mode ? undefined : (trainer: boolean) => updateSettings({ trainer }),
  };

  const startNewSession = () => {
    if (window.confirm('Start a new session? Your bankroll and buy-in total will be cleared.')) {
      g.newSession();
      setSettingsOpen(false);
    }
  };

  // Hand animation timings come from one place (schedule.ts) so CSS and code agree.
  const motionVars = {
    '--card-ms': `${timing.cardDuration}ms`,
    '--flip-ms': `${g.flipMs}ms`,
    // Win streaks warm the lights.
    '--warmth': warmth(g.streak),
    // Other CSS animations (chips, result badges) scale with this: 1, 0.5 or 0.
    '--speed': speedOf(timing),
  } as CSSProperties;

  return (
    <CardFaceContext.Provider value={settings.cardFace}>
    <div className={`app ${g.slowFlip ? 'slow-flip' : ''} ${mode ? 'mode' : ''}`} style={motionVars} hidden={hidden}>
      <header className="topbar">
        <h1>
          <SiteMenu current={mode?.id ?? 'table'} />
        </h1>
        <div className="topbar-right">
          <div className="bankroll">
            <div>
              <span className="bankroll-label">Bankroll</span> <strong>{formatChips(shownBankroll)}</strong>
            </div>
            {!g.needsBuyIn && (
              <div className="bankroll-sub">
                <SessionResult result={sessionResult} boughtIn={game.totalBoughtIn} />
                {/* Bets on the table: not won or lost yet, so not in Up/Down until the hand settles. */}
                {shownInPlay > 0 && (
                  <span className="in-play" title="Bet but not yet won or lost">
                    In play {formatChips(shownInPlay)}
                  </span>
                )}
              </div>
            )}
          </div>
          {!mode && (
          <button
            className="pill-button"
            disabled={!betweenHands || g.needsBuyIn}
            onClick={() => setBuyInOpen(true)}
            title={betweenHands ? 'Buy in more chips' : 'You can buy in between hands'}
            aria-label="Buy in more chips"
          >
            + Buy in
          </button>
          )}
          <button
            className="icon-button shortcuts-button"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts"
          >
            ?
          </button>
          {!mode && (
          <button className="icon-button" onClick={() => setHistoryOpen(true)} aria-label="History" title="Hand history">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
              <path d="M12 7v5l3 2" />
            </svg>
          </button>
          )}
          {!mode && (
          <button className="icon-button" onClick={() => setSettingsOpen(true)} aria-label="Settings" title="Settings">
            ⚙
          </button>
          )}
        </div>
      </header>

      {mode?.strip({ betweenHands, settling: busy && game.phase === 'roundOver', redraw: g.redraw })}

      <main className="table">
        <div className="table-warmth" aria-hidden="true" />
        <div className="shoe" aria-hidden="true" />
        {!mode?.noCount && <CountPanel variant="corner" {...countProps} />}
        {g.dealerSays && (
          <div key={g.dealerSays.id} className="dealer-says" role="status">
            {g.dealerSays.text}
          </div>
        )}
        {g.streak >= 2 && (
          <div className="streak" title="Winning hands in a row">
            {g.streak} wins in a row
          </div>
        )}
        {g.celebrating && <GoldBurst />}

        <section className="dealer-area">
          <div className="area-label">Dealer</div>
          {dealerItems.length > 0 ? (
            <HandView cards={dealerItems} totalText={dealerTotal} />
          ) : (
            <div className="hand placeholder" />
          )}
        </section>

        {/* With 3-4 split hands we need the room, so the rules banner steps aside. */}
        {(seatLayout ? seats <= 2 : handsShown <= 2) && (
          <div className="table-rules">
            {feltText(game.rules)}
          </div>
        )}

        {g.shuffling && (
          <div className="shuffling-banner" role="status">
            Shuffling…
          </div>
        )}
        <RoundMessage net={game.lastRoundNet} visible={settled && !newBetStarted} insurance={newBetStarted ? null : game.insuranceResult} busy={busy} />

        <section className="player-area">
          {seatLayout ? (
            g.showSpot ? (
              <SeatTable
                seats={seats}
                mode="betting"
                piles={g.chips.spots}
                pileRef={(spot) => (el) => void (pileRefs.current[spot] = el)}
                onBet={g.betOnSpot}
                canBet={g.canBetOnSpot}
                chip={g.selectedChip}
              />
            ) : (
              <SeatTable
                seats={seats}
                mode="playing"
                game={game}
                busy={busy}
                activeHandId={g.activeHandId}
                settled={settled}
                items={(hand) => toItems(hand.cards)}
                totalText={(hand, items) =>
                  describeTotal(counted(items), { canBeBlackjack: !hand.fromSplit, finished: hand.done && !busy })
                }
              />
            )
          ) : (
            <div className={`player-hands hands-${Math.min(handsShown, 4)}`}>
              {!g.showSpot ? (
                game.playerHands.map((hand) => {
                  const items = toItems(hand.cards);
                  return (
                    <HandView
                      // The hand's permanent ID: a split inserting a hand never re-creates the others.
                      key={hand.id}
                      cards={items}
                      totalText={describeTotal(counted(items), {
                        canBeBlackjack: !hand.fromSplit,
                        finished: hand.done && !busy,
                      })}
                      bet={hand.bet}
                      doubled={hand.doubled}
                      active={hand.id === g.activeHandId && game.playerHands.length > 1}
                      outcome={settled ? hand.outcome : null}
                      payout={hand.payout}
                    />
                  );
                })
              ) : (
                // Between hands: the betting circle, your chips in it, and your stake in big numbers.
                <div className="bet-spot">
                  <SpotPile chips={g.chips.spots[0].onSpot} pileRef={(el) => void (pileRefs.current[0] = el)} />
                  <div className="bet-amount" aria-live="polite">
                    Bet: {formatChips(g.chips.spots[0].staked)}
                  </div>
                </div>
              )}
            </div>
          )}
          {g.showSpot && (
            // Why Deal is greyed out, e.g. below the table minimum.
            <div className={`bet-hint ${betProblem ? 'problem' : ''}`}>
              {g.spotCount > 1 && bet > 0 && !betProblem ? `Total ${formatChips(bet)}` : betHint}
            </div>
          )}
          <div className="area-label">You</div>
        </section>

        {!g.needsBuyIn && <ChipTray amount={g.displayBankroll} trayRef={trayRef} />}

        {g.review && <TrainerReview review={g.review} onClose={g.dismissReview} />}
      </main>

      <ChipFlights flights={g.chips.flying} duration={timing.chipFly} stack={trayRef} piles={pileRefs} />

      <footer className="footer">
        {mode?.over && !busy ? (
          mode.over
        ) : g.needsBuyIn ? null : g.betting && !busy ? (
          <BetPanel
            game={game}
            bet={bet}
            ready={g.readyToDeal}
            chips={g.trayChips}
            needsBuyIn={g.trayBuyIn}
            moving={g.chips.moving}
            showRebetMenu={g.showRebetMenu}
            lastBet={g.lastBet}
            canRebet={g.canRebet}
            onAddChip={g.spotCount > 1 ? g.pickChip : (value) => g.addChip(value)}
            pickedChip={g.spotCount > 1 ? g.selectedChip : undefined}
            onRebet={g.rebet}
            onNewBet={g.startNewBet}
            onClear={g.clearBet}
            onDeal={g.deal}
            dealQueued={g.dealQueued}
            onBuyIn={mode ? undefined : () => setBuyInOpen(true)}
          />
        ) : (
          <Controls game={game} play={g.play} busy={busy} />
        )}
        <div className={`footer-info ${settings.showCount ? 'count-on' : ''}`}>
          {!mode?.noCount && <CountPanel variant="inline" {...countProps} />}
          <div className="shoe-info">
            {(game.reshuffledThisRound || game.shuffledSinceLastRound) && <span className="reshuffle">New shoe · </span>}
            {g.betting && !busy && `Min ${formatChips(game.rules.minBet)} · Max ${formatLimit(game.rules.maxBet)} · `}
            {game.shoe.cardsRemaining} cards left in the shoe
          </div>
        </div>
      </footer>

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={(patch) => {
          // A different number of spots: chips already in the circles go back to your stack.
          if (patch.spots !== undefined && patch.spots !== settings.spots) g.clearBet();
          updateSettings(patch);
        }}
        shoe={game.shoe}
        limitsNow={game.rules}
        limitsPending={game.pendingTableLimits}
        rulesNow={game.rules}
        rulesPending={game.pendingShoeRules !== null}
        onNewShoe={betweenHands ? g.newShoe : undefined}
      >
        <section className="settings-section">
          <h3>Session</h3>
          <dl className="session-stats">
            <dt>Bought in</dt>
            <dd>{formatChips(game.totalBoughtIn)}</dd>
            <dt>Bankroll</dt>
            <dd>{formatChips(shownBankroll)}</dd>
            <dt>Result</dt>
            <dd>
              <SessionResult result={sessionResult} boughtIn={game.totalBoughtIn} />
            </dd>
          </dl>
          <TrainerScoreView
            score={g.trainerScore}
            onReset={() => window.confirm('Reset your trainer score for this session?') && g.resetTrainerScore()}
          />
          <button className="btn danger" disabled={!betweenHands} onClick={startNewSession}>
            Start a new session
          </button>
          <p className="settings-hint">
            {betweenHands
              ? 'Clears your bankroll, trainer score and hand history and asks for a new buy-in. Your settings are kept.'
              : 'Available once this hand is over.'}
          </p>
        </section>
      </SettingsPanel>

      <ShortcutsHelp open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <HistoryPanel open={historyOpen} onClose={() => setHistoryOpen(false)} history={g.history} />

      {/* Double or split you can't cover: buy in on the spot, double for less, or cancel. */}
      <ShortOfChipsDialog
        action={g.shortOf}
        noBuyIn={isMode}
        shortBy={g.shortfall}
        bankroll={game.bankroll}
        onBuyIn={g.buyInAndPlay}
        onDoubleForLess={g.doubleForLess}
        onCancel={g.cancelShort}
      />

      {/* First visit (or new session): must buy in. Otherwise: optional top-up. */}
      <BuyInDialog
        open={g.needsBuyIn || buyInOpen}
        mode={g.needsBuyIn ? 'first' : 'more'}
        onBuyIn={g.buyIn}
        onClose={() => setBuyInOpen(false)}
        bankroll={game.bankroll}
      />
    </div>
    </CardFaceContext.Provider>
  );
}

/** "Up 150", "Down 40" or "Even", compared with everything bought in. */
function SessionResult({ result, boughtIn }: { result: number; boughtIn: number }) {
  const label = result > 0 ? `Up ${formatChips(result)}` : result < 0 ? `Down ${formatChips(-result)}` : 'Even';
  return (
    <span
      className={`session-result ${result > 0 ? 'good' : result < 0 ? 'bad' : ''}`}
      title={`Bought in for ${formatChips(boughtIn)} this session`}
    >
      {label}
    </span>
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
