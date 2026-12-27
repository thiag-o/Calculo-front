import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type ReactNode } from 'react';
import { Button, Card, Loading, Notice, Skeleton, Text } from '../../design-system';
import { isSameSessionData, useSession } from '../../session';
import { TestRunPanel, type RenderTestTrace } from '../../test-cases';
import { WorkflowDiff } from '../description';
import { EDIT_PERMISSION, relativeTime } from '../list';
import { useWorkflow } from '../queries';
import { BackIcon } from './icons';
import {
  APPROVING_REASON,
  decisionErrorMessage,
  failingCount,
  failingReason,
  isNoPermission,
  isVersionNotFound,
  versionErrorMessage,
  versionLabel,
} from './messages';
import { PublishVersionDialog } from './PublishVersionDialog';
import { useApproveVersion, useWorkflowVersion, VERSIONS_APPROVE, VERSIONS_PUBLISH, type WorkflowVersion } from './queries';
import { ReturnVersionDialog } from './ReturnVersionDialog';
import { SimulateVersion } from './SimulateVersion';
import { TestChanges } from './TestChanges';
import { VersionStatusBadge } from './VersionStatusBadge';
import './versions.css';

/** Permission to run a simulation; with it or with `workflows.edit`, the version offers **Calcular** (E10-30, ADR 0046 of the back). */
const SIMULATIONS_RUN = 'simulations.run';
/** Permission to follow the executions: without it, a simulation is created but its panel does not open. */
const EXECUTIONS_VIEW = 'executions.view';

/** What `renderVersionUnitRun` receives: the version on which **Calcular** runs (`POST …/versions/{number}/unit-runs`). */
export interface VersionUnitRunProps {
  workflowId: string;
  version: number;
}

/**
 * Draws **Calcular** on a version. The panel belongs to the editor (the `RecordRunPanel`), which depends on this vertical, so
 * the module hands it in (ADR 0050).
 */
export type RenderVersionUnitRun = (props: VersionUnitRunProps) => ReactNode;

export interface VersionScreenProps {
  workflowId: string;
  /** The number of the version (`/workflows/:id/versions/:number` in the module). */
  number: number;
  /** Back to the list of versions. */
  onBack: () => void;
  /** **Calcular** on the version, drawn by the editor; without it the screen has no Calcular. */
  renderUnitRun?: RenderVersionUnitRun;
  /** Draws the trace of a test in **Ver trace**; without it there is no **Ver trace**. */
  renderTestTrace?: RenderTestTrace;
  /**
   * Opens the panel of an execution (`/executions/:id`, a module route). With it, the screen offers **Simular** (with
   * `simulations.run` or `workflows.edit`) and opens the panel of the new simulation.
   */
  onOpenExecution?: (id: string) => void;
  /** Opens a workflow named in "O que muda", at the version of the sentence; without it, the name is plain text. */
  onOpenWorkflow?: (id: string, version: number | null) => void;
}

/**
 * The screen of a version, where it is reviewed (E10-30; design §12): "Versão 2" with the badge and the message, who sent it,
 * when and against which version, and the decision (who, when, the reason of a return). The actions follow the state and the
 * permissions: in review, **Aprovar** (main; disabled with the reason while a test fails) and **Devolver** (with the reason),
 * with `versions.approve`; approved, **Publicar versão** with its confirmation, with `versions.publish`. Below, the tests of
 * the version (the panel of `test-cases`, with **Rodar testes**), what changes (the text diff and the tests that changed, the
 * client's with the expected output changed in highlight) and **Calcular**. The `409` of a decision show the API text and the
 * screen is read again. Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function VersionScreen({ workflowId, number, onBack, renderUnitRun, renderTestTrace, onOpenExecution, onOpenWorkflow }: VersionScreenProps) {
  const query = useWorkflowVersion(workflowId, number);
  const version = query.data;
  const back = (
    <Button variant="ghost" size="small" icon={<BackIcon size={14} />} onClick={onBack} className="fc-versions-back">
      Voltar para versões
    </Button>
  );

  if (!version && query.isError) {
    const notFound = isVersionNotFound(query.error);
    return (
      <Frame back={back} title={`Versão ${number}`}>
        <Notice
          type="error"
          title={notFound ? 'Versão não encontrada' : 'Não foi possível abrir a versão'}
          actions={
            notFound ? (
              <Button size="small" onClick={onBack}>
                Voltar para versões
              </Button>
            ) : isNoPermission(query.error) ? undefined : (
              <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
                Tentar de novo
              </Button>
            )
          }
        >
          {versionErrorMessage(query.error)}
        </Notice>
      </Frame>
    );
  }

  if (!version) {
    return (
      <Frame back={back} title={`Versão ${number}`}>
        <Loading label="Carregando a versão">
          <div className="fc-version-loading">
            <Skeleton width="50%" />
            <Skeleton width="30%" />
            {Array.from({ length: 2 }, (_, index) => (
              <div key={index} className="fc-version-loading-box">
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
    <LoadedVersion
      version={version}
      back={back}
      renderUnitRun={renderUnitRun}
      renderTestTrace={renderTestTrace}
      onOpenExecution={onOpenExecution}
      onOpenWorkflow={onOpenWorkflow}
    />
  );
}

type OpenDialog = 'return' | 'publish' | null;
type Done = 'approved' | 'returned' | 'published' | 'simulated' | null;

const DONE_TEXT: Record<Exclude<Done, null>, (label: string) => string> = {
  approved: (label) => `A ${label} foi aprovada.`,
  returned: (label) => `A ${label} foi devolvida para quem enviou.`,
  published: (label) => `A ${label} foi publicada. Os lotes e os agendamentos passam a rodar com ela.`,
  simulated: (label) => `A simulação da ${label} foi criada. Você não tem permissão para acompanhar as execuções.`,
};

function LoadedVersion({
  version,
  back,
  renderUnitRun,
  renderTestTrace,
  onOpenExecution,
  onOpenWorkflow,
}: {
  version: WorkflowVersion;
  back: ReactNode;
  renderUnitRun?: RenderVersionUnitRun;
  renderTestTrace?: RenderTestTrace;
  onOpenExecution?: (id: string) => void;
  onOpenWorkflow?: (id: string, version: number | null) => void;
}) {
  const session = useSession();
  const workflowId = version.workflow_id;
  const label = versionLabel(version.number);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [done, setDone] = useState<Done>(null);
  const queryClient = useQueryClient();
  const approve = useApproveVersion(workflowId, version.number);
  const heading = useRef<HTMLHeadingElement>(null);
  const returnButton = useRef<HTMLButtonElement>(null);
  const publishButton = useRef<HTMLButtonElement>(null);

  const canApprove = session.hasPermission(VERSIONS_APPROVE);
  const canPublish = session.hasPermission(VERSIONS_PUBLISH);
  const canRun = session.hasPermission(SIMULATIONS_RUN) || session.hasPermission(EDIT_PERMISSION);
  const canCalculate = renderUnitRun !== undefined && canRun;
  // A workflow função does not run alone, so it has nothing to simulate (E12-24). While its type loads, **Simular** waits: it
  // would flash and go away. A workflow that could not be read keeps it: the API answers `function_not_runnable` if it is one.
  const workflow = useWorkflow(workflowId);
  const isBatchOrUnknown = !workflow.isPending && workflow.data?.kind !== 'function';
  const canSimulate = onOpenExecution !== undefined && canRun && isBatchOrUnknown;
  const canViewExecutions = session.hasPermission(EXECUTIONS_VIEW);
  const failing = failingCount(version);
  // After a decision its button goes away: the focus goes back to the title.
  const focusBack = (button: { current: HTMLButtonElement | null }) => () => button.current ?? heading.current;

  // **Simular** (secondary) comes before the decision of the state, whose action is the main one.
  const simulateAction = canSimulate ? (
    <SimulateVersion
      workflowId={workflowId}
      version={version.number}
      onSimulated={(simulation) => (canViewExecutions ? onOpenExecution(simulation.id) : setDone('simulated'))}
    />
  ) : null;
  let decision: ReactNode = null;
  if (version.status === 'in_review' && canApprove) {
    decision = (
      <>
        <Button
          ref={returnButton}
          disabledReason={approve.isPending ? APPROVING_REASON : undefined}
          onClick={() => {
            setDone(null);
            setDialog('return');
          }}
        >
          Devolver
        </Button>
        <Button
          variant="primary"
          loading={approve.isPending}
          disabledReason={failing > 0 ? failingReason(failing) : undefined}
          showReason="beside"
          onClick={() => {
            setDone(null);
            approve.mutate(undefined, {
              // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) says nothing (ADR 0015).
              onSuccess: (_approved, _none, mark) => {
                if (!isSameSessionData(queryClient, mark)) return;
                setDone('approved');
                // **Aprovar** goes away with the review: the focus goes to the title, not to the end of the page.
                heading.current?.focus();
              },
            });
          }}
        >
          Aprovar
        </Button>
      </>
    );
  } else if (version.status === 'approved' && canPublish) {
    decision = (
      <Button
        ref={publishButton}
        variant="primary"
        onClick={() => {
          setDone(null);
          setDialog('publish');
        }}
      >
        Publicar versão
      </Button>
    );
  }

  return (
    <Frame
      back={back}
      title={`Versão ${version.number}`}
      headingRef={heading}
      badge={<VersionStatusBadge status={version.status} />}
      message={version.message}
      actions={
        simulateAction || decision ? (
          <>
            {simulateAction}
            {decision}
          </>
        ) : null
      }
    >
      {approve.error ? (
        <Notice type="error" title="Não foi possível aprovar a versão">
          {decisionErrorMessage(approve.error)}
        </Notice>
      ) : null}
      {done ? <Notice type="success">{DONE_TEXT[done](label)}</Notice> : null}

      <VersionDetails version={version} />

      <Section title="Testes">
        <TestRunPanel workflowId={workflowId} target={{ kind: 'version', number: version.number }} renderTrace={renderTestTrace} />
      </Section>

      <Section title="O que muda">
        <WorkflowDiff
          workflowId={workflowId}
          target={{ kind: 'version', number: version.number }}
          onOpenWorkflow={onOpenWorkflow}
        >
          {(diff) => <TestChanges tests={diff.tests} />}
        </WorkflowDiff>
      </Section>

      {canCalculate ? <Section title="Calcular">{renderUnitRun({ workflowId, version: version.number })}</Section> : null}

      {dialog === 'return' ? (
        <ReturnVersionDialog
          version={version}
          focusOnClose={focusBack(returnButton)}
          onClose={() => setDialog(null)}
          onReturned={() => {
            setDialog(null);
            setDone('returned');
          }}
        />
      ) : null}
      {dialog === 'publish' ? (
        <PublishVersionDialog
          version={version}
          focusOnClose={focusBack(publishButton)}
          onClose={() => setDialog(null)}
          onPublished={() => {
            setDialog(null);
            setDone('published');
          }}
        />
      ) : null}
    </Frame>
  );
}

/** Who sent the version, against which one, and what happened to it (estilos.md §7.6: label / value pairs). */
function VersionDetails({ version }: { version: WorkflowVersion }) {
  const now = new Date();
  const when = (name: string, at: string) => `${name} · ${relativeTime(at, now)}`;
  const pairs: { label: string; value: ReactNode }[] = [
    { label: 'Enviada por', value: when(version.submitted_by.name, version.submitted_at) },
    {
      label: 'Base',
      value: version.base_version === null ? 'primeira versão, sem outra publicada' : `contra a ${versionLabel(version.base_version)}`,
    },
  ];
  if (version.decision) {
    pairs.push({
      label: version.decision.kind === 'approved' ? 'Aprovada por' : 'Devolvida por',
      value: when(version.decision.by.name, version.decision.at),
    });
    if (version.decision.kind === 'returned' && version.decision.reason) {
      pairs.push({ label: 'Motivo da devolução', value: version.decision.reason });
    }
  }
  if (version.published_by && version.published_at) {
    pairs.push({ label: 'Publicada por', value: when(version.published_by.name, version.published_at) });
  }
  if (version.superseded_by !== null && version.superseded_at) {
    pairs.push({ label: 'Substituída', value: `pela ${versionLabel(version.superseded_by)} · ${relativeTime(version.superseded_at, now)}` });
  }
  return (
    <Card>
      <dl className="fc-version-details">
        {pairs.map((pair) => (
          <div key={pair.label} className="fc-version-detail">
            <dt className="fc-label-13 fc-text-secondary">{pair.label}</dt>
            <dd className="fc-label-14 fc-versions-wrap">{pair.value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section className="fc-versions-section" aria-labelledby={titleId}>
      <Text as="h2" variant="heading-16" id={titleId} className="fc-versions-heading">
        {title}
      </Text>
      {children}
    </section>
  );
}

/** The page title (h1) "Versão 2", the same in every state, with "Voltar para versões" above it and the actions on the right. */
function Frame({
  back,
  title,
  headingRef,
  badge,
  message,
  actions,
  children,
}: {
  back: ReactNode;
  title: string;
  headingRef?: { current: HTMLHeadingElement | null };
  badge?: ReactNode;
  message?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="fc-versions">
      {back}
      <header className="fc-versions-top">
        <div className="fc-versions-title">
          <div className="fc-versions-line">
            <h1 ref={headingRef} tabIndex={-1} className="fc-text fc-heading-32 fc-versions-heading">
              {title}
            </h1>
            {badge}
          </div>
          {message ? (
            <Text as="p" variant="copy-14" emphasis="secondary" className="fc-versions-heading fc-versions-wrap">
              {message}
            </Text>
          ) : null}
        </div>
        {actions ? <div className="fc-versions-actions">{actions}</div> : null}
      </header>
      {children}
    </div>
  );
}
