import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { ApiError } from '../../api';
import { Button, Dialog, DialogClose, Loading, Notice, Skeleton, Text, TextField, type DialogProps } from '../../design-system';
import { isSameSessionData } from '../../session';
import { ParameterForm, scheduleFormValues, useScheduleParameterForm } from '../parameter-form';
import { usePinnedWorkflow, usePublishedDefinition } from '../trigger/queries';
import { runsPublishedNote, timeZoneNote } from './format';
import { NAME_TAKEN_MESSAGE, NO_PUBLISHED_REASON, readErrorMessage, saveErrorMessage } from './messages';
import { useCreateSchedule, useUpdateSchedule, type Schedule, type ScheduleData } from './queries';
import { NEW_RECURRENCE, readRecurrence, recurrenceFields, type RecurrenceErrors, type RecurrenceFields } from './recurrence';
import { RecurrenceFieldset } from './RecurrenceFieldset';
import { Switch } from './Switch';

/** The longest name the API takes. */
const NAME_LIMIT = 100;

/** The reason beside the disabled "Cancelar" while the schedule is on its way (ADR 0064). */
export const SENDING_REASON = 'Aguarde o envio do agendamento';

/** The `409` that say the published version is not the one on screen (none now): the workflow is read again. */
const VERSION_CHANGED_CODES: ReadonlySet<string> = new Set(['no_published_version']);

type PublishedDefinition = NonNullable<ReturnType<typeof usePublishedDefinition>['data']>;

export interface ScheduleDialogProps {
  workflowId: string;
  /** The schedule to change. Without it, a new schedule of the workflow. */
  schedule?: Schedule;
  /** The time zone of the hours, when known (a schedule already loaded tells it): "Horário de America/Sao_Paulo". */
  timeZone?: string;
  /** Called on close without saving (Cancelar, Esc or "Fechar"). Never while the schedule is on its way. */
  onClose: () => void;
  /** Called with the schedule as the API saved it. The caller closes the dialog. */
  onSaved: (schedule: Schedule) => void;
  /** Who gets focus on close (the button or the "…" that opened the dialog). */
  focusOnClose?: DialogProps['focusOnClose'];
}

/**
 * "Novo agendamento" and the change of a schedule (E7-24, E10-32), in a dialog: the name, the recurrence, the time zone as text,
 * the parameters form in the schedule mode (each parameter Fixo or Relativo) and "Ativo". The schedule runs the **published
 * version** at the time of each trigger: the dialog says "Roda a versão publicada (hoje v2)" and takes the declared parameters
 * from the frozen definition of that version (the body has no `revision`, D161). Without a published version, "Salvar" is
 * disabled with "Publique uma versão para executar o lote.". Errors go where they belong: the name taken to the name, a parameter
 * to its field, the rest in a note. While the schedule is on its way the dialog is locked (ADR 0064). Mount it only while open;
 * needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot` (dialog portal).
 */
export function ScheduleDialog({ workflowId, schedule, timeZone, onClose, onSaved, focusOnClose }: ScheduleDialogProps) {
  const formId = useId();
  // The version is pinned while the dialog is open: a refetch on window focus must not unmount the form (see usePinnedWorkflow).
  const { query: workflowQuery, workflow, reread } = usePinnedWorkflow(workflowId);
  const published = workflow?.published_version ?? null;
  const version = published?.number;
  const definitionQuery = usePublishedDefinition(workflowId, version);
  const definition = definitionQuery.data;
  const create = useCreateSchedule(workflowId);
  const update = useUpdateSchedule();
  const sending = create.isPending || update.isPending;
  const readingWorkflow = workflow === undefined && (workflowQuery.isPending || workflowQuery.isFetching);
  const reading = readingWorkflow || (version !== undefined && definitionQuery.isPending);
  const noVersion = workflow !== undefined && published === null;

  return (
    <Dialog
      open
      focusOnClose={focusOnClose}
      onOpenChange={(open) => {
        // Locked while the schedule is on its way: closing now would lose the answer and invite a second schedule.
        if (!open && !sending) onClose();
      }}
      title={schedule ? 'Editar agendamento' : 'Novo agendamento'}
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
              reading
                ? 'Aguarde a leitura da versão publicada'
                : noVersion
                  ? NO_PUBLISHED_REASON
                  : !definition
                    ? 'Não foi possível ler a versão publicada'
                    : undefined
            }
            showReason="beside"
          >
            Salvar
          </Button>
        </>
      }
    >
      {reading ? (
        <Loading label="Carregando a versão publicada">
          <div className="fc-schedules-skeleton">
            <Skeleton width="60%" />
            <Skeleton width="100%" />
            <Skeleton width="40%" />
          </div>
        </Loading>
      ) : noVersion ? (
        <Notice type="warning" title="Este workflow não tem versão publicada">
          Envie o rascunho para revisão e publique uma versão para agendar o lote.
        </Notice>
      ) : !definition || version === undefined ? (
        <Notice
          type="error"
          title="Não foi possível ler a versão publicada"
          actions={
            <Button
              size="small"
              loading={workflowQuery.isFetching || definitionQuery.isFetching}
              onClick={() => {
                if (workflow === undefined && workflowQuery.isError) void reread();
                if (definitionQuery.isError) void definitionQuery.refetch();
              }}
            >
              Tentar de novo
            </Button>
          }
        >
          {readErrorMessage(workflow === undefined ? (workflowQuery.error ?? definitionQuery.error) : definitionQuery.error)}
        </Notice>
      ) : (
        <ScheduleForm
          formId={formId}
          workflowId={workflowId}
          schedule={schedule}
          timeZone={timeZone ?? schedule?.timezone}
          definition={definition}
          version={version}
          sending={sending}
          error={schedule ? update.error : create.error}
          onSubmit={(body, handlers) => {
            create.reset();
            update.reset();
            if (schedule) update.mutate({ id: schedule.id, body }, handlers);
            else create.mutate(body, handlers);
          }}
          onVersionChanged={() => void reread()}
          onSaved={onSaved}
        />
      )}
    </Dialog>
  );
}

interface SubmitHandlers {
  onSuccess: (schedule: Schedule, variables: unknown, mark: number | undefined) => void;
  onError: (error: Error, variables: unknown, mark: number | undefined) => void;
}

interface ScheduleFormProps {
  formId: string;
  workflowId: string;
  schedule: Schedule | undefined;
  timeZone: string | undefined;
  /** The frozen definition of the published version: where the parameters are declared. */
  definition: PublishedDefinition;
  /** The number of the published version today. */
  version: number;
  sending: boolean;
  error: Error | null;
  onSubmit: (body: ScheduleData, handlers: SubmitHandlers) => void;
  onVersionChanged: () => void;
  onSaved: (schedule: Schedule) => void;
}

/** The errors the API gives by field (`invalid_data`) that have a field on screen. */
function fieldErrors(error: unknown): { name?: string; recurrence: RecurrenceErrors } | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code === 'schedule_name_taken') return { name: NAME_TAKEN_MESSAGE, recurrence: {} };
  if (error.code !== 'invalid_data') return null;
  const recurrence: RecurrenceErrors = {};
  let name: string | undefined;
  for (const [field, message] of Object.entries(error.fields)) {
    if (field === 'name') name = message;
    else if (field.startsWith('recurrence') && field.includes('weekdays')) recurrence.weekdays = message;
    else if (/^recurrence\.(?:\w+\.)?day$/.test(field)) recurrence.day = message;
    else if (field.startsWith('recurrence')) recurrence.time = message;
    else return null;
  }
  return name || recurrence.time || recurrence.weekdays || recurrence.day ? { name, recurrence } : null;
}

/** The body of the dialog once the published version is read: it owns what is typed (the parameters start from the declaration). */
function ScheduleForm({
  formId,
  workflowId,
  schedule,
  timeZone,
  definition,
  version,
  sending,
  error,
  onSubmit,
  onVersionChanged,
  onSaved,
}: ScheduleFormProps) {
  const queryClient = useQueryClient();
  const parameters = definition.definition.parameters;
  const form = useScheduleParameterForm(parameters, {
    workflowId,
    initial: schedule ? scheduleFormValues(parameters, schedule.parameters) : {},
  });
  const [name, setName] = useState(schedule?.name ?? '');
  const [enabled, setEnabled] = useState(schedule?.enabled ?? true);
  const [recurrence, setRecurrence] = useState<RecurrenceFields>(schedule ? recurrenceFields(schedule.recurrence) : NEW_RECURRENCE);
  const [nameError, setNameError] = useState<string | undefined>();
  const [recurrenceErrors, setRecurrenceErrors] = useState<RecurrenceErrors>({});
  // The errors the API gave by field stay until the field changes.
  const [apiFieldErrors, setApiFieldErrors] = useState<ReturnType<typeof fieldErrors>>(null);

  const noteError = error && fieldErrors(error) === null && !isParameterError(error) ? saveErrorMessage(error) : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const trimmed = name.trim();
    const localNameError =
      trimmed === '' ? 'Dê um nome ao agendamento.' : trimmed.length > NAME_LIMIT ? `Use no máximo ${NAME_LIMIT} caracteres.` : undefined;
    const recurrenceReading = readRecurrence(recurrence);
    const parametersReading = form.read();
    setNameError(localNameError);
    setRecurrenceErrors(recurrenceReading.ok ? {} : recurrenceReading.errors);
    setApiFieldErrors(null);
    if (localNameError || !recurrenceReading.ok || !parametersReading.ok) return;
    onSubmit(
      { name: trimmed, enabled, recurrence: recurrenceReading.recurrence, parameters: parametersReading.parameters },
      {
        onSuccess: (saved, _variables, mark) => {
          // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) opens nothing (ADR 0015).
          if (isSameSessionData(queryClient, mark)) onSaved(saved);
        },
        onError: (failure, _variables, mark) => {
          if (!isSameSessionData(queryClient, mark) || form.applyError(failure)) return;
          const byField = fieldErrors(failure);
          if (byField) {
            setApiFieldErrors(byField);
            return;
          }
          // The workflow has no published version now: read it again, so the dialog says so.
          if (failure instanceof ApiError && VERSION_CHANGED_CODES.has(failure.code)) onVersionChanged();
        },
      },
    );
  }

  const shownNameError = nameError ?? apiFieldErrors?.name;
  const shownRecurrenceErrors: RecurrenceErrors = {
    time: recurrenceErrors.time ?? apiFieldErrors?.recurrence.time,
    weekdays: recurrenceErrors.weekdays ?? apiFieldErrors?.recurrence.weekdays,
    day: apiFieldErrors?.recurrence.day,
  };

  return (
    <form id={formId} className="fc-schedules-form" onSubmit={submit} noValidate>
      <Text as="p" variant="label-14" className="fc-schedules-runs">
        {runsPublishedNote(version)}
      </Text>

      <TextField
        label="Nome"
        placeholder="Fechamento mensal"
        autoComplete="off"
        maxLength={NAME_LIMIT}
        value={name}
        error={shownNameError}
        disabled={sending}
        onChange={(event) => {
          setName(event.target.value);
          setNameError(undefined);
          setApiFieldErrors((current) => (current ? { ...current, name: undefined } : current));
        }}
      />

      <RecurrenceFieldset
        fields={recurrence}
        errors={shownRecurrenceErrors}
        timeZoneNote={timeZoneNote(timeZone)}
        disabled={sending}
        onChange={(next) => {
          setRecurrence(next);
          setRecurrenceErrors({});
          setApiFieldErrors((current) => (current ? { ...current, recurrence: {} } : current));
        }}
      />

      <ParameterForm {...form.formProps} disabled={sending} />

      <Switch label="Ativo" showLabel checked={enabled} disabled={sending} onCheckedChange={setEnabled} />

      {noteError ? (
        <Notice type="error" title={noteError.title}>
          {noteError.message}
        </Notice>
      ) : null}
    </form>
  );
}

function isParameterError(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'missing_parameter' || error.code === 'invalid_parameter');
}
