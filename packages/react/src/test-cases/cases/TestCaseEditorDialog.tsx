import { useQueryClient } from '@tanstack/react-query';
import { useId, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../api';
import { Button, Dialog, DialogClose, Loading, Notice, Skeleton, Text, TextField, type DialogProps } from '../../design-system';
import { TestLineEditor } from '../../formula';
import { isSameSessionData } from '../../session';
import { expectedOutputChanged } from './expected';
import { dateTime } from './format';
import { JustificationDialog } from './JustificationDialog';
import { MissingVersionNotice, type MissingVersionNoticeProps } from './MissingVersionNotice';
import { comesFromMissingVersion } from './missingVersion';
import {
  LINE_REQUIRED,
  NAME_AND_LINE_REQUIRED,
  NAME_MAX_LENGTH,
  NAME_REQUIRED,
  SAVING_REASON,
  conflictCurrent,
  saveError,
} from './messages';
import {
  useCreateTestCase,
  useDraftComponentNames,
  useDraftRevision,
  useEditorMissingVersion,
  useUpdateTestCase,
  type TestCase,
  type TestLineProblem,
} from './queries';

/** The help of the line (E10-7): the form and an example, numbers with a decimal point as in the formula. */
export const LINE_HELP = 'As entradas, => e as saídas esperadas, com ponto decimal. Exemplo: valor_item = 300.00; quantidade = 2 => pontos = 16.50';

export interface TestCaseEditorDialogProps {
  workflowId: string;
  /** The test to change; `null` writes a new test (of the configurator). */
  test: TestCase | null;
  /** Called on close without saving (Cancelar, Esc or "Fechar"). Never while the test is saved. */
  onClose: () => void;
  /** Called with the test as it was saved; the caller closes the dialog. */
  onSaved: (test: TestCase, created: boolean) => void;
  focusOnClose?: DialogProps['focusOnClose'];
  onOpenComponent?: MissingVersionNoticeProps['onOpenComponent'];
}

/**
 * **Novo teste** and **Editar** (E10-27): the name and the line in the line editor of the formula (F170), checked against
 * the revision of the saved draft (read at each opening; a `409 draft_conflict` of the analysis reads it again, so the
 * editor gets the new one). **Salvar teste** creates (`{name, line}`) or changes (with the `expected_revision`); when the
 * expected output changed (the pairs after the `=>`), it asks for the **Justificativa da mudança** first, and a
 * `422 justification_required` asks for it too. A `409 test_case_conflict` shows the test as it is now and the next save
 * goes over it. Locked while the test is saved (ADR 0064). **Abrir componente** of the notice asks before dropping a changed
 * name or line. Mount it only while open.
 */
export function TestCaseEditorDialog({ workflowId, test, onClose, onSaved, focusOnClose, onOpenComponent }: TestCaseEditorDialogProps) {
  const formId = useId();
  const lineLabelId = useId();
  const lineHelpId = useId();
  const queryClient = useQueryClient();
  const draft = useDraftRevision(workflowId);
  const componentNames = useDraftComponentNames(workflowId);
  const missing = useEditorMissingVersion(workflowId).data ?? null;
  const hideProblem = useMemo(
    () => (missing ? (problem: TestLineProblem, analyzedLine: string) => comesFromMissingVersion(missing, problem, analyzedLine) : undefined),
    [missing],
  );
  const create = useCreateTestCase(workflowId);
  const update = useUpdateTestCase(workflowId);
  const [name, setName] = useState(test?.name ?? '');
  const [line, setLine] = useState(test?.line ?? '');
  // The test the change goes over: the one opened, then the one a `409 test_case_conflict` says is current.
  const [base, setBase] = useState<TestCase | null>(test);
  const [conflict, setConflict] = useState<TestCase | null>(null);
  const [asking, setAsking] = useState(false);
  const [justification, setJustification] = useState('');
  const saveButton = useRef<HTMLButtonElement>(null);
  // The function **Abrir componente** asked for while there are changes to lose, and the button that asked.
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  const openButton = useRef<HTMLElement | null>(null);
  const changed = name !== (test?.name ?? '') || line !== (test?.line ?? '');
  const openComponent = onOpenComponent
    ? (componentId: string) => {
        if (!changed) {
          onOpenComponent(componentId);
          return;
        }
        openButton.current = document.activeElement as HTMLElement | null;
        setLeavingTo(componentId);
      }
    : undefined;

  const mutation = test ? update : create;
  const pending = mutation.isPending;
  const failure = mutation.error;
  // A conflict with the test as it is now shows it (below); one without a readable `current` is said like any other error
  // (the list is read again by `useUpdateTestCase` either way).
  const handled = failure instanceof ApiError && (failure.code === 'justification_required' || conflictCurrent(failure) !== null);
  // The `start` and `end` of the 422 count in the line that was sent, not in the one being typed.
  const sentLine = (test ? update.variables?.body.line : create.variables?.line) ?? '';
  const hidden = (problem: unknown) => missing !== null && comesFromMissingVersion(missing, problem as TestLineProblem, sentLine);
  const error = failure && !handled ? saveError(failure, hidden) : null;
  // What the API said of the line leaves as it is typed; any other error stays until the next save.
  const lineFailed =
    failure instanceof ApiError &&
    (failure.code === 'invalid_test_line' || (failure.code === 'invalid_data' && !failure.fields.name && !!failure.fields.line));

  const blankName = name.trim() === '';
  const blankLine = line.trim() === '';
  const disabledReason = blankName && blankLine ? NAME_AND_LINE_REQUIRED : blankName ? NAME_REQUIRED : blankLine ? LINE_REQUIRED : undefined;

  function failed(failure: unknown, mark: Parameters<typeof isSameSessionData>[1]) {
    if (!isSameSessionData(queryClient, mark) || !(failure instanceof ApiError)) return;
    const current = conflictCurrent(failure);
    if (current) {
      setAsking(false);
      setBase(current);
      setConflict(current);
      return;
    }
    if (failure.code === 'justification_required') {
      setAsking(true);
      return;
    }
    setAsking(false);
    // The line has problems against the saved draft: the revision is read again, so the editor checks it against the draft
    // the API used and underlines them.
    if (failure.code === 'invalid_test_line') void draft.refetch();
  }

  function save(justificationText: string | null) {
    if (pending) return;
    const body = { name: name.trim(), line };
    if (!base) {
      create.mutate(body, {
        onSuccess: (saved, _body, mark) => {
          if (isSameSessionData(queryClient, mark)) onSaved(saved, true);
        },
        onError: (failure, _body, mark) => failed(failure, mark),
      });
      return;
    }
    update.mutate(
      { testId: base.id, body: { ...body, expected_revision: base.revision, justification: justificationText } },
      {
        onSuccess: (saved, _variables, mark) => {
          if (isSameSessionData(queryClient, mark)) onSaved(saved, false);
        },
        onError: (failure, _variables, mark) => failed(failure, mark),
      },
    );
  }

  function submit() {
    if (disabledReason || pending) return;
    mutation.reset();
    // Saving again after a conflict is the answer to it: the note of the test as it was goes away.
    setConflict(null);
    if (base && expectedOutputChanged(base.line, line)) {
      setAsking(true);
      return;
    }
    save(null);
  }

  let editor;
  if (draft.isPending) {
    editor = (
      <Loading label="Carregando o rascunho salvo">
        <div className="fc-test-case-editor-skeleton">
          <Skeleton width="70%" />
        </div>
      </Loading>
    );
  } else if (draft.data === undefined) {
    editor = (
      <Notice
        type="error"
        title="Não foi possível carregar o rascunho salvo"
        actions={
          <Button size="small" loading={draft.isFetching} onClick={() => void draft.refetch()}>
            Tentar de novo
          </Button>
        }
      >
        {draft.error instanceof ApiError ? draft.error.message : 'A linha do teste é conferida contra o rascunho salvo. Tente de novo em instantes.'}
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
          if (lineFailed) mutation.reset();
        }}
        aria-label="Linha do teste"
      />
    );
  }

  return (
    <Dialog
      open
      title={test ? 'Editar teste' : 'Novo teste'}
      description={test ? test.name : 'Um teste do configurador: os valores de entrada e as saídas esperadas.'}
      focusOnClose={focusOnClose}
      className="fc-test-case-editor"
      onOpenChange={(open) => {
        // Locked while the test is saved: closing now would hide the answer.
        if (!open && !pending) onClose();
      }}
      actions={
        <>
          <DialogClose>
            <Button disabledReason={pending ? SAVING_REASON : undefined}>Cancelar</Button>
          </DialogClose>
          <Button
            ref={saveButton}
            variant="primary"
            type="submit"
            form={formId}
            loading={pending && !asking}
            disabledReason={disabledReason}
            showReason="beside"
          >
            Salvar teste
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="fc-test-case-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <TextField
          label="Nome"
          value={name}
          maxLength={NAME_MAX_LENGTH}
          autoComplete="off"
          error={error?.name}
          onChange={(event) => {
            setName(event.target.value);
            if (error?.name) mutation.reset();
          }}
        />
        <div className="fc-test-case-line-field" role="group" aria-labelledby={lineLabelId} aria-describedby={lineHelpId}>
          <Text as="p" variant="label-13" emphasis="secondary" id={lineLabelId}>
            Linha do teste
          </Text>
          {missing ? <MissingVersionNotice missing={missing} onOpenComponent={openComponent} /> : null}
          {editor}
          <Text as="p" variant="label-12" emphasis="secondary" id={lineHelpId}>
            {LINE_HELP}
          </Text>
        </div>
        {conflict ? (
          <Notice type="warning" title="O teste mudou desde que você o abriu">
            <p className="fc-test-case-notice-text">
              {`Alterado por ${conflict.updated_by.name} em ${dateTime(conflict.updated_at)}. Agora ele está assim:`}
            </p>
            <p className="fc-test-case-notice-line">{conflict.line}</p>
            <p className="fc-test-case-notice-text">Confira e salve de novo: a sua versão substitui esta.</p>
          </Notice>
        ) : null}
        {error?.note ? (
          <Notice type="error">
            <p className="fc-test-case-notice-text">{error.note}</p>
            {error.problems.length > 0 ? (
              <ul className="fc-test-case-problems" aria-label="Problemas da linha">
                {error.problems.map((problem, index) => (
                  <li key={`${index}-${problem}`}>{problem}</li>
                ))}
              </ul>
            ) : null}
          </Notice>
        ) : null}
      </form>
      {leavingTo !== null ? (
        <Dialog
          open
          title="Descartar as mudanças?"
          description="Abrir o componente fecha este teste, e o que você preencheu se perde."
          focusOnClose={openButton}
          onOpenChange={(open) => {
            if (!open) setLeavingTo(null);
          }}
          actions={
            <>
              <DialogClose>
                <Button>Continuar editando</Button>
              </DialogClose>
              <Button variant="danger" onClick={() => onOpenComponent?.(leavingTo)}>
                Descartar e abrir
              </Button>
            </>
          }
        />
      ) : null}
      {/* Inside the editor dialog, so Radix treats it as nested: the editor stays open and keeps its focus trap below. */}
      {asking ? (
        <JustificationDialog
          title="Justificativa da mudança"
          description="A saída esperada deste teste mudou. Explique o porquê: quem aprova a versão vê a mudança em destaque."
          confirmLabel="Salvar teste"
          value={justification}
          onChange={setJustification}
          onConfirm={(text) => save(text)}
          onClose={() => setAsking(false)}
          pending={pending}
          pendingReason={SAVING_REASON}
          focusOnClose={saveButton}
        />
      ) : null}
    </Dialog>
  );
}
