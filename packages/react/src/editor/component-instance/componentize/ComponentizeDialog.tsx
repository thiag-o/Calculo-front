import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '../../../api';
import { Button, Dialog, DialogClose, Notice, Text, TextField, textClasses, type DialogProps } from '../../../design-system';
import type { GroupNode } from '../../definition';
import { useDraftEditor } from '../../draft';
import { groupPreview, inputText, qualifiedExample } from './interface';
import {
  COMPONENTIZE_ACTION,
  COMPONENTIZE_NOTE,
  INPUTS_LABEL,
  INTERFACE_TITLE,
  NAME_LABEL,
  NAME_REQUIRED,
  NO_INPUTS_TEXT,
  NO_OUTPUTS_TEXT,
  NO_OWN_OUTPUT_REASON,
  OBJECTIVE_LABEL,
  OBJECTIVE_TOOLTIP,
  OUTPUTS_LABEL,
  RELOAD_DRAFT_ACTION,
  RELOAD_FAILED_TEXT,
  RELOAD_FIRST_REASON,
  componentizeTitle,
  nameTooLong,
  objectiveTooLong,
  usedParametersText,
} from './messages';
import { useComponentizeGroup } from './queries';
import './componentize.css';

/** Limits of the contract (`ComponentizationRequest` follows the name rule of `NewWorkflow`). */
const NAME_MAX = 200;
const OBJECTIVE_MAX = 1000;

const schema = z.object({
  name: z.string().trim().min(1, NAME_REQUIRED).max(NAME_MAX, nameTooLong(NAME_MAX)),
  objective: z.string().trim().max(OBJECTIVE_MAX, objectiveTooLong(OBJECTIVE_MAX)),
});
type FormFields = z.infer<typeof schema>;

export interface ComponentizeDialogProps {
  /** The group, as it is in the draft being edited. */
  group: GroupNode;
  /** Called on close, with or without componentizing (Cancelar, Esc, or after the draft took the component). */
  onClose: () => void;
  focusOnClose?: DialogProps['focusOnClose'];
}

/** The names of the parameters a `409 group_uses_parameters` brings (`parameters`, without the `@`). */
function usedParameters(error: ApiError): string[] {
  const names = error.body?.parameters;
  return Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string') : [];
}

/**
 * The messages of the `problems` a `409 componentization_breaks_draft` brings, in the order received and each once. The code is
 * read as text (it is not in the generated types), so the shape is checked: without a list of objects with a `message`, none.
 */
function breakingProblems(error: ApiError): string[] {
  const problems: unknown = error.body?.problems;
  if (!Array.isArray(problems)) return [];
  const messages: string[] = [];
  for (const item of problems as unknown[]) {
    const message: unknown = typeof item === 'object' && item !== null ? (item as { message?: unknown }).message : undefined;
    if (typeof message !== 'string' || message === '') return [];
    messages.push(message);
  }
  return [...new Set(messages)];
}

interface ErrorNoteProps {
  error: ApiError;
  onReload: () => void;
}

/** What the API refused, with its own text; the `draft_conflict` offers to read the draft again, the other `409`s say what to fix. */
function ErrorNote({ error, onReload }: ErrorNoteProps) {
  if (error.code === 'draft_conflict') {
    return (
      <Notice
        type="warning"
        actions={
          <Button size="small" onClick={onReload}>
            {RELOAD_DRAFT_ACTION}
          </Button>
        }
      >
        {error.message}
      </Notice>
    );
  }
  const parameters = error.code === 'group_uses_parameters' ? usedParameters(error) : [];
  const problems = error.code === 'componentization_breaks_draft' ? breakingProblems(error) : [];
  // A `422 invalid_data` on the group (too many outputs, inputs or fields) says it in the field; the general message is not repeated.
  const groupText = error.code === 'invalid_data' ? error.fields.group_id : undefined;
  return (
    <Notice type="error">
      {groupText ?? error.message}
      {parameters.length > 0 ? <p className={textClasses({ variant: 'label-13' })}>{usedParametersText(parameters)}</p> : null}
      {problems.length > 0 ? (
        <ul className="fc-componentize-notice-list">
          {problems.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      ) : null}
    </Notice>
  );
}

/**
 * **Componentizar** (E12-27, design §6): the name of the function workflow (the group's name to start with) and its
 * objective, the preview of the interface (the Input derived by the analysis and the group's Output) and the note of what
 * happens. It sends `{revision, group_id, name, objective}` over the saved draft; the editor then takes the draft in its new
 * revision, with the component without a version where the group was. The `409`s show the text of the API (`draft_conflict`
 * with "Recarregar rascunho", `group_uses_parameters` with the names of the parameters, `workflow_exists` in the name field).
 * Mount it only while open.
 */
export function ComponentizeDialog({ group, onClose, focusOnClose }: ComponentizeDialogProps) {
  const formId = useId();
  const { workflowId, revision, groups, symbols, adoptComponentization, reload, reloadState } = useDraftEditor();
  const componentize = useComponentizeGroup(workflowId);
  const [reloadFailed, setReloadFailed] = useState(false);
  const preview = groupPreview(group, groups, symbols);
  const noOwnOutput = preview.outputs.length === 0;
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormFields>({ resolver: zodResolver(schema), defaultValues: { name: group.name, objective: '' } });

  const error = componentize.error instanceof ApiError ? componentize.error : null;
  const nameTaken = error?.code === 'workflow_exists';
  // The API error is about what was sent: once the person changes a field, it goes away.
  const clearApiError = () => {
    if (componentize.isError) componentize.reset();
  };

  const submit = handleSubmit(async (data) => {
    try {
      const result = await componentize.mutateAsync({
        revision,
        group_id: group.id,
        name: data.name,
        objective: data.objective === '' ? null : data.objective,
      });
      const loaded = await adoptComponentization({
        nodeId: group.id,
        workflowId: result.function.id,
        name: result.function.name,
        testCasesRenamed: result.test_cases_renamed,
        example: qualifiedExample(group, preview),
      });
      if (loaded) onClose();
      else setReloadFailed(true);
    } catch {
      // The refusal is in `componentize.error`, shown in the dialog.
    }
  });

  const reloadAndClose = async () => {
    await reload();
    onClose();
  };

  return (
    <Dialog
      open
      focusOnClose={focusOnClose}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={componentizeTitle(group.name)}
      description={COMPONENTIZE_NOTE}
      actions={
        <>
          <DialogClose>
            <Button>Cancelar</Button>
          </DialogClose>
          <Button type="submit" form={formId} variant="primary" loading={componentize.isPending} disabledReason={reloadFailed ? RELOAD_FIRST_REASON : noOwnOutput ? NO_OWN_OUTPUT_REASON : undefined}>
            {COMPONENTIZE_ACTION}
          </Button>
        </>
      }
    >
      <form id={formId} className="fc-componentize-form" onSubmit={(event) => void submit(event)} noValidate>
        <TextField
          label={NAME_LABEL}
          autoComplete="off"
          maxLength={NAME_MAX}
          error={errors.name?.message ?? (nameTaken ? error?.message : undefined)}
          {...register('name', { onChange: clearApiError })}
        />
        <TextField
          label={OBJECTIVE_LABEL}
          tooltip={OBJECTIVE_TOOLTIP}
          autoComplete="off"
          maxLength={OBJECTIVE_MAX}
          error={errors.objective?.message ?? error?.fields.objective}
          {...register('objective', { onChange: clearApiError })}
        />
        <section className="fc-componentize-interface" aria-label={INTERFACE_TITLE}>
          <p className="fc-componentize-interface-line">
            <Text as="span" variant="label-13" className="fc-componentize-interface-label">
              {INPUTS_LABEL}:
            </Text>{' '}
            <span className="fc-componentize-names">{preview.inputs.length > 0 ? preview.inputs.map(inputText).join(', ') : NO_INPUTS_TEXT}</span>
          </p>
          <p className="fc-componentize-interface-line">
            <Text as="span" variant="label-13" className="fc-componentize-interface-label">
              {OUTPUTS_LABEL}:
            </Text>{' '}
            <span className="fc-componentize-names">{preview.outputs.length > 0 ? preview.outputs.join(', ') : NO_OUTPUTS_TEXT}</span>
          </p>
          {noOwnOutput ? (
            <Text as="p" variant="label-13" emphasis="secondary">
              {NO_OWN_OUTPUT_REASON}
            </Text>
          ) : null}
        </section>
        {error && !nameTaken ? <ErrorNote error={error} onReload={() => void reloadAndClose()} /> : null}
        {reloadFailed ? (
          <Notice
            type="error"
            actions={
              <Button size="small" loading={reloadState.reloading} onClick={() => void reloadAndClose()}>
                {RELOAD_DRAFT_ACTION}
              </Button>
            }
          >
            {RELOAD_FAILED_TEXT}
          </Notice>
        ) : null}
      </form>
    </Dialog>
  );
}
