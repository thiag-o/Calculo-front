import { useQueryClient } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { Button, Dialog, DialogClose, Loading, Notice, Skeleton, Text, TextField, type DialogProps } from '../../design-system';
import { TestLineEditor, type TestLineEditorProps } from '../../formula';
import { isSameSessionData } from '../../session';
import { ApiError } from '../../api';
import { LINE_REQUIRED, NAME_MAX_LENGTH, NAME_AND_LINE_REQUIRED, NAME_REQUIRED, SAVING_REASON, saveError } from '../cases/messages';
import { MissingVersionNotice, useLeaveToComponent } from '../cases/MissingVersionNotice';
import { comesFromMissingVersion } from '../cases/missingVersion';
import { useDraftComponentNames, useDraftRevision, useEditorMissingVersion, type TestCase } from '../cases/queries';
import {
  CHECK_NOTE,
  DIALOG_DESCRIPTION,
  DIALOG_TITLE,
  DRAFT_ERROR_FALLBACK,
  DRAFT_ERROR_TITLE,
  LINE_LABEL,
  LOADING_DRAFT_LABEL,
  NAME_LABEL,
  PROBLEMS_LABEL,
  SAVE_LABEL,
  WARNINGS_TITLE,
} from './messages';
import { useSaveProposedTest, type TestCaseProposal } from './queries';
import './save-as-test.css';

type TestLineProblem = Parameters<NonNullable<TestLineEditorProps['hideProblem']>>[0];

export interface SaveAsTestDialogProps {
  workflowId: string;
  /** The line proposed by the API: the name suggested, the line and the warnings of the record. */
  proposal: TestCaseProposal;
  /** Called on close without saving (Cancelar, Esc or "Fechar"). Never while the test is saved. */
  onClose: () => void;
  /** Called with the test as it was created; the caller closes the dialog. */
  onSaved: (test: TestCase) => void;
  focusOnClose?: DialogProps['focusOnClose'];
  /** Opens the editor of the function without a version; without it the notice has no **Abrir componente**. */
  onOpenComponent?: (workflowId: string) => void;
}

/**
 * The dialog of **Salvar como teste** (E10-29): the name suggested and the line proposed, both editable (the line in the
 * line editor of the formula, checked against the revision of the saved draft), the note "Confira as saídas esperadas: elas
 * vieram do resultado de hoje." and the warnings of the record. **Salvar teste** creates it (`POST …/test-cases`); the error
 * of the API (name taken, line with problems) stays in the dialog. With a component without a version in the draft, the notice
 * of the line editor takes the place of the name errors the lack causes (D324), and its **Abrir componente** asks before dropping
 * a changed name or line. Locked while the test is saved (ADR 0064).
 * Mount it only while open.
 */
export function SaveAsTestDialog({ workflowId, proposal, onClose, onSaved, focusOnClose, onOpenComponent }: SaveAsTestDialogProps) {
  const formId = useId();
  const lineLabelId = useId();
  const queryClient = useQueryClient();
  const draft = useDraftRevision(workflowId);
  const componentNames = useDraftComponentNames(workflowId);
  const missing = useEditorMissingVersion(workflowId).data ?? null;
  const hideProblem = useMemo(
    () => (missing ? (problem: TestLineProblem, analyzedLine: string) => comesFromMissingVersion(missing, problem, analyzedLine) : undefined),
    [missing],
  );
  const create = useSaveProposedTest(workflowId);
  const [name, setName] = useState(proposal.name);
  const [line, setLine] = useState(proposal.line);
  const pending = create.isPending;
  const leave = useLeaveToComponent({ onOpenComponent, changed: name !== proposal.name || line !== proposal.line });
  // The `start` and `end` of the 422 count in the line that was sent, not in the one being typed.
  const sentLine = create.variables?.line ?? '';
  const hidden = (problem: unknown) => missing !== null && comesFromMissingVersion(missing, problem as TestLineProblem, sentLine);
  const error = create.error ? saveError(create.error, hidden) : null;

  const blankName = name.trim() === '';
  const blankLine = line.trim() === '';
  const disabledReason = blankName && blankLine ? NAME_AND_LINE_REQUIRED : blankName ? NAME_REQUIRED : blankLine ? LINE_REQUIRED : undefined;

  function submit() {
    if (disabledReason || pending) return;
    create.reset();
    create.mutate(
      { name: name.trim(), line },
      {
        onSuccess: (saved, _body, mark) => {
          if (isSameSessionData(queryClient, mark)) onSaved(saved);
        },
        // The line has problems against the saved draft: read it again, so the editor checks against the draft the API used.
        onError: (failure) => {
          if (failure instanceof ApiError && failure.code === 'invalid_test_line') void draft.refetch();
        },
      },
    );
  }

  let editor;
  if (draft.isPending) {
    editor = (
      <Loading label={LOADING_DRAFT_LABEL}>
        <div className="fc-save-as-test-skeleton">
          <Skeleton width="70%" />
        </div>
      </Loading>
    );
  } else if (draft.data === undefined) {
    editor = (
      <Notice
        type="error"
        title={DRAFT_ERROR_TITLE}
        actions={
          <Button size="small" loading={draft.isFetching} onClick={() => void draft.refetch()}>
            Tentar de novo
          </Button>
        }
      >
        {draft.error instanceof ApiError ? draft.error.message : DRAFT_ERROR_FALLBACK}
      </Notice>
    );
  } else {
    editor = (
      <TestLineEditor
        workflowId={workflowId}
        revision={draft.data}
        componentNames={componentNames.data}
        hideProblem={hideProblem}
        value={line}
        onChange={(next) => {
          setLine(next);
          if (create.error instanceof ApiError && create.error.code === 'invalid_test_line') create.reset();
        }}
        aria-label={LINE_LABEL}
      />
    );
  }

  return (
    <Dialog
      open
      title={DIALOG_TITLE}
      description={DIALOG_DESCRIPTION}
      focusOnClose={focusOnClose}
      className="fc-save-as-test-dialog"
      onOpenChange={(open) => {
        // Locked while the test is saved: closing now would hide the answer.
        if (!open && !pending) onClose();
      }}
      actions={
        <>
          <DialogClose>
            <Button disabledReason={pending ? SAVING_REASON : undefined}>Cancelar</Button>
          </DialogClose>
          <Button variant="primary" type="submit" form={formId} loading={pending} disabledReason={disabledReason} showReason="beside">
            {SAVE_LABEL}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="fc-save-as-test-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <TextField
          label={NAME_LABEL}
          value={name}
          maxLength={NAME_MAX_LENGTH}
          autoComplete="off"
          error={error?.name}
          onChange={(event) => {
            setName(event.target.value);
            if (error?.name) create.reset();
          }}
        />
        <div className="fc-save-as-test-line-field" role="group" aria-labelledby={lineLabelId}>
          <Text as="p" variant="label-13" emphasis="secondary" id={lineLabelId}>
            {LINE_LABEL}
          </Text>
          {missing ? <MissingVersionNotice missing={missing} {...leave.notice} saving={pending} /> : null}
          {editor}
        </div>
        <Notice type="warning">{CHECK_NOTE}</Notice>
        {proposal.warnings.length > 0 ? (
          <Notice type="warning" title={WARNINGS_TITLE}>
            <ul className="fc-save-as-test-list" aria-label={WARNINGS_TITLE}>
              {proposal.warnings.map((warning, index) => (
                <li key={`${index}-${warning.message}`}>{warning.message}</li>
              ))}
            </ul>
          </Notice>
        ) : null}
        {error?.note ? (
          <Notice type="error">
            <p className="fc-save-as-test-text">{error.note}</p>
            {error.problems.length > 0 ? (
              <ul className="fc-save-as-test-list" aria-label={PROBLEMS_LABEL}>
                {error.problems.map((problem, index) => (
                  <li key={`${index}-${problem}`}>{problem}</li>
                ))}
              </ul>
            ) : null}
          </Notice>
        ) : null}
      </form>
      {leave.confirmation}
    </Dialog>
  );
}
