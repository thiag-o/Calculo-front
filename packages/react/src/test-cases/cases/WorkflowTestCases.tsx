import { useId, useRef, useState } from 'react';
import { Badge, Button, EmptyState, Loading, Menu, Notice, Skeleton, Text, textClasses } from '../../design-system';
import { useSession } from '../../session';
import { DeleteTestCaseDialog } from './DeleteTestCaseDialog';
import { ORIGIN_BADGE, dateTime, importedText, shortHash, testCount } from './format';
import { ChevronIcon, CopyIcon, ListChecksIcon, MoreActionsIcon } from './icons';
import { ImportTestCasesDialog } from './ImportTestCasesDialog';
import { CLIENT_TEST_REASON, CONFIGURATOR_TEST_REASON, isFinalListError, listErrorMessage } from './messages';
import { TEST_CASES_EDIT } from '../reference-files';
import { TestResultDetails, TestResultMark, type RenderTestTrace, type TestResult, type TestRun } from '../runs';
import { CLIENT_TEST_CASES_EDIT, useTestCaseList, type TestCase } from './queries';
import { TestCaseEditorDialog } from './TestCaseEditorDialog';
import { TestCaseHistory } from './TestCaseHistory';
import './cases.css';

const ACTIONS_ATTRIBUTE = 'data-fc-test-case-actions';

type OpenDialog =
  | { type: 'new' }
  | { type: 'edit'; test: TestCase }
  | { type: 'delete'; test: TestCase }
  | { type: 'import' }
  | null;

type CopyResult = { status: 'copied' | 'failed'; test: TestCase } | null;

export interface WorkflowTestCasesProps {
  workflowId: string;
  /**
   * The last run of the tests (E10-28): each row shows the result of its test (icon and word, and for a test that did not
   * pass the grid of expected against obtained). A test changed after the run says so instead of showing an old result.
   */
  run?: TestRun;
  /** Draws the trace of a test in the drawer of **Ver trace**; without it there is no **Ver trace**. */
  renderTrace?: RenderTestTrace;
  /** Opens the editor of a function, for **Abrir componente** in the line editor (D324). */
  onOpenComponent?: (workflowId: string) => void;
}

/**
 * Testes › **Testes do workflow** (E10-27): the tests of the workflow in the deploys list (estilos.md §7.6), with the name,
 * the origin badge ("Cliente" blue, "Configurador" neutral), the line in mono cut to one line (whole when the row opens, with
 * the file and the SHA-256 of a test of the client) and the "…" menu (**Editar**, **Ver histórico**, **Apagar**). Editing and
 * deleting follow the origin: `client_test_cases.edit` for a test of the client, `test_cases.edit` for one of the
 * configurator; without it, disabled with the reason. With `test_cases.edit`, **Novo teste** and **Importar testes**.
 * Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function WorkflowTestCases({ workflowId, run, renderTrace, onOpenComponent }: WorkflowTestCasesProps) {
  const titleId = useId();
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const importButton = useRef<HTMLButtonElement>(null);
  const session = useSession();
  const list = useTestCaseList(workflowId);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [history, setHistory] = useState<TestCase | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [done, setDone] = useState<string | null>(null);
  const [copy, setCopy] = useState<CopyResult>(null);
  const deleted = useRef(false);
  const canCreate = session.hasPermission(TEST_CASES_EDIT);
  const canEditClient = session.hasPermission(CLIENT_TEST_CASES_EDIT);

  const tests = list.data;
  const noDataError = list.isError && tests === undefined ? list.error : null;

  /** Why the test cannot be changed or deleted by this person (by its origin), or `undefined` when it can. */
  function lockedReason(test: TestCase): string | undefined {
    if (test.origin === 'client') return canEditClient ? undefined : CLIENT_TEST_REASON;
    return canCreate ? undefined : CONFIGURATOR_TEST_REASON;
  }

  /** The result of a test in the last run, unless the test was changed after it ran (then the result is about an old line). */
  function resultOf(test: TestCase): { result: TestResult | null; changedAfterRun: boolean } {
    const result = run?.results.find((candidate) => candidate.test_case_id === test.id) ?? null;
    if (!run || !result) return { result: null, changedAfterRun: false };
    const changedAfterRun = new Date(test.updated_at).getTime() > new Date(run.ran_at).getTime();
    return { result: changedAfterRun ? null : result, changedAfterRun };
  }

  /** The "…" of a row, looked up only inside the section (ADR 0002). */
  function actionsOf(testId: string): HTMLElement | null {
    return section.current?.querySelector<HTMLElement>(`[${ACTIONS_ATTRIBUTE}="${testId}"]`) ?? null;
  }

  function toggle(testId: string) {
    setOpen((previous) => {
      const next = new Set(previous);
      if (next.has(testId)) next.delete(testId);
      else next.add(testId);
      return next;
    });
  }

  async function copyHash(test: TestCase, sha256: string) {
    try {
      await navigator.clipboard.writeText(sha256);
      setCopy({ status: 'copied', test });
    } catch {
      setCopy({ status: 'failed', test });
    }
  }

  /** Opens a dialog or the history: the note of the last action goes away, it is about something already done. */
  function start(next: OpenDialog) {
    setDone(null);
    setDialog(next);
  }

  function showHistory(test: TestCase) {
    setDone(null);
    setHistory(test);
  }

  function finished(text: string) {
    setDone(text);
    setCopy(null);
    setDialog(null);
  }

  const actions = canCreate ? (
    <div className="fc-test-cases-actions">
      <Button ref={newButton} onClick={() => start({ type: 'new' })}>
        Novo teste
      </Button>
      <Button ref={importButton} onClick={() => start({ type: 'import' })}>
        Importar testes
      </Button>
    </div>
  ) : null;

  let body;
  if (list.isPending) {
    body = (
      <Loading label="Carregando os testes do workflow">
        <ul className="fc-test-cases-list" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <li key={index} className="fc-test-case fc-test-case-skeleton">
              <Skeleton width="30%" />
              <Skeleton width="80%" />
            </li>
          ))}
        </ul>
      </Loading>
    );
  } else if (noDataError) {
    body = (
      <Notice
        type="error"
        title="Não foi possível carregar os testes do workflow"
        actions={
          isFinalListError(noDataError) ? undefined : (
            <Button size="small" loading={list.isFetching} onClick={() => void list.refetch()}>
              Tentar de novo
            </Button>
          )
        }
      >
        {listErrorMessage(noDataError)}
      </Notice>
    );
  } else if (!tests || tests.length === 0) {
    body = (
      <EmptyState
        icon={<ListChecksIcon />}
        title="Nenhum teste ainda"
        description={
          canCreate ? 'Escreva um teste em linha ou importe os casos do cliente.' : 'Quem edita os testes deste workflow ainda não escreveu nenhum.'
        }
        action={
          canCreate ? (
            <Button size="small" onClick={() => start({ type: 'new' })}>
              Novo teste
            </Button>
          ) : undefined
        }
      />
    );
  } else {
    body = (
      <ul className="fc-test-cases-list" aria-label="Testes do workflow">
        {tests.map((test) => (
          <TestCaseRow
            key={test.id}
            test={test}
            {...resultOf(test)}
            renderTrace={renderTrace}
            open={open.has(test.id)}
            onToggle={() => toggle(test.id)}
            lockedReason={lockedReason(test)}
            copied={copy?.status === 'copied' && copy.test.id === test.id}
            onCopy={(sha256) => void copyHash(test, sha256)}
            onEdit={() => start({ type: 'edit', test })}
            onHistory={() => showHistory(test)}
            onDelete={() => {
              deleted.current = false;
              start({ type: 'delete', test });
            }}
          />
        ))}
      </ul>
    );
  }

  return (
    <section ref={section} className="fc-test-cases-section" aria-labelledby={titleId}>
      <header className="fc-test-cases-section-top">
        <div className="fc-test-cases-section-title">
          <h2 id={titleId} ref={heading} tabIndex={-1} className={`fc-test-cases-heading ${textClasses({ variant: 'heading-16' })}`}>
            Testes do workflow
          </h2>
          <Text as="p" variant="label-14" emphasis="secondary">
            {tests && tests.length > 0 ? testCount(tests) : 'Valores de entrada e as saídas esperadas, conferidos contra o rascunho'}
          </Text>
        </div>
        {actions}
      </header>

      {done ? <Notice type="success">{done}</Notice> : null}

      <div role="status" className="fc-test-cases-copy-status">
        {copy?.status === 'copied' ? `SHA-256 de ${copy.test.source_file?.name ?? copy.test.name} copiado.` : null}
      </div>
      {copy?.status === 'failed' && copy.test.source_file ? (
        <Notice type="error" title="Não foi possível copiar o SHA-256">
          <p className="fc-test-case-notice-text">
            {`O navegador não deixou copiar. Selecione o código de ${copy.test.source_file.name} e copie à mão: `}
            <span className="fc-test-case-full-hash">{copy.test.source_file.sha256}</span>
          </p>
        </Notice>
      ) : null}

      {body}

      {list.isError && tests !== undefined ? (
        <Notice
          type="error"
          title="Não foi possível atualizar a lista de testes"
          actions={
            <Button size="small" loading={list.isFetching} onClick={() => void list.refetch()}>
              Tentar de novo
            </Button>
          }
        >
          {listErrorMessage(list.error)}
        </Notice>
      ) : null}

      {dialog?.type === 'new' || dialog?.type === 'edit' ? (
        <TestCaseEditorDialog
          workflowId={workflowId}
          onOpenComponent={onOpenComponent}
          test={dialog.type === 'edit' ? dialog.test : null}
          focusOnClose={() => (dialog.type === 'edit' ? actionsOf(dialog.test.id) : (newButton.current ?? heading.current))}
          onClose={() => setDialog(null)}
          onSaved={(saved, created) => finished(created ? `Teste ${saved.name} criado.` : `Teste ${saved.name} salvo.`)}
        />
      ) : null}

      {dialog?.type === 'delete' ? (
        <DeleteTestCaseDialog
          workflowId={workflowId}
          test={dialog.test}
          // The row of a deleted test goes away: the focus goes to the section title.
          focusOnClose={() => (deleted.current ? heading.current : actionsOf(dialog.test.id))}
          onClose={() => setDialog(null)}
          onDeleted={() => {
            deleted.current = true;
            finished(`Teste ${dialog.test.name} apagado.`);
          }}
        />
      ) : null}

      {dialog?.type === 'import' ? (
        <ImportTestCasesDialog
          workflowId={workflowId}
          focusOnClose={importButton}
          onClose={() => setDialog(null)}
          onImported={(result) => finished(importedText(result.items.length, result.source_file.name))}
        />
      ) : null}

      <TestCaseHistory
        workflowId={workflowId}
        test={history}
        onClose={() => setHistory(null)}
        focusOnClose={() => (history ? actionsOf(history.id) : null)}
      />
    </section>
  );
}

interface TestCaseRowProps {
  test: TestCase;
  /** The result in the last run; `null` when there is none for this test. */
  result: TestResult | null;
  /** The test was changed after the last run: its old result is not shown. */
  changedAfterRun: boolean;
  renderTrace?: RenderTestTrace;
  open: boolean;
  onToggle: () => void;
  lockedReason: string | undefined;
  copied: boolean;
  onCopy: (sha256: string) => void;
  onEdit: () => void;
  onHistory: () => void;
  onDelete: () => void;
}

/** One test in the deploys list (estilos.md §7.6): name + origin, the line in mono, the "…" menu; the detail when open. */
function TestCaseRow({
  test,
  result,
  changedAfterRun,
  renderTrace,
  open,
  onToggle,
  lockedReason,
  copied,
  onCopy,
  onEdit,
  onHistory,
  onDelete,
}: TestCaseRowProps) {
  const detailId = useId();
  const origin = ORIGIN_BADGE[test.origin];
  const file = test.source_file;
  return (
    <li className={['fc-test-case', open ? 'fc-test-case-open' : null].filter(Boolean).join(' ')}>
      <div className="fc-test-case-main">
        <div className="fc-test-case-title">
          <button type="button" className="fc-test-case-toggle" aria-expanded={open} aria-controls={open ? detailId : undefined} onClick={onToggle}>
            <ChevronIcon size={14} />
            <span className={textClasses({ variant: 'heading-14' })}>{test.name}</span>
          </button>
          <Badge tone={origin.tone}>{origin.label}</Badge>
          {result ? <TestResultMark outcome={result.outcome} /> : null}
          {changedAfterRun ? (
            <Text variant="label-13" emphasis="secondary">
              Alterado depois da última rodada
            </Text>
          ) : null}
        </div>
        <p className={`fc-test-case-line ${textClasses({ variant: 'mono-13', emphasis: 'secondary' })}`}>{test.line}</p>
        {result ? <TestResultDetails result={result} renderTrace={renderTrace} /> : null}
        {open ? (
          <dl id={detailId} className="fc-test-case-values fc-test-case-detail">
            <div className="fc-test-case-value">
              <dt>Origem</dt>
              <dd>{test.origin === 'client' ? 'Cliente: veio de um arquivo importado' : 'Configurador: escrito à mão'}</dd>
            </div>
            {file ? (
              <>
                <div className="fc-test-case-value">
                  <dt>Arquivo</dt>
                  <dd className="fc-test-case-wrap">{file.name}</dd>
                </div>
                <div className="fc-test-case-value">
                  <dt>SHA-256</dt>
                  <dd className="fc-test-case-hash">
                    <span className={textClasses({ variant: 'mono-13' })} title={file.sha256}>
                      {shortHash(file.sha256)}
                    </span>
                    <Button
                      iconOnly
                      variant="ghost"
                      size="small"
                      label={`Copiar SHA-256 de ${file.name}`}
                      icon={<CopyIcon />}
                      onClick={() => onCopy(file.sha256)}
                    />
                    {/* Seen beside the button; the screen reader hears it from the status region of the section. */}
                    {copied ? (
                      <Text variant="label-13" emphasis="secondary" aria-hidden="true">
                        Copiado
                      </Text>
                    ) : null}
                  </dd>
                </div>
              </>
            ) : null}
            <div className="fc-test-case-value">
              <dt>Alterado por</dt>
              <dd className="fc-test-case-wrap">{`${test.updated_by.name} em ${dateTime(test.updated_at)}`}</dd>
            </div>
          </dl>
        ) : null}
      </div>
      <div className="fc-test-case-actions">
        <Menu
          trigger={
            <Button
              iconOnly
              variant="ghost"
              size="small"
              label={`Mais ações para o teste ${test.name}`}
              icon={<MoreActionsIcon />}
              data-fc-test-case-actions={test.id}
            />
          }
          items={[
            { label: 'Editar', onSelect: onEdit, disabledReason: lockedReason },
            { label: 'Ver histórico', onSelect: onHistory },
            { label: 'Apagar', onSelect: onDelete, danger: true, disabledReason: lockedReason },
          ]}
        />
      </div>
    </li>
  );
}
