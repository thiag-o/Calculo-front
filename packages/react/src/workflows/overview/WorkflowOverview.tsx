import { useId, useRef, useState, type ReactNode } from 'react';
import { Badge, Button, Card, EmptyState, Loading, Menu, Notice, Skeleton, Text } from '../../design-system';
import { NextScheduledRun, TriggerExecution } from '../../executions';
import { useSession } from '../../session';
import { useTestRun } from '../../test-cases';
import { EDIT_PERMISSION, KIND_LABELS, relativeTime } from '../list';
import { useWorkflow, type Workflow } from '../queries';
import { FunctionInterface, FunctionUsages } from '../tenant-functions';
import { VERSIONS_SUBMIT, versionLabel } from '../versions';
import { DeleteWorkflowDialog } from './DeleteWorkflowDialog';
import { RenameWorkflowDialog } from './RenameWorkflowDialog';
import { BackIcon, ExecutionIcon, MoreActionsIcon, VersionIcon } from './icons';
import {
  NO_PUBLISHED_DESCRIPTION,
  NO_PUBLISHED_TITLE,
  isNoPermission,
  isNotFound,
  loadErrorMessage,
  openVersionText,
  submitBlockReason,
  draftIssues,
  testCountText,
} from './messages';
import { useNow } from './useNow';
import './overview.css';

export interface WorkflowOverviewProps {
  /** The workflow id (`/workflows/:id` in the module). */
  workflowId: string;
  /** Opens the editor (`/workflows/:id/editor`). Without `workflows.edit`, the editor opens read only. */
  onOpenEditor: (id: string) => void;
  /** Goes back to the workflow list. With it, the screen shows "Voltar para workflows". */
  onBack?: () => void;
  /**
   * Called after the workflow is removed (the module goes back to the list); the workflow and its draft have already
   * left the cache. Without it, the screen says it was removed.
   */
  onDeleted?: () => void;
  /**
   * Opens the panel of an execution (`/executions/:id` in the module). With it, the Overview offers "Executar lote" (with
   * `executions.trigger`) and opens the panel of the new execution. Without it, the screen has no executions (E6-19).
   */
  onOpenExecution?: (id: string) => void;
  /** Opens the executions of this workflow (`/workflows/:id/executions`). With it and `executions.view`, the section shows "Ver execuções". */
  onOpenExecutions?: () => void;
  /**
   * Opens the screen of a version (`/workflows/:id/versions/:number` in the module). With it, "v3 em revisão" in the draft
   * row is a link; without it, plain text.
   */
  onOpenVersion?: (number: number) => void;
  /** Opens the Overview of another workflow (`/workflows/:id`). With it, the names in "Usado em" of a função are links; without it, plain text. */
  onOpenWorkflow?: (id: string) => void;
}

/** The permission to read the executions: the list of the workflow, the panel and the way to them (one place for the module). */
export const EXECUTIONS_VIEW_PERMISSION = 'executions.view';

/**
 * Workflow Overview (estilos.md §16, E10-32): name and objective with "Abrir editor" and "Executar lote" (which runs the
 * published version); "Versão em produção" (the version, who published it and when, the message, the tests and the next
 * run; without one, "Nenhuma versão publicada" with "Abrir editor"); the draft in one row, with the reason the submission
 * is blocked and the open version ("v3 em revisão"); "Execuções" with the way to the list of the workflow's runs. With `workflows.edit`, the "…" menu renames and removes. Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`
 * (menu and dialog portals).
 */
export function WorkflowOverview({
  workflowId,
  onOpenEditor,
  onBack,
  onDeleted,
  onOpenExecution,
  onOpenExecutions,
  onOpenVersion,
  onOpenWorkflow,
}: WorkflowOverviewProps) {
  // Kept by id: another workflow on the same screen starts fresh.
  const [deletedId, setDeletedId] = useState<string | null>(null);
  const back = onBack ? (
    <Button variant="ghost" size="small" icon={<BackIcon size={14} />} onClick={onBack} className="fc-workflow-overview-back">
      Voltar para workflows
    </Button>
  ) : null;

  // The query lives in the child: once removed, it unmounts and the workflow is not fetched again.
  if (deletedId === workflowId) {
    return (
      <Frame title="Workflow removido" back={back}>
        <Notice type="success">O workflow e o rascunho dele foram removidos.</Notice>
      </Frame>
    );
  }

  return (
    <OverviewContent
      workflowId={workflowId}
      back={back}
      onBack={onBack}
      onOpenEditor={onOpenEditor}
      onOpenExecution={onOpenExecution}
      onOpenExecutions={onOpenExecutions}
      onOpenVersion={onOpenVersion}
      onOpenWorkflow={onOpenWorkflow}
      onDeleted={() => {
        setDeletedId(workflowId);
        onDeleted?.();
      }}
    />
  );
}

function OverviewContent({
  workflowId,
  back,
  onBack,
  onOpenEditor,
  onOpenExecution,
  onOpenExecutions,
  onOpenVersion,
  onOpenWorkflow,
  onDeleted,
}: {
  workflowId: string;
  back: ReactNode;
  onBack?: () => void;
  onOpenEditor: (id: string) => void;
  onOpenExecution?: (id: string) => void;
  onOpenExecutions?: () => void;
  onOpenVersion?: (number: number) => void;
  onOpenWorkflow?: (id: string) => void;
  onDeleted: () => void;
}) {
  const session = useSession();
  const query = useWorkflow(workflowId);
  const workflow = query.data;

  if (!workflow && query.isError) {
    const notFound = isNotFound(query.error);
    return (
      <Frame title="Workflow" back={back}>
        <Notice
          type="error"
          title={notFound ? 'Workflow não encontrado' : 'Não foi possível abrir o workflow'}
          actions={
            notFound ? (
              onBack ? (
                <Button size="small" onClick={onBack}>
                  Voltar para workflows
                </Button>
              ) : undefined
            ) : isNoPermission(query.error) ? undefined : (
              <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
                Tentar de novo
              </Button>
            )
          }
        >
          {loadErrorMessage(query.error)}
        </Notice>
      </Frame>
    );
  }

  if (!workflow) {
    return (
      <Frame title="Workflow" back={back}>
        <Loading label="Carregando o workflow">
          <div className="fc-workflow-overview-loading">
            <Skeleton width="40%" />
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="fc-workflow-overview-loading-box">
                <Skeleton width={140} />
                <Skeleton width="60%" />
              </div>
            ))}
          </div>
        </Loading>
      </Frame>
    );
  }

  return (
    <LoadedOverview
      workflow={workflow}
      back={back}
      canEdit={session.hasPermission(EDIT_PERMISSION)}
      canViewExecutions={session.hasPermission(EXECUTIONS_VIEW_PERMISSION)}
      canSubmit={session.hasPermission(VERSIONS_SUBMIT)}
      onOpenEditor={onOpenEditor}
      onOpenExecution={onOpenExecution}
      onOpenExecutions={onOpenExecutions}
      onOpenVersion={onOpenVersion}
      onOpenWorkflow={onOpenWorkflow}
      onDeleted={onDeleted}
    />
  );
}

type OpenDialog = 'rename' | 'delete' | null;

function LoadedOverview({
  workflow,
  back,
  canEdit,
  canViewExecutions,
  canSubmit,
  onOpenEditor,
  onOpenExecution,
  onOpenExecutions,
  onOpenVersion,
  onOpenWorkflow,
  onDeleted,
}: {
  workflow: Workflow;
  back: ReactNode;
  canEdit: boolean;
  canViewExecutions: boolean;
  canSubmit: boolean;
  onOpenEditor: (id: string) => void;
  onOpenExecution?: (id: string) => void;
  onOpenExecutions?: () => void;
  onOpenVersion?: (number: number) => void;
  onOpenWorkflow?: (id: string) => void;
  onDeleted: () => void;
}) {
  const [dialog, setDialog] = useState<OpenDialog>(null);
  // A batch triggered by someone who cannot follow the executions: the screen stays and tells it was created.
  const [created, setCreated] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  // A workflow função does not run alone: no batch, no schedules and no executions (E12-24).
  const isFunction = workflow.kind === 'function';

  return (
    <Frame
      title={workflow.name}
      back={back}
      objective={workflow.objective}
      kind={KIND_LABELS[workflow.kind]}
      actions={
        <>
          <Button variant="primary" onClick={() => onOpenEditor(workflow.id)}>
            Abrir editor
          </Button>
          {onOpenExecution && !isFunction ? (
            <TriggerExecution
              workflowId={workflow.id}
              publishedVersion={workflow.published_version?.number ?? null}
              onOpenExecution={canViewExecutions ? onOpenExecution : undefined}
              onTriggered={(execution) => (canViewExecutions ? onOpenExecution(execution.id) : setCreated(true))}
            />
          ) : null}
          {canEdit ? (
            <Menu
              trigger={
                <Button
                  ref={moreButton}
                  iconOnly
                  variant="ghost"
                  label={`Mais ações para ${workflow.name}`}
                  icon={<MoreActionsIcon />}
                />
              }
              items={[
                { label: 'Renomear', onSelect: () => setDialog('rename') },
                { label: 'Remover workflow', danger: true, onSelect: () => setDialog('delete') },
              ]}
            />
          ) : null}
        </>
      }
    >
      {created ? (
        <Notice type="success">O lote foi criado. Você não tem permissão para acompanhar as execuções.</Notice>
      ) : null}

      <Section title="Versão em produção">
        <ProductionVersion
          workflow={workflow}
          canViewExecutions={canViewExecutions && !isFunction}
          onOpenEditor={() => onOpenEditor(workflow.id)}
        />
      </Section>

      {isFunction ? (
        <>
          <Section title="Interface">
            <FunctionInterface workflowId={workflow.id} publishedVersion={workflow.published_version?.number ?? null} />
          </Section>
          <Section title="Usado em">
            <FunctionUsages workflowId={workflow.id} onOpenWorkflow={onOpenWorkflow} />
          </Section>
        </>
      ) : null}

      {isFunction ? null : (
        <FunctionUsages
          workflowId={workflow.id}
          onOpenWorkflow={onOpenWorkflow}
          batchSection={(content) => <Section title="Usado em">{content}</Section>}
        />
      )}

      <Section title="Rascunho">
        <DraftRow workflow={workflow} canSubmit={canSubmit} onOpenVersion={onOpenVersion} />
      </Section>

      {isFunction ? null : (
        <Section title="Execuções">
          <Card>
            {onOpenExecutions && canViewExecutions ? (
              <div className="fc-workflow-overview-executions">
                <div className="fc-workflow-overview-executions-text">
                  <Text as="p" variant="label-14" emphasis="secondary">
                    Os lotes deste workflow, do mais novo para o mais antigo, com o andamento de cada um.
                  </Text>
                </div>
                <Button size="small" onClick={onOpenExecutions}>
                  Ver execuções
                </Button>
              </div>
            ) : (
              <EmptyState
                icon={<ExecutionIcon />}
                title="Nenhuma execução ainda"
                description="Publique uma versão e execute o primeiro lote."
              />
            )}
          </Card>
        </Section>
      )}

      {dialog === 'rename' ? (
        <RenameWorkflowDialog workflow={workflow} focusOnClose={moreButton} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'delete' ? (
        <DeleteWorkflowDialog
          workflow={workflow}
          focusOnClose={moreButton}
          onClose={() => setDialog(null)}
          onDeleted={() => {
            setDialog(null);
            onDeleted();
          }}
        />
      ) : null}
    </Frame>
  );
}

function blocks(count: number): string {
  return count === 1 ? '1 bloco' : `${count.toLocaleString('pt-BR')} blocos`;
}


/**
 * "Versão em produção" (estilos.md §7.6, E10-32): "v2 · publicada por Bruno há 2 h", the message, the tests and the next run.
 * Without a published version, the empty state with "Abrir editor".
 */
function ProductionVersion({
  workflow,
  canViewExecutions,
  onOpenEditor,
}: {
  workflow: Workflow;
  canViewExecutions: boolean;
  onOpenEditor: () => void;
}) {
  const published = workflow.published_version;
  const now = useNow();
  if (!published) {
    return (
      <Card>
        <EmptyState
          icon={<VersionIcon />}
          title={NO_PUBLISHED_TITLE}
          description={NO_PUBLISHED_DESCRIPTION}
          action={
            <Button size="small" onClick={onOpenEditor}>
              Abrir editor
            </Button>
          }
        />
      </Card>
    );
  }
  return (
    <Card className="fc-workflow-overview-version">
      <dl className="fc-workflow-overview-pairs">
        <div className="fc-workflow-overview-pair">
          <dt>Versão</dt>
          <dd>
            <Text variant="mono-13" medium>
              {versionLabel(published.number)}
            </Text>
            {` · publicada por ${published.published_by.name} ${relativeTime(published.published_at, now)}`}
          </dd>
        </div>
        <div className="fc-workflow-overview-pair">
          <dt>Mensagem</dt>
          <dd>{published.message}</dd>
        </div>
        <div className="fc-workflow-overview-pair">
          <dt>Testes</dt>
          <dd>{testCountText(workflow.test_case_count)}</dd>
        </div>
      </dl>
      {canViewExecutions ? <NextScheduledRun workflowId={workflow.id} /> : null}
    </Card>
  );
}

/**
 * The draft in one row (estilos.md §7.6, "Linha de rascunho"): the revision in mono and the block count, who changed
 * it and when below, the red badges with the problems and the failing tests (the tests only when the editor already ran them
 * on this revision), the open version ("v3 em revisão", a link with `onOpenVersion`) and, below, why the submission is
 * blocked (for whoever can submit).
 */
function DraftRow({ workflow, canSubmit, onOpenVersion }: { workflow: Workflow; canSubmit: boolean; onOpenVersion?: (number: number) => void }) {
  const { draft, open_version: openVersion } = workflow;
  const now = useNow();
  // Nothing is run here: the summary shows only if the tests of this revision already ran (the editor runs them) in this session.
  const { run } = useTestRun(workflow.id, { kind: 'draft', revision: draft.revision });
  const failing = run ? run.summary.failed + run.summary.invalid : 0;
  const reason = canSubmit ? submitBlockReason(draft.problem_count, failing, openVersion) : null;
  const open = openVersion ? openVersionText(openVersion) : null;
  return (
    <Card className="fc-workflow-overview-draft">
      <div className="fc-workflow-overview-draft-text">
        <div className="fc-workflow-overview-draft-main">
          <Text variant="mono-13" medium>
            {`revisão ${draft.revision.toLocaleString('pt-BR')}`}
          </Text>
          <Text variant="label-14">{blocks(draft.node_count)}</Text>
        </div>
        <Text variant="label-13" emphasis="secondary">
          {`editado por ${draft.updated_by.name} ${relativeTime(draft.updated_at, now)}`}
        </Text>
        {reason ? (
          <Text variant="label-13" emphasis="secondary">
            {reason}
          </Text>
        ) : null}
      </div>
      <div className="fc-workflow-overview-draft-badges">
        {open && openVersion ? (
          onOpenVersion ? (
            <button type="button" className="fc-workflow-overview-link" onClick={() => onOpenVersion(openVersion.number)}>
              {open}
            </button>
          ) : (
            <Text variant="label-14">{open}</Text>
          )
        ) : null}
        {draft.problem_count > 0 || failing > 0 ? <Badge tone="red">{draftIssues(draft.problem_count, failing)}</Badge> : null}
      </div>
    </Card>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section className="fc-workflow-overview-section" aria-labelledby={titleId}>
      <Text as="h2" variant="heading-16" id={titleId} className="fc-workflow-overview-section-title">
        {title}
      </Text>
      {children}
    </section>
  );
}

/** The page title (h1), the same in every state, with "Voltar para workflows" above it and the actions on the right. */
function Frame({
  title,
  back,
  objective,
  kind,
  actions,
  children,
}: {
  title: string;
  back: ReactNode;
  objective?: string | null;
  /** The type of the workflow as text ("Lote" or "Função"): it has no action, it does not change (E12-23). */
  kind?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="fc-workflow-overview">
      {back}
      <header className="fc-workflow-overview-top">
        <div className="fc-workflow-overview-title">
          <Text as="h1" variant="heading-32" className="fc-workflow-overview-name">
            {title}
          </Text>
          {kind ? (
            <Text as="span" variant="label-13" emphasis="secondary" className="fc-workflow-overview-kind">
              {`Tipo: ${kind}`}
            </Text>
          ) : null}
          {objective ? (
            <Text as="p" variant="copy-14" emphasis="secondary" className="fc-workflow-overview-objective">
              {objective}
            </Text>
          ) : null}
        </div>
        {actions ? <div className="fc-workflow-overview-actions">{actions}</div> : null}
      </header>
      {children}
    </div>
  );
}
