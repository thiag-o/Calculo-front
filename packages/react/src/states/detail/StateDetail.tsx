import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useInRouterContext } from 'react-router';
import { Button, Card, Loading, Notice, Skeleton, Text } from '../../design-system';
import { isFinalError, readErrorMessage, shapeAndTypeText, stateKey, useStateDetail, type State, type StatementLine } from '../api';
import { CascadeSimulationView } from '../cascade';
import { Statement } from '../statement';
import { cascadeAdjustReason } from './actions';
import { CASCADE_PARAM, KEY_PARAM, keyOfState, useRouterAddress, type StateAddress } from './address';
import { CurrentValue } from './CurrentValue';
import { InitialValue } from './InitialValue';
import { StateValues } from './StateValues';
import './state-detail.css';

/** How long the line of an adjustment stays highlighted in the statement (ms). */
export const HIGHLIGHT_MS = 8000;

export interface StateDetailProps {
  stateId: string;
  /** Opens the Overview of the workflow that uses the state ("usado por …"). Without it, the name is plain text. */
  onOpenWorkflow?: (id: string) => void;
  /** Opens the panel of an execution (the origin "Execução 3f2a1c" of the statement). Without it, plain text. */
  onOpenExecution?: (id: string) => void;
  /**
   * The cascade simulation on screen (`/states/:id/cascades/:cascadeId`, E9-29): with it, the screen of the simulation takes
   * the place of the screen of the state. Kept by the module in the route, with `onOpenCascade` and `onCloseCascade`.
   * Without the callbacks, the screen keeps the open simulation by itself.
   */
  cascadeId?: string;
  /** Opens a simulation: the one the dialog **Simular cascata** (or **Simular de novo**) started. */
  onOpenCascade?: (cascadeId: string) => void;
  /** Leaves the simulation, back to the screen of the state (also after the adjustment it proposed). */
  onCloseCascade?: () => void;
}

/** "Global · Decimal, 2 casas · usado por Campanha de referência — orçamento", with the workflow as a link. */
function Subtitle({ state, onOpenWorkflow }: { state: State; onOpenWorkflow?: (id: string) => void }) {
  const workflow = state.workflow;
  return (
    <Text as="p" variant="label-14" emphasis="secondary" className="fc-state-subtitle">
      {shapeAndTypeText(state)}
      {workflow ? (
        <>
          {' · usado por '}
          {onOpenWorkflow ? (
            <button type="button" className="fc-state-link" onClick={() => onOpenWorkflow(workflow.id)}>
              {workflow.name}
            </button>
          ) : (
            workflow.name
          )}
        </>
      ) : null}
    </Text>
  );
}

/**
 * When the lock is released, the execution has just written the statement and the new value: the values and the statement
 * on screen are fetched again (the state itself already came with the release).
 */
function useRefreshAfterLock(state: State | undefined) {
  const queryClient = useQueryClient();
  const wasLocked = useRef(false);
  const locked = Boolean(state?.lock);
  const id = state?.id;
  useEffect(() => {
    if (wasLocked.current && !locked && id) {
      void queryClient.invalidateQueries({
        queryKey: stateKey(id),
        predicate: (query) => query.queryKey.length > 2,
      });
    }
    wasLocked.current = locked;
  }, [id, locked, queryClient]);
}

interface StateDetailScreenProps extends StateDetailProps {
  /** What the module address asks to open (`?cascade=<id>`, E11-24); the simulation of the route comes by `cascadeId`. */
  address?: StateAddress;
  /** Takes a parameter (`cascade` or `key`) out of the address, with `replace`. */
  onClearAddress?: (param: string) => void;
  /** The address has a `key` parameter: it is read once, when the screen opens, and then taken out. */
  keyInAddress?: boolean;
}

/**
 * The screen of a state (E9-27; design §15): the name, the shape, the type and the workflow that uses it; the boxes **Valor
 * atual** (with **Ajustar valor** and **Simular cascata**) and **Valor inicial**; in the per-key state, **Valores por chave**;
 * and the **Extrato**. Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`. Inside the router of the module, the address
 * `/states/:id?cascade=<id>` opens the simulation that a reprocessing of an execution started (E11-24).
 */
export function StateDetail(props: StateDetailProps) {
  // Whether there is a router never changes while the screen lives, so the hook of the address is always or never called.
  return useInRouterContext() ? <RoutedStateDetail {...props} /> : <StateDetailScreen {...props} />;
}

function RoutedStateDetail(props: StateDetailProps) {
  const { address, keyInAddress, clearParam } = useRouterAddress();
  return <StateDetailScreen {...props} address={address} keyInAddress={keyInAddress} onClearAddress={clearParam} />;
}

function StateDetailScreen({
  stateId,
  onOpenWorkflow,
  onOpenExecution,
  cascadeId,
  onOpenCascade,
  onCloseCascade,
  address,
  keyInAddress = false,
  onClearAddress,
}: StateDetailScreenProps) {
  const titleId = useId();
  const detail = useStateDetail(stateId);
  const state = detail.data;
  useRefreshAfterLock(state);
  // The line of the last adjustment: the statement highlights it (E9-28), for a while, and only in the state it was written in.
  const [adjusted, setAdjusted] = useState<{ stateId: string; lineId: string } | undefined>(undefined);
  const onAdjusted = (line: StatementLine) => setAdjusted({ stateId, lineId: line.id });
  const adjustedLineId = adjusted?.stateId === stateId ? adjusted.lineId : undefined;
  useEffect(() => {
    if (!adjusted) return undefined;
    const timer = setTimeout(() => setAdjusted(undefined), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [adjusted]);
  // The simulation open on screen when the module does not keep it in the route.
  const [ownCascadeId, setOwnCascadeId] = useState<string | undefined>(undefined);
  const openCascadeId = cascadeId ?? ownCascadeId ?? address?.cascadeId;
  const openCascade = (id: string) => {
    if (onOpenCascade) return onOpenCascade(id);
    // No route keeps the simulation: the screen opens it itself.
    setOwnCascadeId(id);
  };
  // The `?key=` is read once: the dialog opens with it (or the key is ignored: no permission, no value, a key the state does not
  // have) and it leaves the address at once, with `replace`, so the Back of the browser, from the simulation, comes back to the
  // state and does not open the dialog again. The key is kept here for the dialog, which may be open after it left.
  const [addressKey, setAddressKey] = useState(address?.key);
  // A `?key=` that arrives with the screen already open (another link to this state) is a new key: it opens the dialog again.
  // The address of the screen leaves it right after (below), so what comes back with a key is always a new one.
  const addressKeyText = address?.key ? JSON.stringify(address.key) : undefined;
  const [seenKeyText, setSeenKeyText] = useState(addressKeyText);
  if (addressKeyText !== seenKeyText) {
    setSeenKeyText(addressKeyText);
    if (address?.key) setAddressKey(address.key);
  }
  const stateLoaded = state !== undefined;
  useEffect(() => {
    if (stateLoaded && keyInAddress) onClearAddress?.(KEY_PARAM);
  }, [stateLoaded, keyInAddress, onClearAddress]);
  // The key is kept until the box of the value has read it (it takes it when it mounts, in the same commit): with the screen of a
  // simulation open there is no box, so the key waits there and the dialog opens with it when the person is back at the state.
  const boxShown = stateLoaded && !openCascadeId;
  useEffect(() => {
    if (boxShown && addressKey !== undefined) setAddressKey(undefined);
  }, [boxShown, addressKey]);
  // Leaving the simulation, by "Voltar para o estado" or by the host (the route changed), unmounts its screen with the focus on
  // it: the title of the state takes the focus back. Watching the simulation go from open to closed leaves no flag to get stuck.
  const section = useRef<HTMLElement>(null);
  const closeCascade = () => {
    if (onCloseCascade) return onCloseCascade();
    setOwnCascadeId(undefined);
    onClearAddress?.(CASCADE_PARAM);
  };
  const cascadeWasOpen = useRef(false);
  useEffect(() => {
    if (openCascadeId) {
      cascadeWasOpen.current = true;
      return;
    }
    if (!cascadeWasOpen.current || !state) return;
    cascadeWasOpen.current = false;
    section.current?.querySelector<HTMLElement>('h1')?.focus();
  }, [openCascadeId, state]);
  const now = new Date();

  if (detail.isPending) {
    return (
      <Loading label="Carregando o estado" className="fc-state">
        <div className="fc-state-loading">
          <Skeleton width={240} />
          <Skeleton width={360} />
          <div className="fc-state-boxes">
            <Card className="fc-state-box">
              <Skeleton width="40%" />
              <Skeleton width="60%" />
            </Card>
            <Card className="fc-state-box">
              <Skeleton width="40%" />
              <Skeleton width="80%" />
            </Card>
          </div>
        </div>
      </Loading>
    );
  }

  if (!state) {
    return (
      <Notice
        type="error"
        title="Não foi possível abrir o estado"
        actions={
          isFinalError(detail.error) ? undefined : (
            <Button size="small" loading={detail.isFetching} onClick={() => void detail.refetch()}>
              Tentar de novo
            </Button>
          )
        }
      >
        {readErrorMessage(detail.error)}
      </Notice>
    );
  }

  if (openCascadeId) {
    return (
      <div className="fc-state-cascade">
        <Button variant="ghost" size="small" className="fc-state-cascade-back" onClick={closeCascade}>
          Voltar para o estado
        </Button>
        <CascadeSimulationView
          key={openCascadeId}
          state={state}
          cascadeId={openCascadeId}
          adjustDisabledReason={cascadeAdjustReason(state)}
          onAdjusted={(line) => {
            // After the adjustment the simulation proposed, the screen of the state shows it, with the new line highlighted.
            onAdjusted(line);
            closeCascade();
          }}
          onOpenCascade={openCascade}
        />
      </div>
    );
  }

  return (
    <section className="fc-state" aria-labelledby={titleId} ref={section}>
      <header className="fc-state-top">
        <Text as="h1" variant="heading-24" id={titleId} tabIndex={-1}>
          {state.name}
        </Text>
        <Subtitle state={state} onOpenWorkflow={onOpenWorkflow} />
        {state.description ? (
          <Text as="p" variant="label-14" emphasis="secondary" className="fc-state-description">
            {state.description}
          </Text>
        ) : null}
      </header>

      {detail.isError ? (
        <Notice
          type="error"
          title="Não foi possível atualizar o estado"
          actions={
            <Button size="small" loading={detail.isFetching} onClick={() => void detail.refetch()}>
              Tentar de novo
            </Button>
          }
        >
          {readErrorMessage(detail.error)}
        </Notice>
      ) : null}

      <div className="fc-state-boxes">
        <CurrentValue
          state={state}
          now={now}
          onAdjusted={onAdjusted}
          onOpenCascade={openCascade}
          initialKey={keyOfState(addressKey, state.key)}
        />
        <InitialValue state={state} />
      </div>

      {state.key.length > 0 ? <StateValues state={state} now={now} onAdjusted={onAdjusted} /> : null}

      <Statement state={state} onOpenExecution={onOpenExecution} highlightedLineId={adjustedLineId} />
    </section>
  );
}
