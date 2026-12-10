import { useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../api';
import { Badge, Button, Card, EmptyState, Loading, Notice, Skeleton, Text } from '../design-system';
import { useSession } from '../session';
import { NeedsYou } from './NeedsYou';
import {
  EXECUTIONS_VIEW_PERMISSION,
  NewWorkflowDialog,
  VERSIONS_APPROVE,
  VERSIONS_PUBLISH,
  WORKFLOWS_EDIT_PERMISSION,
  relativeTime,
  useWorkflowList,
  type Workflow,
  type WorkflowSummary,
} from '../workflows';
import './home.css';

const EXECUTIONS_REASON = 'Disponível quando houver um workflow publicado';
const NO_EDIT_REASON = 'Você não tem permissão para criar workflows';
const VIEW_PERMISSION = 'workflows.view';

/** How many recent workflows the Home shows (E4-25), the most recently changed first. */
export const RECENT_WORKFLOWS = 6;

export interface HomeScreenProps {
  /** Opens a workflow's Overview (the module goes to `/workflows/:id`). Without it, the names are plain text. */
  onOpenWorkflow?: (id: string) => void;
  /** Opens the whole workflow list. Without it, the link is not shown. */
  onOpenWorkflows?: () => void;
  /**
   * Opens the screen of a version (the module goes to `/workflows/:id/versions/:number`, E10-33): the action **Revisar
   * versão** or **Publicar versão** of "Precisa de você". Without it, those items are shown without the action.
   */
  onOpenVersion?: (workflowId: string, versionNumber: number) => void;
  /**
   * Opens the panel of an execution (the module goes to `/executions/:id`, E11-25): **Decidir**, **Ver alerta**, **Confirmar
   * entrega** and **Ver execução** of "Precisa de você". Without it, those items are shown without the action.
   */
  onOpenExecution?: (executionId: string) => void;
  /** Opens the bell with every alert: **Ver todos** of "Precisa de você", past 10 alerts. Without it, the link is not shown. */
  onOpenAlerts?: () => void;
}

function count(total: number): string {
  return total === 1 ? '1 workflow recente' : `${total.toLocaleString('pt-BR')} workflows recentes`;
}

function blocks(total: number): string {
  return total === 1 ? '1 bloco' : `${total.toLocaleString('pt-BR')} blocos`;
}

function problems(total: number): string {
  return total === 1 ? '1 problema' : `${total.toLocaleString('pt-BR')} problemas`;
}

/**
 * Home screen (estilos.md §16): "Precisa de você" (the alerts still waiting for the person, E11-25, and the approved versions
 * for who publishes, E10-33), "Workflows recentes" (up to 6, with the real data, E4-25) and "Execuções recentes".
 * "Novo workflow" needs `workflows.edit`; without `workflows.view` the workflows are not shown at all. The executions come
 * in a later epic: that section shows its designed empty state (§14).
 */
export function Home({ onOpenWorkflow, onOpenWorkflows, onOpenVersion, onOpenExecution, onOpenAlerts }: HomeScreenProps = {}) {
  const session = useSession();
  // The alerts take `executions.view` (the bell's permission); with it, a version in review comes as an alert
  // (`version_submitted`). Who approves without it still sees the versions in review, read from the list of versions. The
  // versions need `workflows.view` too (the API reads them with it): they are shown only with both.
  const canSeeAlerts = session.hasPermission(EXECUTIONS_VIEW_PERMISSION);
  const canReadVersions = session.hasPermission(VIEW_PERMISSION);
  const needs = (
    <NeedsYou
      canSeeAlerts={canSeeAlerts}
      canApprove={!canSeeAlerts && canReadVersions && session.hasPermission(VERSIONS_APPROVE)}
      canPublish={canReadVersions && session.hasPermission(VERSIONS_PUBLISH)}
      onOpenVersion={onOpenVersion}
      onOpenExecution={onOpenExecution}
      onOpenAlerts={onOpenAlerts}
    />
  );
  if (!session.hasPermission(VIEW_PERMISSION)) {
    return <HomeFrame subtitle={null} action={null} workflows={null} needs={needs} />;
  }
  return <HomeWithWorkflows onOpenWorkflow={onOpenWorkflow} onOpenWorkflows={onOpenWorkflows} needs={needs} />;
}

function HomeWithWorkflows({ onOpenWorkflow, onOpenWorkflows, needs }: HomeScreenProps & { needs: ReactNode }) {
  const session = useSession();
  const list = useWorkflowList({ limit: RECENT_WORKFLOWS });
  const [creating, setCreating] = useState(false);
  const topButton = useRef<HTMLButtonElement>(null);
  const emptyButton = useRef<HTMLButtonElement>(null);
  const canEdit = session.hasPermission(WORKFLOWS_EDIT_PERMISSION);
  const recent = list.data?.slice(0, RECENT_WORKFLOWS);

  const newWorkflow = (place: 'top' | 'empty') => (
    <Button
      ref={place === 'top' ? topButton : emptyButton}
      variant={place === 'top' ? 'primary' : 'secondary'}
      size={place === 'top' ? 'default' : 'small'}
      disabledReason={canEdit ? undefined : NO_EDIT_REASON}
      showReason="beside"
      onClick={() => setCreating(true)}
    >
      Novo workflow
    </Button>
  );

  function created(workflow: Workflow) {
    setCreating(false);
    onOpenWorkflow?.(workflow.id);
  }

  let subtitle: string | null = null;
  if (recent !== undefined) subtitle = recent.length === 0 ? 'Nenhum workflow ainda' : count(recent.length);

  let body: ReactNode;
  if (list.isPending) {
    body = (
      <Loading label="Carregando workflows recentes">
        <Card as="div">
          <Skeleton width="60%" />
          <Skeleton width="40%" />
        </Card>
      </Loading>
    );
  } else if (recent === undefined) {
    const noPermission = list.error instanceof ApiError && list.error.code === 'no_permission';
    body = (
      <Notice
        type="error"
        title="Não foi possível carregar os workflows"
        actions={
          noPermission ? undefined : (
            <Button size="small" loading={list.isFetching} onClick={() => void list.refetch()}>
              Tentar de novo
            </Button>
          )
        }
      >
        {noPermission ? 'Você não tem permissão para ver os workflows deste cliente.' : 'A lista não respondeu. Tente de novo.'}
      </Notice>
    );
  } else if (recent.length === 0) {
    body = (
      <Card as="div">
        <EmptyState
          title="Nenhum workflow ainda"
          description={
            canEdit ? 'Crie o primeiro workflow para começar a calcular.' : 'Quem edita workflows no cliente ainda não criou nenhum.'
          }
          action={newWorkflow('empty')}
        />
      </Card>
    );
  } else {
    const now = new Date();
    body = (
      <Card as="div" padding="none">
        <ul className="fc-home-recent">
          {recent.map((workflow) => (
            <RecentRow key={workflow.id} workflow={workflow} now={now} onOpen={onOpenWorkflow} />
          ))}
        </ul>
        {onOpenWorkflows ? (
          <div className="fc-home-recent-all">
            <Button variant="ghost" size="small" onClick={onOpenWorkflows}>
              Ver todos os workflows
            </Button>
          </div>
        ) : null}
      </Card>
    );
  }

  return (
    <>
      <HomeFrame
        subtitle={subtitle}
        action={recent?.length === 0 ? null : newWorkflow('top')}
        workflows={body}
        needs={needs}
      />
      {creating ? (
        <NewWorkflowDialog
          onClose={() => setCreating(false)}
          onCreated={created}
          focusOnClose={() => topButton.current ?? emptyButton.current}
        />
      ) : null}
    </>
  );
}

function RecentRow({ workflow, now, onOpen }: { workflow: WorkflowSummary; now: Date; onOpen?: (id: string) => void }) {
  const { draft } = workflow;
  return (
    <li className="fc-home-recent-row">
      <div className="fc-home-recent-main">
        {onOpen ? (
          <button type="button" className="fc-home-recent-open" onClick={() => onOpen(workflow.id)}>
            {workflow.name}
          </button>
        ) : (
          <Text as="span" variant="heading-14">
            {workflow.name}
          </Text>
        )}
        <Text as="span" variant="label-13" emphasis="secondary">
          Rascunho · {blocks(draft.node_count)}
        </Text>
      </div>
      <Text as="span" variant="label-12" emphasis="tertiary" className="fc-home-recent-edited">
        editado por {workflow.updated_by.name} {relativeTime(workflow.updated_at, now)}
      </Text>
      {draft.problem_count > 0 ? <Badge tone="amber">{problems(draft.problem_count)}</Badge> : null}
    </li>
  );
}

interface HomeFrameProps {
  /** The line under the title. `null`: none yet (loading) or no access to workflows. */
  subtitle: string | null;
  /** "Novo workflow". `null`: the person cannot see workflows. */
  action: ReactNode;
  /** The content of "Workflows recentes". `null`: the section is not shown. */
  workflows: ReactNode;
  /** The content of "Precisa de você". */
  needs: ReactNode;
}

function HomeFrame({ subtitle, action, workflows, needs }: HomeFrameProps) {
  return (
    <div className="fc-home">
      <header className="fc-home-top">
        <div className="fc-home-title">
          <Text as="h1" variant="heading-24">
            Início
          </Text>
          {subtitle ? (
            <Text as="p" variant="label-14" emphasis="secondary">
              {subtitle}
            </Text>
          ) : null}
        </div>
        {action}
      </header>

      <section className="fc-home-section" aria-labelledby="fc-home-needs">
        <Text as="h2" variant="heading-16" id="fc-home-needs">
          Precisa de você
        </Text>
        {needs}
      </section>

      {workflows ? (
        <section className="fc-home-section" aria-labelledby="fc-home-workflows">
          <Text as="h2" variant="heading-16" id="fc-home-workflows">
            Workflows recentes
          </Text>
          {workflows}
        </section>
      ) : null}

      <section className="fc-home-section" aria-labelledby="fc-home-executions">
        <Text as="h2" variant="heading-16" id="fc-home-executions">
          Execuções recentes
        </Text>
        <Card as="div">
          <EmptyState
            title="Nenhuma execução ainda"
            description="Publique uma versão e execute o primeiro lote."
            action={
              <Button size="small" disabledReason={EXECUTIONS_REASON} showReason="beside">
                Executar lote
              </Button>
            }
          />
        </Card>
      </section>
    </div>
  );
}
