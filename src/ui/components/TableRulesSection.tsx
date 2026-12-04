import { presetOf, RULE_PRESETS, type PresetId, type TableRules } from '../../engine';
import { tableRulesOf, type Settings } from '../../settings/settings';

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  /** The rules being played right now (the shoe in use). */
  rulesNow: TableRules;
  /** Rules chosen that are waiting for the next shoe. */
  rulesPending: boolean;
  /** Start a new shoe now; only between hands (undefined during a hand). */
  onNewShoe?: () => void;
}

interface ChoiceProps<T> {
  legend: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onPick: (value: T) => void;
}

/** A row of options, one of which is chosen (radio buttons styled like the rest of Settings). */
function Choice<T extends string | number | boolean>({ legend, name, value, options, onPick }: ChoiceProps<T>) {
  return (
    <fieldset className="option-group">
      <legend>{legend}</legend>
      {options.map((o) => (
        <label key={String(o.value)} className={`option ${value === o.value ? 'selected' : ''}`}>
          <input type="radio" name={name} checked={value === o.value} onChange={() => onPick(o.value)} />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}

const presetName = (id: PresetId | 'custom') => (id === 'custom' ? 'Custom' : RULE_PRESETS.find((p) => p.id === id)!.name);

/**
 * Table rules: pick a preset (European, Las Vegas Strip, Atlantic City) or
 * change any single rule (which makes it Custom). Rules start with the next
 * shoe; between hands you can start a new shoe straight away.
 */
export function TableRulesSection({ settings, onChange, rulesNow, rulesPending, onNewShoe }: Props) {
  const chosen = tableRulesOf(settings);
  const preset = presetOf(chosen);
  const summary = RULE_PRESETS.find((p) => p.id === preset)?.summary;

  return (
    <section className="settings-section">
      <h3>Table rules</h3>
      <p className="settings-note" role="note">
        Rule changes start with the <strong>next shoe</strong>, never mid-shoe. The trainer always uses the rules
        being played.
        {rulesPending && <> Now playing: {presetName(presetOf(rulesNow))} rules.</>}
      </p>
      {rulesPending && (
        <button className="btn small-btn" disabled={!onNewShoe} onClick={onNewShoe}>
          {onNewShoe ? 'Shuffle now and use the new rules' : 'Shuffle now (after this hand)'}
        </button>
      )}

      <fieldset className="option-group presets">
        <legend>Rules</legend>
        {RULE_PRESETS.map((p) => (
          <label key={p.id} className={`option ${preset === p.id ? 'selected' : ''}`}>
            <input
              type="radio"
              name="preset"
              checked={preset === p.id}
              // Keep the European "original bets only" choice when switching to European.
              onChange={() =>
                onChange({
                  ...p.rules,
                  numDecks: p.rules.numDecks as Settings['numDecks'],
                  originalBetsOnly: p.id === 'european' && settings.originalBetsOnly,
                })
              }
            />
            {p.name}
          </label>
        ))}
        <label className={`option ${preset === 'custom' ? 'selected' : ''}`}>
          <input type="radio" name="preset" checked={preset === 'custom'} disabled={preset !== 'custom'} onChange={() => {}} />
          Custom
        </label>
      </fieldset>
      <p className="settings-hint">
        {summary ? `${summary}.` : 'Your own mix of rules.'} Change any rule below to make it Custom.
      </p>

      <Choice
        legend="Dealer on soft 17"
        name="soft17"
        value={settings.dealerHitsSoft17}
        options={[
          { value: false, label: 'Stands (S17)' },
          { value: true, label: 'Hits (H17)' },
        ]}
        onPick={(v) => onChange({ dealerHitsSoft17: v })}
      />
      <Choice
        legend="Blackjack pays"
        name="payout"
        value={settings.blackjackPayout}
        options={[
          { value: 1.5, label: '3 to 2' },
          { value: 1.2, label: '6 to 5' },
        ]}
        onPick={(v) => onChange({ blackjackPayout: v })}
      />
      <Choice
        legend="Double down on"
        name="double-on"
        value={settings.doubleOn}
        options={[
          { value: 'any', label: 'Any two cards' },
          { value: '9-11', label: '9–11 only' },
          { value: '10-11', label: '10–11 only' },
        ]}
        onPick={(v) => onChange({ doubleOn: v })}
      />
      <Choice
        legend="Double after split"
        name="das"
        value={settings.doubleAfterSplit}
        options={[
          { value: true, label: 'Allowed' },
          { value: false, label: 'Not allowed' },
        ]}
        onPick={(v) => onChange({ doubleAfterSplit: v })}
      />
      <Choice
        legend="Dealer’s second card"
        name="hole-card"
        value={settings.holeCard}
        options={[
          { value: 'peek', label: 'Hole card, dealer peeks (US)' },
          { value: 'none', label: 'No hole card (European)' },
        ]}
        onPick={(v) => onChange({ holeCard: v })}
      />
      {settings.holeCard === 'none' && (
        <>
          <Choice
            legend="If the dealer gets blackjack"
            name="obo"
            value={settings.originalBetsOnly}
            options={[
              { value: false, label: 'Lose all bets' },
              { value: true, label: 'Original bets only' },
            ]}
            onPick={(v) => onChange({ originalBetsOnly: v })}
          />
          <p className="settings-hint">
            With no hole card the dealer’s second card comes after you play, so a dealer blackjack can also take the
            chips you added by doubling or splitting — unless only original bets are lost.
          </p>
        </>
      )}
      <Choice
        legend="Surrender"
        name="surrender"
        value={settings.surrender}
        options={[
          { value: 'none', label: 'Off' },
          { value: 'late', label: 'Late surrender' },
        ]}
        onPick={(v) => onChange({ surrender: v })}
      />
      <p className="settings-hint">
        Late surrender: on your first two cards you can give up the hand and get half your bet back (shortcut R).
      </p>
    </section>
  );
}
