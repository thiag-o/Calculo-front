import { useId, useRef, useState } from 'react';
import { Button, Card, Status, Text } from '../../design-system';
import { useSession } from '../../session';
import { relativeTime } from '../../workflows';
import { AdjustValueDialog, type AdjustTarget } from '../adjustment';
import { hasValue, keysCountText, scalarText, versionText, type State, type StateKey, type StatementLine } from '../api';
import { CascadeDialog } from '../cascade';
import { adjustReason, canAdjust, canSimulateCascade, cascadeReason } from './actions';

/**
 * The box **Valor atual** of the state (E9-27): the value in large mono with "versão 49 · atualizado há 2 h" (global) or the
 * count of keys (per key), "● Aplicando" while an execution holds the lock, and the actions **Ajustar valor** (main, only in
 * the global state: per key it is on each row, and it opens the modal of `adjustment/`) and **Simular cascata** (secondary, it
 * opens the dialog of `cascade/`; the simulation the API accepts opens on its screen), each shown only with its permission.
 */
export function CurrentValue({
  state,
  now,
  onAdjusted,
  onOpenCascade,
  initialKey,
}: {
  state: State;
  now: Date;
  onAdjusted?: (line: StatementLine) => void;
  /** Opens the screen of a simulation the dialog started. */
  onOpenCascade?: (cascadeId: string) => void;
  /**
   * The key of the address (`?key=`), read once: the dialog **Simular cascata** opens at once with it filled in, nothing is sent.
   * It opens only if the person can simulate and the state has a value (the same rules as the button). A new key (another
   * object) is read again, once more; the end of one (`undefined`) is not a decision.
   */
  initialKey?: StateKey;
}) {
  const titleId = useId();
  const adjustButton = useRef<HTMLButtonElement>(null);
  const cascadeButton = useRef<HTMLButtonElement>(null);
  const [adjusting, setAdjusting] = useState<AdjustTarget | null>(null);
  const session = useSession();
  const global = state.key.length === 0;
  const showAdjust = global && canAdjust(session.hasPermission);
  const showCascade = canSimulateCascade(session.hasPermission);
  const [simulating, setSimulating] = useState(false);
  // The key of the address is for the first opening only: a dialog opened later by the button starts empty.
  const [prefill, setPrefill] = useState<StateKey | undefined>(undefined);
  // The key of the address waits for the session (the permission is not known before: not while it loads, nor after a failed first
  // load, which a later read may fix), is decided once and is never kept: the dialog follows the rules of the button at that
  // moment, and without the permission or without a value (the reason is on the button) the key is dropped, so a permission or a
  // value that comes afterwards does not open the dialog by itself nor fill the one of the button.
  const [undecided, setUndecided] = useState(initialKey);
  const [handedKey, setHandedKey] = useState(initialKey);
  if (initialKey !== handedKey) {
    setHandedKey(initialKey);
    if (initialKey !== undefined) setUndecided(initialKey);
  }
  if (undecided !== undefined && session.data !== undefined) {
    setUndecided(undefined);
    if (showCascade && cascadeReason(state) === undefined) {
      setPrefill(undecided);
      setSimulating(true);
    }
  }

  let value;
  if (!hasValue(state)) {
    value = (
      <Text as="p" variant="label-14" emphasis="secondary" className="fc-state-no-value">
        Ainda sem valor
      </Text>
    );
  } else if (global && state.current) {
    value = (
      <>
        <p className="fc-state-value">{scalarText(state.current.value, state.value_type)}</p>
        <Text as="p" variant="label-13" emphasis="secondary">
          {`${versionText(state.current.version)} · atualizado ${relativeTime(state.current.updated_at, now)}`}
        </Text>
      </>
    );
  } else {
    value = <p className="fc-state-value fc-state-value-count">{keysCountText(state.keys_count ?? 0)}</p>;
  }

  return (
    <Card as="section" className="fc-state-box" aria-labelledby={titleId}>
      <div className="fc-state-box-head">
        <Text as="h2" variant="heading-16" id={titleId}>
          Valor atual
        </Text>
        {state.lock ? (
          <Status tone="amber" pulsing>
            Aplicando
          </Status>
        ) : null}
      </div>
      {value}
      {showAdjust || showCascade ? (
        <div className="fc-state-actions">
          {showAdjust ? (
            <Button
              ref={adjustButton}
              variant="primary"
              disabledReason={adjustReason(state)}
              showReason="beside"
              onClick={() => {
                // The value and the version of this moment: the adjustment says it expects them (`expected_version`).
                if (state.current) setAdjusting({ key: null, value: state.current.value, version: state.current.version });
              }}
            >
              Ajustar valor
            </Button>
          ) : null}
          {showCascade ? (
            <Button ref={cascadeButton} disabledReason={cascadeReason(state)} showReason="beside" onClick={() => setSimulating(true)}>
              Simular cascata
            </Button>
          ) : null}
        </div>
      ) : null}
      {showAdjust ? (
        <AdjustValueDialog
          state={state}
          target={adjusting}
          onClose={() => setAdjusting(null)}
          onAdjusted={onAdjusted}
          focusOnClose={adjustButton}
        />
      ) : null}
      {showCascade ? (
        <CascadeDialog
          state={state}
          open={simulating}
          initialKey={prefill}
          onClose={() => {
            setSimulating(false);
            setPrefill(undefined);
          }}
          onSimulated={(simulation) => onOpenCascade?.(simulation.id)}
          focusOnClose={cascadeButton}
        />
      ) : null}
    </Card>
  );
}
