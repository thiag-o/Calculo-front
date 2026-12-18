import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Loading, Notice, Skeleton } from '../../design-system';
import { useSession } from '../../session';
import type { RenderTestTrace } from '../../test-cases';
import { VERSIONS_SUBMIT, WORKFLOWS_EDIT_PERMISSION, useWorkflow, type WorkflowVersion } from '../../workflows';
import {
  DraftEditorProvider,
  SaveNotices,
  canRetryLoad,
  draftOwner,
  findUnsavedChange,
  loadErrorMessage,
  useDraft,
  useDraftEditor,
  useUndoShortcuts,
  type Draft,
  type EditorItem,
  type UnsavedDraftChange,
  type WorkflowProblem,
} from '../draft';
import { ProblemList, useProblemCounts } from '../problems';
import { EditorBar } from './EditorBar';
import { EditorLayout, findBottomTab, type BottomTab } from './EditorLayout';
import { ArrowLeftIcon } from './icons';
import { simulateReason } from './simulateReason';
import { submitReason } from './submitReason';
import { TESTS_TAB, TestsTab } from './TestsTab';
import { useDraftTests } from './useDraftTests';
import './editor-layout.css';

/** The value of the Problems tab of the bottom panel. */
export const PROBLEMS_TAB = 'problems';

/** Permission to simulate the draft: it shows **Simular** in the bar (E11-16). */
const SIMULATIONS_RUN = 'simulations.run';

export interface EditorScreenProps {
  workflowId: string;
  /** ← : back to the workflow Overview. */
  onBack: () => void;
  /** Opens the workflow list (the "Workflows" of the path). */
  onOpenWorkflows?: () => void;
  /** Opens the panel of an execution (`/executions/:id`). With it, the bar has "Executar lote" (E6-19). */
  onOpenExecution?: (id: string) => void;
  /** The panels' content. Rendered inside the draft context: they read and change the draft with `useDraftEditor`. */
  layers?: ReactNode;
  canvas?: ReactNode;
  properties?: ReactNode;
  /** Tabs of the bottom panel after Problemas (e.g. Calcular). */
  bottomTabs?: readonly BottomTab[];
  /** After a problem of the Problems tab selects its block and field. */
  onSelectProblem?: (item: EditorItem, problem: WorkflowProblem) => void;
  /** Opens the Testes screen of the workflow (`/workflows/:id/tests`): "Abrir em Testes" in the Testes tab. */
  onOpenTests?: () => void;
  /** Opens the screen of a version (`/workflows/:id/versions/:number`): the link of the note after **Enviar para revisão**. */
  onOpenVersion?: (number: number) => void;
  /** Draws the trace of a test in the Testes tab (**Ver trace**); without it there is no **Ver trace**. */
  renderTestTrace?: RenderTestTrace;
}

/**
 * The workflow editor screen (E4-20, E4-23, E10-26): loads the draft and the session, keeps the local edit
 * (`DraftEditorProvider`) and lays out the bar, the panels and the bottom panel with the Problemas and Testes tabs. The
 * tests of the draft run when the editor opens and 400 ms after each save; **Enviar para revisão** (with `versions.submit`)
 * waits, with the reason, for the problems and the failing tests, the version still open and the save. Without
 * `workflows.edit`, the draft opens read-only. States: loading (skeleton with the editor's shape), error (with "Tentar de
 * novo" when it may help), the draft, and the empty Problems tab. Needs `ApiProvider`, `QueryClientProvider` and
 * `FluxoRoot`.
 */
export function EditorScreen(props: EditorScreenProps) {
  // Another workflow is another editor: nothing of the previous one (its definition, history, revision, the "opened"
  // draft) may reach the next one, even when the screen is reused with a new `workflowId`.
  return <WorkflowEditor key={props.workflowId} {...props} />;
}

interface Opened {
  draft: Draft;
  /** The change the previous editor of this workflow could not save on close, if any: the editor starts from it. */
  unsaved: UnsavedDraftChange | null;
}

function WorkflowEditor({ workflowId, onBack, ...panels }: EditorScreenProps) {
  const queryClient = useQueryClient();
  const session = useSession();
  const draft = useDraft(workflowId);
  const owner = draftOwner(session.data);
  // The draft the editor starts from: the one read after the screen opened (never the cache alone, which may be older
  // than a save that just finished), kept from then on. Later query states do not matter: a failed "Recarregar rascunho"
  // keeps the editor. The draft is read after the save on close of the previous editor settled, so a change it could
  // not save is already kept by then.
  const [opened, setOpened] = useState<Opened | null>(null);
  if (opened === null && draft.isFetchedAfterMount && draft.isSuccess && !draft.isFetching && !session.isPending) {
    setOpened({ draft: draft.data, unsaved: findUnsavedChange(queryClient, workflowId, owner) });
  }

  if (opened === null && draft.isFetchedAfterMount && draft.isError) {
    const retry = canRetryLoad(draft.error);
    return (
      <section className="fc-editor" aria-label="Editor">
        <div className="fc-editor-unavailable">
          <Button variant="ghost" size="small" icon={<ArrowLeftIcon size={14} />} onClick={onBack}>
            Voltar
          </Button>
          <Notice
            type="error"
            title="Não foi possível abrir o editor"
            actions={
              retry ? (
                <Button size="small" loading={draft.isFetching} onClick={() => void draft.refetch()}>
                  Tentar de novo
                </Button>
              ) : undefined
            }
          >
            {loadErrorMessage(draft.error)}
          </Notice>
        </div>
      </section>
    );
  }

  if (opened === null) {
    return (
      <section className="fc-editor" aria-label="Editor">
        <Loading label="Carregando o editor" className="fc-editor-loading">
          <div className="fc-editor-frame" data-widths="wide" data-bottom="open">
            <div className="fc-editor-bar">
              <Skeleton width={160} />
            </div>
            <div className="fc-editor-middle">
              <div className="fc-editor-layers fc-editor-skeleton-panel">
                <Skeleton width="70%" />
                <Skeleton width="55%" />
                <Skeleton width="60%" />
              </div>
              <div className="fc-editor-canvas" />
              <div className="fc-editor-properties fc-editor-skeleton-panel">
                <Skeleton width="40%" />
                <Skeleton />
                <Skeleton width="80%" />
              </div>
            </div>
            <div className="fc-editor-bottom" />
          </div>
        </Loading>
      </section>
    );
  }

  const readOnly = !session.hasPermission(WORKFLOWS_EDIT_PERMISSION);
  return (
    <DraftEditorProvider key={opened.draft.workflow_id} draft={opened.draft} readOnly={readOnly} owner={owner} unsaved={opened.unsaved}>
      <LoadedEditor draft={opened.draft} onBack={onBack} {...panels} />
    </DraftEditorProvider>
  );
}

function LoadedEditor({
  draft,
  onBack,
  onOpenWorkflows,
  onOpenExecution,
  layers,
  canvas,
  properties,
  bottomTabs = [],
  onSelectProblem,
  onOpenTests,
  onOpenVersion,
  renderTestTrace,
}: Omit<EditorScreenProps, 'workflowId'> & { draft: Draft }) {
  const editor = useRef<HTMLElement>(null);
  const session = useSession();
  const workflow = useWorkflow(draft.workflow_id);
  const { definition, readOnly, save, revision } = useDraftEditor();
  const counts = useProblemCounts();
  const tests = useDraftTests();
  // The version just sent from here ("Versão 2 enviada para revisão."), until the next save.
  const [submitted, setSubmitted] = useState<{ version: WorkflowVersion; revision: number } | null>(null);
  const sentNote = submitted !== null && submitted.revision === revision ? submitted.version : null;
  const onKeyDown = useUndoShortcuts();
  const [tab, setTab] = useState(PROBLEMS_TAB);
  const [collapsed, setCollapsed] = useState(false);
  const [focusProblems, setFocusProblems] = useState(0);
  const showNotices = save.status === 'conflict' || save.status === 'error';
  const hadNotices = useRef(showNotices);

  // The counter opens the Problems tab and takes the focus there, so the keyboard lands on the list.
  useEffect(() => {
    if (focusProblems > 0) findBottomTab(editor.current, PROBLEMS_TAB)?.focus();
  }, [focusProblems]);

  // When the note goes away ("Recarregar rascunho" or "Tentar de novo" worked), its button took the focus with it: the
  // focus goes back to the editor, unless it already went somewhere else.
  useEffect(() => {
    const element = editor.current;
    if (hadNotices.current && !showNotices && element) {
      const active = element.ownerDocument.activeElement;
      if (active === null || active === element.ownerDocument.body) element.focus();
    }
    hadNotices.current = showNotices;
  }, [showNotices]);

  const name = workflow.data?.name;
  const tabs: BottomTab[] = [
    { value: PROBLEMS_TAB, label: 'Problemas', count: counts.total, content: <ProblemList onSelectProblem={onSelectProblem} /> },
    { value: TESTS_TAB, label: 'Testes', content: <TestsTab onOpenTests={onOpenTests} renderTrace={renderTestTrace} /> },
    ...bottomTabs,
  ];
  const lastSummary = tests.lastRun?.summary;
  const disabledReason = submitReason({
    problems: counts.total,
    failingTests: lastSummary ? lastSummary.failed + lastSummary.invalid : 0,
    openVersion: workflow.data?.open_version ?? null,
    saveStatus: save.status,
  });

  return (
    <EditorLayout
      ref={editor}
      label={name ? `Editor de ${name}` : 'Editor'}
      bar={
        <EditorBar
          workflowId={draft.workflow_id}
          workflowName={name}
          onBack={onBack}
          onOpenWorkflows={onOpenWorkflows}
          onOpenExecution={onOpenExecution}
          readOnly={readOnly}
          kind={definition.kind}
          basedOnVersion={workflow.data?.published_version?.number ?? null}
          onRunTests={() => void tests.runner.runTests()}
          runningTests={tests.runner.isRunning}
          simulate={
            session.hasPermission(SIMULATIONS_RUN)
              ? { workflowId: draft.workflow_id, disabledReason: simulateReason({ problems: counts.total, saveStatus: save.status }) }
              : undefined
          }
          submit={
            session.hasPermission(VERSIONS_SUBMIT)
              ? { workflowId: draft.workflow_id, revision, disabledReason, onSubmitted: (version) => setSubmitted({ version, revision }) }
              : undefined
          }
          onOpenProblems={() => {
            setTab(PROBLEMS_TAB);
            setCollapsed(false);
            setFocusProblems((count) => count + 1);
          }}
        />
      }
      notices={
        showNotices || sentNote ? (
          <>
            {showNotices ? <SaveNotices /> : null}
            {sentNote ? <SubmittedNotice version={sentNote} onOpenVersion={onOpenVersion} /> : null}
          </>
        ) : null
      }
      layers={layers}
      canvas={canvas}
      properties={properties}
      bottomTabs={tabs}
      bottomTab={tab}
      onBottomTabChange={setTab}
      bottomCollapsed={collapsed}
      onBottomCollapsedChange={setCollapsed}
      onKeyDown={onKeyDown}
    />
  );
}

interface SubmittedNoticeProps {
  version: WorkflowVersion;
  onOpenVersion?: (number: number) => void;
}

/** After **Enviar para revisão**: "Versão 2 enviada para revisão." with the link to the screen of the version (E10-26). */
function SubmittedNotice({ version, onOpenVersion }: SubmittedNoticeProps) {
  return (
    <Notice type="success" className="fc-editor-notice">
      {`Versão ${version.number} enviada para revisão.`}
      {onOpenVersion ? ' ' : null}
      {onOpenVersion ? (
        <button type="button" className="fc-editor-link" onClick={() => onOpenVersion(version.number)}>
          Abrir versão
        </button>
      ) : null}
    </Notice>
  );
}
