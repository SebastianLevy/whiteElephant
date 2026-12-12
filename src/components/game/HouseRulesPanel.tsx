import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  canChainForever,
  describeRules,
  detectPreset,
  maxTimesRobbedHelp,
  normalizeText,
  PRESET_ORDER,
  PRICE_LIMIT_MAX,
  RULE_NUMBER_MAX,
  RULE_NUMBER_MIN,
  RULE_PRESETS,
  THEME_MAX,
  type PresetId,
  type Rules,
} from '../../engine';
import { COPY, plural, stealLimitExample } from '../../lib/copy';
import { Disclosure } from '../common/Disclosure';
import { Icon } from '../common/Icon';
import { Segmented } from '../common/Segmented';
import { Stepper } from '../common/Stepper';
import { Toggle } from '../common/Toggle';
import type { HouseRulesPanelProps, SegmentedOption } from '../contracts';
import styles from './HouseRulesPanel.module.css';

const PRICE_PRESETS = ['$20', '$30', '$50'] as const;
type PriceChoice = 'none' | (typeof PRICE_PRESETS)[number] | 'custom';

const PRICE_OPTIONS: SegmentedOption<PriceChoice>[] = [
  { value: 'none', label: 'None' },
  ...PRICE_PRESETS.map((p) => ({ value: p, label: p })),
  { value: 'custom', label: 'Other' },
];

const STEAL_BACK_OPTIONS: SegmentedOption<Rules['stealBack']>[] = [
  { value: 'turn', label: 'This turn' },
  { value: 'immediate', label: 'Right away only' },
  { value: 'off', label: 'Allowed' },
];

const FINAL_ROUND_OPTIONS: SegmentedOption<Rules['finalRound']>[] = [
  { value: 'singleSwap', label: 'One swap' },
  { value: 'chain', label: 'Swap chain' },
  { value: 'off', label: 'None' },
];

function turnCapHelp(n: number | null): string {
  return n === null
    ? 'A steal chain runs until someone opens a gift.'
    : `After ${plural(n, 'steal')} in a turn, whoever is up has to open a gift.`;
}

/**
 * Final-round help, worded by turns (§2.1 step 5): the final round starts after the last player's
 * turn, not when every gift is open (spare gifts can stay wrapped, §E3). Frozen gifts (unless the
 * rule is off) and off-limits players are excluded (§2.4).
 */
export function finalRoundHelp(r: Rules['finalRound'], first: string, respectsFreeze: boolean = true): string {
  const except = respectsFreeze ? ' (not frozen gifts or off-limits players)' : ' (not off-limits players)';
  switch (r) {
    case 'singleSwap':
      return `After everyone's had a turn, ${first} gets one swap${except}.`;
    case 'chain':
      return `After everyone's had a turn, ${first} swaps, then whoever lost a gift swaps, and so on${except}.`;
    case 'off':
      return "The game ends after the last person's turn.";
  }
}

/**
 * House rules (§5.3 item 3, §2.2). A collapsed Disclosure summarised by describeRules; inside, preset
 * radio cards (plus "Custom" when nothing matches), every game rule with live wording, and price /
 * theme / own-gift extras. Used by Setup and by SettingsSheet. Text fields commit on blur or Enter.
 *
 * Mid-game the panel notes "Changes apply from now on."; in the final round the final-turn style is
 * locked; once the game is done everything is read-only (the engine rejects SET_RULES in done).
 */
export function HouseRulesPanel({ rules, phase, firstPlayerName, onChange }: HouseRulesPanelProps) {
  const presetName = useId();
  const finalLabelId = useId();
  const priceLabelId = useId();

  const locked = phase === 'done';
  const midGame = phase === 'playing' || phase === 'final';
  const finalLocked = locked || phase === 'final';
  const preset = detectPreset(rules);
  const bullets = describeRules(rules, firstPlayerName).join(' · ');
  const first = firstPlayerName || 'the first player';
  const stealBackCovered = rules.oncePerGiftPerTurn;

  const choosePreset = (id: PresetId) => {
    if (locked) return;
    onChange({ ...RULE_PRESETS[id].rules });
  };

  return (
    <Disclosure
      summary={
        <span className={styles.summary}>
          <span className={styles.summaryPreset}>{preset === 'custom' ? 'Custom rules' : RULE_PRESETS[preset].label}</span>
          <span className={styles.summaryRules}>{bullets}</span>
        </span>
      }
    >
      <div className={styles.panel}>
        {midGame ? (
          <p className={styles.note} data-tone="info">
            <Icon name="clock" size={18} />
            {COPY.changesApplyFromNow}
          </p>
        ) : null}
        {locked ? (
          <p className={styles.note} data-tone="info">
            <Icon name="lock" size={18} />
            The game is over, so the house rules are set.
          </p>
        ) : null}

        <fieldset className={styles.presets} disabled={locked}>
          <legend className={styles.groupTitle}>Style of play</legend>
          <div className={styles.presetList}>
            {PRESET_ORDER.map((id) => {
              const p = RULE_PRESETS[id];
              const labelId = `${presetName}-${id}-label`;
              const blurbId = `${presetName}-${id}-blurb`;
              // In the final round a preset that changes the final turn would be rejected.
              const unavailable = finalLocked && p.rules.finalRound !== rules.finalRound;
              return (
                <label
                  key={id}
                  className={styles.presetCard}
                  data-checked={preset === id || undefined}
                  data-disabled={unavailable || locked || undefined}
                >
                  <input
                    className={styles.presetInput}
                    type="radio"
                    name={presetName}
                    value={id}
                    checked={preset === id}
                    disabled={unavailable}
                    aria-labelledby={labelId}
                    aria-describedby={blurbId}
                    onChange={() => choosePreset(id)}
                  />
                  <span className={styles.presetText}>
                    <span id={labelId} className={styles.presetLabel}>
                      {p.label}
                    </span>
                    <span id={blurbId} className={styles.presetBlurb}>
                      {p.blurb}
                    </span>
                  </span>
                  <span className={styles.presetMark} aria-hidden="true">
                    <Icon name="check" size={18} />
                  </span>
                </label>
              );
            })}
            {preset === 'custom' ? (
              <label className={styles.presetCard} data-checked="">
                <input
                  className={styles.presetInput}
                  type="radio"
                  name={presetName}
                  value="custom"
                  checked
                  readOnly
                  aria-labelledby={`${presetName}-custom-label`}
                  aria-describedby={`${presetName}-custom-blurb`}
                />
                <span className={styles.presetText}>
                  <span id={`${presetName}-custom-label`} className={styles.presetLabel}>
                    Custom
                  </span>
                  <span id={`${presetName}-custom-blurb`} className={styles.presetBlurb}>
                    Your own mix of the settings below.
                  </span>
                </span>
                <span className={styles.presetMark} aria-hidden="true">
                  <Icon name="check" size={18} />
                </span>
              </label>
            ) : null}
          </div>
        </fieldset>

        <section className={styles.group} aria-labelledby={`${presetName}-steal`}>
          <h3 id={`${presetName}-steal`} className={styles.groupTitle}>
            Stealing
          </h3>

          <div className={styles.field}>
            <Stepper
              label="Freeze after"
              value={rules.stealLimit}
              min={RULE_NUMBER_MIN}
              max={RULE_NUMBER_MAX}
              unlimitedLabel="Never"
              disabled={locked}
              onChange={(v) => onChange({ stealLimit: v })}
            />
            <p className={styles.example}>{stealLimitExample(rules.stealLimit)}</p>
          </div>

          <Toggle
            label="Each gift can be stolen only once per turn"
            checked={rules.oncePerGiftPerTurn}
            disabled={locked}
            onChange={(v) => onChange({ oncePerGiftPerTurn: v })}
          />

          <div className={styles.field}>
            {/* Visible label; the radiogroup carries the same name for assistive tech. */}
            <p className={styles.fieldLabel} aria-hidden="true" data-disabled={stealBackCovered || locked || undefined}>
              No stealing back
            </p>
            <Segmented
              label="No stealing back"
              options={STEAL_BACK_OPTIONS}
              value={rules.stealBack}
              disabled={stealBackCovered || locked}
              onChange={(v) => onChange({ stealBack: v })}
            />
            {stealBackCovered ? (
              <p className={styles.help}>
                {COPY.stealBackCovered}
              </p>
            ) : (
              <p className={styles.help}>
                {rules.stealBack === 'turn'
                  ? "Nobody can take back a gift that was taken from them this turn."
                  : rules.stealBack === 'immediate'
                    ? "Nobody can take back a gift straight after it's taken from them."
                    : 'Anyone can take back a gift that was just taken from them.'}
              </p>
            )}
          </div>

          <div className={styles.field}>
            <Stepper
              label="End the chain after"
              value={rules.maxStealsPerTurn}
              min={RULE_NUMBER_MIN}
              max={RULE_NUMBER_MAX}
              unlimitedLabel="No limit"
              disabled={locked}
              onChange={(v) => onChange({ maxStealsPerTurn: v })}
            />
            <p className={styles.help}>{turnCapHelp(rules.maxStealsPerTurn)}</p>
          </div>

          <div className={styles.field}>
            <Stepper
              label="Safe after losing"
              value={rules.maxTimesRobbed}
              min={RULE_NUMBER_MIN}
              max={RULE_NUMBER_MAX}
              unlimitedLabel="No limit"
              disabled={locked}
              onChange={(v) => onChange({ maxTimesRobbed: v })}
            />
            <p className={styles.help}>{maxTimesRobbedHelp(rules.maxTimesRobbed, rules.finalRound)}</p>
          </div>

          {canChainForever(rules) ? (
            <p className={styles.note} data-tone="warn">
              <Icon name="ember" size={18} />
              {COPY.chainForever}
            </p>
          ) : null}
        </section>

        <section className={styles.group} aria-labelledby={finalLabelId}>
          <h3 id={finalLabelId} className={styles.groupTitle}>
            {`${firstPlayerName ? `${firstPlayerName}'s` : "First player's"} final turn`}
          </h3>
          <div className={styles.field}>
            <Segmented
              label="First player's final turn"
              options={FINAL_ROUND_OPTIONS}
              value={rules.finalRound}
              disabled={finalLocked}
              onChange={(v) => onChange({ finalRound: v })}
            />
            {phase === 'final' ? (
              <p className={styles.help}>
                {`${COPY.finalRoundLocked}.`}
              </p>
            ) : (
              <p className={styles.help}>{finalRoundHelp(rules.finalRound, first, rules.finalRespectsFreeze)}</p>
            )}
          </div>
          <Toggle
            label="Frozen gifts stay frozen in the final turn"
            checked={rules.finalRespectsFreeze}
            disabled={locked}
            onChange={(v) => onChange({ finalRespectsFreeze: v })}
          />
        </section>

        <section className={styles.group} aria-labelledby={priceLabelId}>
          <h3 id={priceLabelId} className={styles.groupTitle}>
            Price and theme
          </h3>
          <PriceField value={rules.priceLimit} disabled={locked} onCommit={(v) => onChange({ priceLimit: v })} />
          <TextField
            label="Gift theme (optional)"
            value={rules.theme}
            max={THEME_MAX}
            placeholder="Something cozy"
            disabled={locked}
            onCommit={(v) => onChange({ theme: v })}
          />
          <Toggle
            label="Gently flag someone's own gift"
            description="Only when we know who brought it. It never blocks a move."
            checked={rules.ownGift === 'warn'}
            disabled={locked}
            onChange={(v) => onChange({ ownGift: v ? 'warn' : 'allow' })}
          />
        </section>
      </div>
    </Disclosure>
  );
}

function priceChoice(value: string): PriceChoice {
  if (value === '') return 'none';
  return (PRICE_PRESETS as readonly string[]).includes(value) ? (value as PriceChoice) : 'custom';
}

function PriceField({ value, disabled, onCommit }: { value: string; disabled: boolean; onCommit: (v: string) => void }) {
  // "Other" can be chosen before anything is typed, so remember it locally.
  const [customOpen, setCustomOpen] = useState(false);
  const [synced, setSynced] = useState(value);
  const stored = priceChoice(value);
  if (value !== synced) {
    // An outside change (preset chip, undo, another window) decides the chip again.
    setSynced(value);
    if (stored !== 'custom') setCustomOpen(false);
  }
  const choice: PriceChoice = customOpen ? 'custom' : stored;

  const choose = (c: PriceChoice) => {
    if (c === 'custom') {
      setCustomOpen(true);
      return;
    }
    setCustomOpen(false);
    const next = c === 'none' ? '' : c;
    if (next !== value) onCommit(next);
  };

  return (
    <div className={styles.field}>
      <p className={styles.fieldLabel} aria-hidden="true">
        Price limit
      </p>
      <Segmented label="Price limit" options={PRICE_OPTIONS} value={choice} disabled={disabled} onChange={choose} />
      {choice === 'custom' ? (
        <TextField
          label="Custom price limit"
          value={stored === 'custom' ? value : ''}
          max={PRICE_LIMIT_MAX}
          placeholder="$25, or about 20 euros"
          disabled={disabled}
          autoFocusOnMount={customOpen}
          onCommit={(v) => {
            if (v === '') setCustomOpen(false);
            onCommit(v);
          }}
        />
      ) : null}
    </div>
  );
}

/** Text input that keeps a local draft and commits (trimmed, truncated) on blur or Enter. */
function TextField({
  label,
  value,
  max,
  placeholder,
  disabled,
  autoFocusOnMount = false,
  onCommit,
}: {
  label: string;
  value: string;
  max: number;
  placeholder?: string;
  disabled: boolean;
  autoFocusOnMount?: boolean;
  onCommit: (v: string) => void;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  // Adopt outside changes (a preset, undo, another window) without clobbering a draft mid-edit.
  if (value !== synced) {
    setSynced(value);
    setDraft(value);
  }

  // Mounted by a tap on "Other": move straight into the field (once, on mount).
  const focusOnMount = useRef(autoFocusOnMount);
  useEffect(() => {
    if (focusOnMount.current) inputRef.current?.focus();
  }, []);

  const commit = () => {
    const next = normalizeText(draft, max);
    setDraft(next);
    if (next !== value) onCommit(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape' && draft !== value) {
      e.preventDefault();
      e.stopPropagation();
      setDraft(value);
    }
  };

  return (
    <div className={styles.textField}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={draft}
        maxLength={max}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        enterKeyHint="done"
        ref={inputRef}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
