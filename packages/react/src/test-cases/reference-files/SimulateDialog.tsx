import { useId, useMemo, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../api';
import { Button, Dialog, DialogClose, Loading, Notice, Skeleton, Text, type DialogProps } from '../../design-system';
import {
  ExecutionPlanSection,
  ParameterForm,
  blockedReason,
  parameterErrorsFrom,
  readParameters,
  useExecutionPlan,
  useParameterForm,
  type WorkflowParameter,
} from '../../executions';
import { isSameSessionData } from '../../session';
import { recordCount } from './format';
import {
  draftErrorMessage,
  problemCount,
  problemsReason,
  revisionNote,
  simulateErrorMessage,
  versionDefinitionErrorMessage,
  versionNote,
} from './messages';
import { useSavedDraft, useSimulate, useVersionDefinition, type ReferenceFile, type Simulation } from './queries';

const NO_PARAMETERS: readonly WorkflowParameter[] = [];

/** The `409` that say the saved draft is no longer the one on screen (new revision or problems): it is read again. */
const DRAFT_CHANGED_CODES: ReadonlySet<string> = new Set(['draft_conflict', 'draft_has_problems']);

/** The reason beside the disabled "Cancelar" while the simulation is sent (estilos.md §14). */
export const SENDING_REASON = 'Aguarde o envio da simulação';

export interface SimulateDialogProps {
  workflowId: string;
  file: ReferenceFile;
  /** Called on close without simulating (Cancelar, Esc or "Fechar"). Never while the simulation is sent. */
  onClose: () => void;
  /** Called with the new simulation (`pending`): the caller closes the dialog and opens its panel (E7-25). */
  onSimulated: (simulation: Simulation) => void;
  /** Who gets focus on close (the button that opened the dialog). */
  focusOnClose?: DialogProps['focusOnClose'];
  /**
   * The version to simulate (E10-30, the screen of a version): with it, the dialog runs the frozen definition of that version
   * (`{version}` in the body, its parameters) instead of the saved draft. Without it, the saved draft.
   */
  version?: number;
}

/** What the dialog runs: the saved draft (with its revision and problems) or a version (no problems: a version never has them). */
interface SimulateSource {
  pending: boolean;
  /** The source could not be read: the note and "Tentar de novo". */
  readError: { title: string; message: string } | null;
  retrying: boolean;
  retry: () => void;
  parameters: readonly WorkflowParameter[];
  problems: number;
  /** The body of the simulation without the parameters: `{revision}` or `{version}`; null while unread. */
  target: { revision: number } | { version: number } | null;
  /** The note below the title. */
  note: string | undefined;
  loadingLabel: string;
  pendingReason: string;
  unreadReason: string;
  /** A `409` said the source changed (saved draft only): it is read again. */
  onStale: () => void;
}

/**
 * "Simular" (E7-25): runs the **saved** draft as a simulation (no delivery) and compares it with the reference file. Reads
 * the saved draft at every opening and says its revision ("Simula o rascunho salvo (revisão N)…"), the parameters form of
 * `executions` (ADR 0062) and, while the draft has problems, the button disabled with the reason. A `422` of a parameter goes
 * to its field; any other error, to a note (the `409 reference_file_mismatch` with the API message). While the simulation is
 * sent the dialog is locked (ADR 0064), so it never goes out twice. With `version` (E10-30) it runs that version instead: the
 * parameters of its frozen definition, the body `{version, parameters}` and the note "Simula a versão 2…". Mount it only
 * while open; needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot` (dialog portal).
 */
export function SimulateDialog(props: SimulateDialogProps) {
  return props.version === undefined ? <DraftSimulateDialog {...props} /> : <VersionSimulateDialog {...props} version={props.version} />;
}

function DraftSimulateDialog(props: SimulateDialogProps) {
  const draftQuery = useSavedDraft(props.workflowId);
  const draft = draftQuery.data;
  return (
    <SimulateDialogView
      {...props}
      source={{
        pending: draftQuery.isPending,
        readError: !draftQuery.isPending && !draft ? { title: 'Não foi possível ler o rascunho salvo', message: draftErrorMessage(draftQuery.error) } : null,
        retrying: draftQuery.isFetching,
        retry: () => void draftQuery.refetch(),
        parameters: draft?.definition.parameters ?? NO_PARAMETERS,
        problems: draft?.problems.length ?? 0,
        target: draft ? { revision: draft.revision } : null,
        note: draft ? revisionNote(draft.revision) : undefined,
        loadingLabel: 'Carregando o rascunho salvo',
        pendingReason: 'Aguarde a leitura do rascunho salvo',
        unreadReason: 'Não foi possível ler o rascunho salvo',
        onStale: () => void draftQuery.refetch(),
      }}
    />
  );
}

/** **Simular** on a version (E10-30): the frozen definition gives the parameters, and the body carries `{version}`. */
function VersionSimulateDialog(props: SimulateDialogProps & { version: number }) {
  const definitionQuery = useVersionDefinition(props.workflowId, props.version);
  const definition = definitionQuery.data;
  return (
    <SimulateDialogView
      {...props}
      source={{
        pending: definitionQuery.isPending,
        readError:
          !definitionQuery.isPending && !definition
            ? { title: 'Não foi possível ler a versão', message: versionDefinitionErrorMessage(definitionQuery.error) }
            : null,
        retrying: definitionQuery.isFetching,
        retry: () => void definitionQuery.refetch(),
        parameters: definition?.definition.parameters ?? NO_PARAMETERS,
        problems: 0,
        target: definition ? { version: props.version } : null,
        note: versionNote(props.version),
        loadingLabel: 'Carregando a versão',
        pendingReason: 'Aguarde a leitura da versão',
        unreadReason: 'Não foi possível ler a versão',
        onStale: () => undefined,
      }}
    />
  );
}

function SimulateDialogView({ workflowId, file, onClose, onSimulated, focusOnClose, source }: SimulateDialogProps & { source: SimulateSource }) {
  const formId = useId();
  const queryClient = useQueryClient();
  const simulate = useSimulate(workflowId, file.id);
  const sending = simulate.isPending;
  const form = useParameterForm(source.parameters, { workflowId });
  const { problems, target } = source;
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
  const error = simulate.error && parameterErrorsFrom(simulate.error) === null ? simulateErrorMessage(simulate.error) : null;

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
        onSuccess: (simulation, _body, mark) => {
          if (isSameSessionData(queryClient, mark)) onSimulated(simulation);
        },
        onError: (failure, _body, mark) => {
          if (!isSameSessionData(queryClient, mark) || form.applyError(failure)) return;
          // The saved draft is no longer the one on screen: read it again (new revision, parameters or problems).
          if (failure instanceof ApiError && DRAFT_CHANGED_CODES.has(failure.code)) source.onStale();
        },
      },
    );
  }

  let body;
  if (source.pending) {
    body = (
      <Loading label={source.loadingLabel}>
        <div className="fc-reference-simulate-skeleton">
          <Skeleton width="80%" />
          <Skeleton width="40%" />
          <Skeleton width="100%" />
        </div>
      </Loading>
    );
  } else if (source.readError || !target) {
    body = (
      <Notice
        type="error"
        title={source.readError?.title ?? source.unreadReason}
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
    body = (
      <form id={formId} className="fc-reference-simulate-form" onSubmit={submit} noValidate>
        <Text as="p" variant="label-14" className="fc-reference-simulate-file">
          <span className="fc-reference-simulate-name">{file.name}</span>
          <span className="fc-reference-simulate-records">{` · ${recordCount(file.records)}`}</span>
        </Text>
        {problems > 0 ? (
          <Notice type="warning" title={`O rascunho salvo tem ${problemCount(problems)}`}>
            Corrija-os no editor e salve antes de simular.
          </Notice>
        ) : null}
        <ParameterForm {...form.formProps} disabled={sending} />
        <ExecutionPlanSection plan={plan} />
        {/* The problems read again are already in the note above. */}
        {error && !(simulate.error instanceof ApiError && simulate.error.code === 'draft_has_problems' && problems > 0) ? (
          <Notice type="error" title={error.title}>
            {error.message}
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
      description={source.note}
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
                  ? source.unreadReason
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
      {body}
    </Dialog>
  );
}
