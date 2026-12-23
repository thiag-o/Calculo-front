import { useQueryClient } from '@tanstack/react-query';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { ApiError, type Schemas } from '../../api';
import { Button, Dialog, DialogClose, Loading, Notice, Skeleton, Text, type DialogProps } from '../../design-system';
import { isSameSessionData } from '../../session';
import type { Execution } from '../api';
import {
  ParameterForm,
  parameterErrorsFrom,
  readParameters,
  scheduleFormValues,
  useParameterForm,
  type ParameterValue,
  type WorkflowParameter,
} from '../parameter-form';
import { ExecutionPlanSection, blockedReason, useExecutionPlan } from '../plan';
import {
  DRAFT_CHANGED_CODES,
  SENDING_REASON,
  SIMULATION_NOTE,
  draftTitle,
  problemCount,
  problemsReason,
  readErrorMessage,
  simulationErrorMessage,
  swapText,
  versionTitle,
} from './messages';
import { useSimulateWorkflow, useSimulationDraft, useSimulationVersion } from './queries';
import './simulation.css';

const NO_PARAMETERS: readonly WorkflowParameter[] = [];
const NO_SWAPS: readonly ComponentSwap[] = [];

/**
 * The version of a component instance swapped only in this simulation (E12-28), without saving the draft: the impact of a
 * new version. `name` is the block's, as it reads in the line "Pontuação: v1 → v2 só nesta simulação"; `from` is `null` for an
 * instance with no version yet.
 */
export interface ComponentSwap {
  nodeId: string;
  name: string;
  from: number | null;
  to: number;
}

/**
 * What is simulated: the saved draft (read when the dialog opens), with the component versions swapped for this
 * simulation only, or a version of the workflow (the contract accepts the swaps only with the draft's `revision`).
 */
export type SimulationTarget = { kind: 'draft'; componentSwaps?: readonly ComponentSwap[] } | { kind: 'version'; number: number };

export interface SimulationDialogProps {
  workflowId: string;
  target: SimulationTarget;
  /** Called on close without simulating (Cancelar, Esc or "Fechar"). Never while the simulation is sent. */
  onClose: () => void;
  /** Called with the new simulation (`pending`): the caller closes the dialog and opens the execution panel. */
  onSimulated: (execution: Execution) => void;
  /** Who gets focus on close (the button that opened the dialog). */
  focusOnClose?: DialogProps['focusOnClose'];
  /**
   * The values the form starts with, by parameter name (E13-47: the parameters of the run that lacked a result). Read only when
   * the dialog opens and the source is read: a parameter the source does not declare is ignored, and later changes of this
   * prop do not touch what is typed.
   */
  initialParameters?: Readonly<Record<string, ParameterValue>>;
}

/** What the dialog runs, as the two kinds of target give it. */
interface Source {
  pending: boolean;
  /** The source could not be read: the note and "Tentar de novo". */
  readError: { title: string; message: string } | null;
  retrying: boolean;
  retry: () => void;
  parameters: readonly WorkflowParameter[];
  /** Problems of the saved draft (a version never has them). */
  problems: number;
  /** The body without the parameters: `{revision}` (with `component_versions` when swaps were asked) or `{version}`; null while unread. */
  body: { revision: number; component_versions?: Schemas['ComponentVersionOverride'][] } | { version: number } | null;
  /** The swaps shown in the line "v1 → v2 só nesta simulação" (draft only). */
  swaps: readonly ComponentSwap[];
  /** "Rascunho · revisão 31" or "Versão 2"; null while unread. */
  title: string | null;
  loadingLabel: string;
  pendingReason: string;
  unreadTitle: string;
  /** A `409` said the saved draft changed: it is read again. */
  onStale: () => void;
}

/**
 * **Simular** without a file (E11-16): simulates the whole batch against what was delivered, on the **saved** draft
 * ("Rascunho · revisão 31", read at every opening) or on a version ("Versão 2"), with the parameters form of this vertical
 * and the note "Nada é entregue e o estado não muda.". **Simular** sends `{revision, parameters}` or `{version, parameters}`;
 * a `422` of a parameter goes to its field and the `409` (`draft_conflict`, `draft_has_problems`, `version_returned`) show the
 * text of the API. While the saved draft has problems the button is disabled with the reason. Locked while the simulation
 * is sent (ADR 0064). Mount it only while open; needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function SimulationDialog(props: SimulationDialogProps) {
  return props.target.kind === 'draft' ? (
    <DraftSimulation {...props} />
  ) : (
    <VersionSimulation {...props} number={props.target.number} />
  );
}

function DraftSimulation(props: SimulationDialogProps) {
  const query = useSimulationDraft(props.workflowId);
  const draft = query.data;
  const swaps = props.target.kind === 'draft' ? (props.target.componentSwaps ?? NO_SWAPS) : NO_SWAPS;
  return (
    <SimulationView
      {...props}
      source={{
        pending: query.isPending,
        readError: !query.isPending && !draft ? { title: 'Não foi possível ler o rascunho salvo', message: readErrorMessage(query.error) } : null,
        retrying: query.isFetching,
        retry: () => void query.refetch(),
        parameters: draft?.definition.parameters ?? NO_PARAMETERS,
        problems: draft?.problems.length ?? 0,
        body: draft
          ? {
              revision: draft.revision,
              ...(swaps.length > 0 ? { component_versions: swaps.map((swap) => ({ node_id: swap.nodeId, version: swap.to })) } : {}),
            }
          : null,
        swaps,
        title: draft ? draftTitle(draft.revision) : null,
        loadingLabel: 'Carregando o rascunho salvo',
        pendingReason: 'Aguarde a leitura do rascunho salvo',
        unreadTitle: 'Não foi possível ler o rascunho salvo',
        onStale: () => void query.refetch(),
      }}
    />
  );
}

function VersionSimulation(props: SimulationDialogProps & { number: number }) {
  const query = useSimulationVersion(props.workflowId, props.number);
  const definition = query.data;
  return (
    <SimulationView
      {...props}
      source={{
        pending: query.isPending,
        readError: !query.isPending && !definition ? { title: 'Não foi possível ler a versão', message: readErrorMessage(query.error) } : null,
        retrying: query.isFetching,
        retry: () => void query.refetch(),
        parameters: definition?.definition.parameters ?? NO_PARAMETERS,
        problems: 0,
        body: definition ? { version: props.number } : null,
        swaps: NO_SWAPS,
        title: versionTitle(props.number),
        loadingLabel: 'Carregando a versão',
        pendingReason: 'Aguarde a leitura da versão',
        unreadTitle: 'Não foi possível ler a versão',
        onStale: () => undefined,
      }}
    />
  );
}

function SimulationView({
  workflowId,
  onClose,
  onSimulated,
  focusOnClose,
  initialParameters,
  source,
}: SimulationDialogProps & { source: Source }) {
  const formId = useId();
  const queryClient = useQueryClient();
  const simulate = useSimulateWorkflow(workflowId);
  const sending = simulate.isPending;
  const form = useParameterForm(source.parameters, { workflowId });
  const { body: target, problems } = source;
  // `initialParameters` fill the form once, when the source is read (its declaration is what turns a value into a field).
  const [seeded, setSeeded] = useState(false);
  if (!seeded && target !== null) {
    setSeeded(true);
    if (initialParameters) {
      const fixed = Object.fromEntries(Object.entries(initialParameters).map(([name, value]) => [name, { kind: 'fixed' as const, value }]));
      form.formProps.onChange(scheduleFormValues(source.parameters, fixed));
    }
  }
  // The plan of the origins (E13-46): the draft has no `version`. While the saved draft has problems the server would refuse it.
  const typedValues = form.formProps.values;
  const plannedParameters = useMemo(() => {
    const reading = readParameters(source.parameters, typedValues);
    return reading.ok ? reading.parameters : null;
  }, [source.parameters, typedValues]);
  const plan = useExecutionPlan(workflowId, {
    mode: 'simulation',
    parameters: plannedParameters,
    ...(target !== null && 'version' in target ? { version: target.version } : {}),
    enabled: target !== null && problems === 0,
  });
  const planBlock = blockedReason(plan.items);
  // A parameter error is shown at its field; any other error, in the note.
  const failure = simulate.error && parameterErrorsFrom(simulate.error) === null ? simulationErrorMessage(simulate.error) : null;
  // The problems of the draft are told once: by the `409` note when it is the one on screen, otherwise by the warning.
  const problemsAlreadyTold = simulate.error instanceof ApiError && simulate.error.code === 'draft_has_problems';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || problems > 0 || sending || planBlock !== undefined) return;
    simulate.reset();
    const reading = form.read();
    if (!reading.ok) return;
    simulate.mutate(
      { ...target, parameters: reading.parameters },
      {
        // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) opens nothing (ADR 0015).
        onSuccess: (execution, _body, mark) => {
          if (isSameSessionData(queryClient, mark)) onSimulated(execution);
        },
        onError: (error, _body, mark) => {
          if (!isSameSessionData(queryClient, mark) || form.applyError(error)) return;
          // The saved draft is no longer the one on screen: read it again (new revision, parameters or problems).
          if (error instanceof ApiError && DRAFT_CHANGED_CODES.has(error.code)) source.onStale();
        },
      },
    );
  }

  let content;
  if (source.pending) {
    content = (
      <Loading label={source.loadingLabel}>
        <div className="fc-simulation-skeleton">
          <Skeleton width="80%" />
          <Skeleton width="40%" />
          <Skeleton width="100%" />
        </div>
      </Loading>
    );
  } else if (source.readError || !target) {
    content = (
      <Notice
        type="error"
        title={source.readError?.title ?? source.unreadTitle}
        actions={
          <Button size="small" loading={source.retrying} onClick={source.retry}>
            Tentar de novo
          </Button>
        }
      >
        {source.readError?.message}
      </Notice>
    );
  } else {
    content = (
      <form id={formId} className="fc-simulation-form" onSubmit={submit} noValidate>
        <Text as="p" variant="heading-14" className="fc-simulation-target">
          {source.title}
        </Text>
        {source.swaps.length > 0 ? (
          <ul className="fc-simulation-swaps" aria-label="Versões trocadas só nesta simulação">
            {source.swaps.map((swap) => (
              <li key={swap.nodeId}>{swapText(swap)}</li>
            ))}
          </ul>
        ) : null}
        {problems > 0 && !problemsAlreadyTold ? (
          <Notice type="warning" title={`O rascunho salvo tem ${problemCount(problems)}`}>
            Corrija-os no editor e salve antes de simular.
          </Notice>
        ) : null}
        <ParameterForm {...form.formProps} disabled={sending} />
        <ExecutionPlanSection plan={plan} />
        {failure ? (
          <Notice type="error" title={failure.title}>
            {failure.message}
          </Notice>
        ) : null}
      </form>
    );
  }

  return (
    <Dialog
      open
      focusOnClose={focusOnClose}
      onOpenChange={(open) => {
        // Locked while the simulation is sent: closing now would lose it and invite a second one (ADR 0064).
        if (!open && !sending) onClose();
      }}
      title="Simular"
      description={SIMULATION_NOTE}
      actions={
        <>
          <DialogClose>
            <Button disabledReason={sending ? SENDING_REASON : undefined}>Cancelar</Button>
          </DialogClose>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={sending}
            disabledReason={
              source.pending
                ? source.pendingReason
                : !target
                  ? source.unreadTitle
                  : problems > 0
                    ? problemsReason(problems)
                    : planBlock
            }
            showReason="beside"
          >
            Simular
          </Button>
        </>
      }
    >
      {content}
    </Dialog>
  );
}
