import type { ReactNode } from 'react';
import { WorkflowList } from './list';
import { useSession } from '../session';
import { WorkflowDescription } from './description';
import { EXECUTIONS_VIEW_PERMISSION, WorkflowExecutions, WorkflowOverview } from './overview';
import type { RenderTestTrace } from '../test-cases';
import { VersionScreen, WorkflowVersions, type RenderVersionUnitRun } from './versions';

/** Where the Workflows screen is: the list, a workflow Overview, its executions, description, versions, a version or its editor. */
export type WorkflowsLocation =
  | { view: 'list' }
  | { view: 'overview'; id: string }
  | { view: 'executions'; id: string; tab?: 'executions' | 'schedules' }
  | { view: 'description'; id: string }
  | { view: 'versions'; id: string }
  | { view: 'version'; id: string; number: number }
  | { view: 'editor'; id: string };

/** What `renderEditor` receives: the workflow to edit and the two ways out of the editor. */
export interface WorkflowsEditorProps {
  workflowId: string;
  /** ← : back to the workflow Overview. */
  onBack: () => void;
  /** The "Workflows" of the editor path: back to the list. */
  onOpenWorkflows: () => void;
}

/** What `renderUnsavedNotice` receives: where "Voltar ao editor" goes, and the workflow it is about (every one on the list). */
export interface WorkflowsUnsavedNoticeProps {
  onReturn: (workflowId: string) => void;
  workflowId?: string;
}

export interface WorkflowsProps {
  /** The open view: the module keeps it in the route (`/workflows`, `/workflows/:id` and `/workflows/:id/editor`). */
  location: WorkflowsLocation;
  onLocationChange: (location: WorkflowsLocation) => void;
  /**
   * The editor of a workflow. The editor vertical depends on this one (it reads the workflow), so the module, which knows
   * both, hands it over here instead of this screen importing it.
   */
  renderEditor: (props: WorkflowsEditorProps) => ReactNode;
  /** The note of a change the editor could not save on close (F74), shown on the screens that follow the editor. */
  renderUnsavedNotice?: (props: WorkflowsUnsavedNoticeProps) => ReactNode;
  /**
   * Opens the panel of an execution (`/executions/:id`, outside this screen: the module keeps that route). With it, the
   * Overview offers "Executar lote" and the list of the workflow's executions; without it, the screen has no executions.
   */
  onOpenExecution?: (id: string) => void;
  /**
   * **Calcular** on a version (`/workflows/:id/versions/:number`), drawn by the editor (`RecordRunPanel`), which the module
   * hands over like the editor itself. Without it the screen of a version has no Calcular.
   */
  renderVersionUnitRun?: RenderVersionUnitRun;
  /** Draws the trace of a test (**Ver trace**) in the tests of a version, drawn by the editor; without it there is no Ver trace. */
  renderTestTrace?: RenderTestTrace;
  /**
   * Opens the configuration audit filtered by the workflow (`/audit/configuration?entity=workflow&entity_id=…`, a module
   * route). With it and `audit.view`, the list of versions offers **Ver histórico na auditoria**.
   */
  onOpenAudit?: (workflowId: string) => void;
}

/**
 * The Workflows screen (E4-19): the list (`/workflows`), the Overview (`/workflows/:id`) and the editor
 * (`/workflows/:id/editor`), switched by the `location` the module keeps in the route. After the editor, the list and the
 * Overview tell about a change that could not be saved. Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function Workflows({
  location,
  onLocationChange,
  renderEditor,
  renderUnsavedNotice,
  onOpenExecution,
  renderVersionUnitRun,
  renderTestTrace,
  onOpenAudit,
}: WorkflowsProps) {
  const openEditor = (id: string) => onLocationChange({ view: 'editor', id });
  const openList = () => onLocationChange({ view: 'list' });
  // The names of other workflows in "Usado em" open their Overview.
  const openOverview = (id: string) => onLocationChange({ view: 'overview', id });
  // In the description and the diff, the version of the sentence, published or not; without one, the Overview.
  const openLinked = (id: string, version: number | null) =>
    onLocationChange(version === null ? { view: 'overview', id } : { view: 'version', id, number: version });
  // Without `executions.view` the workflow executions route is not open: the address lands on the Overview.
  const canViewExecutions = useSession().hasPermission(EXECUTIONS_VIEW_PERMISSION);

  if (location.view === 'executions' && canViewExecutions) {
    const { id } = location;
    return (
      <WorkflowExecutions
        workflowId={id}
        onOpenExecution={(executionId) => onOpenExecution?.(executionId)}
        onBack={() => onLocationChange({ view: 'overview', id })}
        tab={location.tab}
        onTabChange={(tab) => onLocationChange({ view: 'executions', id, tab })}
      />
    );
  }

  if (location.view === 'description') {
    return (
      <WorkflowDescription workflowId={location.id} onBack={() => openOverview(location.id)} onOpenWorkflow={openLinked} />
    );
  }

  if (location.view === 'versions') {
    const { id } = location;
    return (
      <WorkflowVersions
        workflowId={id}
        onOpenVersion={(number) => onLocationChange({ view: 'version', id, number })}
        onBack={() => onLocationChange({ view: 'overview', id })}
        onOpenEditor={() => openEditor(id)}
        onOpenDescription={() => onLocationChange({ view: 'description', id })}
        onOpenAudit={onOpenAudit ? () => onOpenAudit(id) : undefined}
      />
    );
  }

  if (location.view === 'version') {
    const { id, number } = location;
    return (
      <VersionScreen
        // Another version on the same screen starts fresh (its dialogs and notes).
        key={`${id}-${number}`}
        workflowId={id}
        number={number}
        onBack={() => onLocationChange({ view: 'versions', id })}
        renderUnitRun={renderVersionUnitRun}
        renderTestTrace={renderTestTrace}
        onOpenExecution={onOpenExecution}
        onOpenWorkflow={openLinked}
      />
    );
  }

  if (location.view === 'editor') {
    return renderEditor({
      workflowId: location.id,
      onBack: () => onLocationChange({ view: 'overview', id: location.id }),
      onOpenWorkflows: openList,
    });
  }

  if (location.view === 'overview' || location.view === 'executions') {
    return (
      <>
        {renderUnsavedNotice?.({ onReturn: openEditor, workflowId: location.id })}
        <WorkflowOverview
          workflowId={location.id}
          onOpenEditor={openEditor}
          onBack={openList}
          onDeleted={openList}
          onOpenExecution={onOpenExecution}
          onOpenExecutions={onOpenExecution ? () => onLocationChange({ view: 'executions', id: location.id }) : undefined}
          onOpenWorkflow={openOverview}
        />
      </>
    );
  }

  return (
    <>
      {renderUnsavedNotice?.({ onReturn: openEditor })}
      <WorkflowList onOpenWorkflow={(id) => onLocationChange({ view: 'overview', id })} onOpenEditor={openEditor} />
    </>
  );
}
