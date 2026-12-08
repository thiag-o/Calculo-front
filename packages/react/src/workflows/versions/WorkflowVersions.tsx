import { useId, type ReactNode } from 'react';
import { Button, Card, EmptyState, Loading, Notice, Skeleton, Text } from '../../design-system';
import { useSession } from '../../session';
import { useDescription } from '../description';
import { relativeTime } from '../list';
import { useWorkflow, type Workflow } from '../queries';
import { BackIcon, VersionIcon } from './icons';
import { isNoPermission, listErrorMessage, testsSummary, versionLabel } from './messages';
import { useWorkflowVersions, type WorkflowVersion } from './queries';
import { VersionStatusBadge } from './VersionStatusBadge';
import './versions.css';

/** Permission to read the configuration audit, where "Ver histórico na auditoria" goes (E10-34). */
const AUDIT_VIEW = 'audit.view';

export interface WorkflowVersionsProps {
  /** The workflow (`/workflows/:id/versions` in the module). */
  workflowId: string;
  /** Opens the screen of a version (`/workflows/:id/versions/:number`). */
  onOpenVersion: (number: number) => void;
  /** Back to the workflow Overview. */
  onBack: () => void;
  /** Opens the editor: the action of the empty list ("Envie o rascunho para revisão no editor."). */
  onOpenEditor: () => void;
  /** Opens the Description of the workflow (`/workflows/:id/description`). With it, the published version offers **Ver descrição**. */
  onOpenDescription?: () => void;
  /** Opens the configuration audit filtered by the workflow. With it and `audit.view`, the screen offers **Ver histórico na auditoria**. */
  onOpenAudit?: () => void;
}

/**
 * The versions of a workflow (E10-30; estilos.md §7.6, "lista estilo deploys"): on top, the published version in summary
 * (number, message, who published and when, the objective of its description) with **Ver descrição**; below, every version,
 * newest first, with the number in mono, the message, the state badge, who sent it and when, and how many tests passed. A row
 * opens the screen of the version. The four states of estilos.md §14 and **Carregar mais**. Needs `ApiProvider`,
 * `QueryClientProvider` and `FluxoRoot`.
 */
export function WorkflowVersions({ workflowId, onOpenVersion, onBack, onOpenEditor, onOpenDescription, onOpenAudit }: WorkflowVersionsProps) {
  const session = useSession();
  const workflow = useWorkflow(workflowId);
  const canOpenAudit = onOpenAudit !== undefined && session.hasPermission(AUDIT_VIEW);

  return (
    <div className="fc-versions">
      <Button variant="ghost" size="small" icon={<BackIcon size={14} />} onClick={onBack} className="fc-versions-back">
        Voltar para a visão geral
      </Button>
      <header className="fc-versions-top">
        <div className="fc-versions-title">
          <Text as="h1" variant="heading-32" className="fc-versions-heading">
            Versões
          </Text>
          {workflow.data ? (
            <Text as="p" variant="copy-14" emphasis="secondary" className="fc-versions-heading">
              {workflow.data.name}
            </Text>
          ) : null}
        </div>
        {canOpenAudit ? <Button onClick={onOpenAudit}>Ver histórico na auditoria</Button> : null}
      </header>
      {workflow.data?.published_version ? (
        <PublishedSummary workflow={workflow.data} onOpenDescription={onOpenDescription} />
      ) : null}
      <VersionList workflowId={workflowId} onOpenVersion={onOpenVersion} onOpenEditor={onOpenEditor} />
    </div>
  );
}

/** The published version on top of the list (design §12): "v2" and the message, who published it and when, and the objective of its description. */
function PublishedSummary({ workflow, onOpenDescription }: { workflow: Workflow; onOpenDescription?: () => void }) {
  const published = workflow.published_version!;
  // The description of the published version only adds its objective; failing here leaves the summary without it.
  const description = useDescription(workflow.id, { kind: 'version', number: published.number });
  const objective = description.data?.objective;
  return (
    <Section title="Versão em produção">
      <Card className="fc-versions-published">
        <div className="fc-versions-published-text">
          <div className="fc-versions-line">
            <Text variant="mono-13" medium>
              {versionLabel(published.number)}
            </Text>
            <Text variant="label-14" className="fc-versions-wrap">
              {published.message}
            </Text>
          </div>
          <Text as="p" variant="label-13" emphasis="secondary" className="fc-versions-wrap">
            {`publicada por ${published.published_by.name} ${relativeTime(published.published_at, new Date())}`}
          </Text>
          {objective ? (
            <Text as="p" variant="copy-14" className="fc-versions-wrap">
              {objective}
            </Text>
          ) : null}
        </div>
        {onOpenDescription ? (
          <Button size="small" onClick={onOpenDescription}>
            Ver descrição
          </Button>
        ) : null}
      </Card>
    </Section>
  );
}

function VersionList({ workflowId, onOpenVersion, onOpenEditor }: { workflowId: string; onOpenVersion: (number: number) => void; onOpenEditor: () => void }) {
  const query = useWorkflowVersions(workflowId);
  const versions = query.data;

  let content: ReactNode;
  if (!versions && query.isError) {
    content = (
      <Notice
        type="error"
        title="Não foi possível carregar as versões"
        actions={
          isNoPermission(query.error) ? undefined : (
            <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
              Tentar de novo
            </Button>
          )
        }
      >
        {listErrorMessage(query.error)}
      </Notice>
    );
  } else if (!versions) {
    content = (
      <Loading label="Carregando as versões">
        <Card padding="none">
          <ul className="fc-versions-list" aria-hidden="true">
            {Array.from({ length: 3 }, (_, index) => (
              <li key={index} className="fc-versions-row fc-versions-row-loading">
                <Skeleton width="45%" />
                <Skeleton width="25%" />
              </li>
            ))}
          </ul>
        </Card>
      </Loading>
    );
  } else if (versions.length === 0) {
    content = (
      <Card>
        <EmptyState
          icon={<VersionIcon />}
          title="Nenhuma versão ainda"
          description="Envie o rascunho para revisão no editor."
          action={
            <Button size="small" onClick={onOpenEditor}>
              Abrir editor
            </Button>
          }
        />
      </Card>
    );
  } else {
    const now = new Date();
    content = (
      <>
        <Card padding="none">
          <ul className="fc-versions-list">
            {versions.map((version) => (
              <li key={version.number}>
                <VersionRow version={version} now={now} onOpen={() => onOpenVersion(version.number)} />
              </li>
            ))}
          </ul>
        </Card>
        {query.isError ? (
          <Notice
            type="error"
            title={query.isFetchNextPageError ? 'Não foi possível carregar mais versões' : 'Não foi possível atualizar as versões'}
            actions={
              <Button
                size="small"
                loading={query.isFetching}
                onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}
              >
                Tentar de novo
              </Button>
            }
          >
            {listErrorMessage(query.error)}
          </Notice>
        ) : query.hasNextPage ? (
          <Button className="fc-versions-more" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
            Carregar mais
          </Button>
        ) : null}
      </>
    );
  }

  return <Section title="Todas as versões">{content}</Section>;
}

/** One row (estilos.md §7.6): "v2" in mono and the message, who sent it and when below; the badge and the tests on the right. */
function VersionRow({ version, now, onOpen }: { version: WorkflowVersion; now: Date; onOpen: () => void }) {
  return (
    <button type="button" className="fc-versions-row" onClick={onOpen}>
      <span className="fc-versions-row-main">
        <span className="fc-versions-line">
          <Text variant="mono-13" medium>
            {versionLabel(version.number)}
          </Text>
          <Text variant="label-14" className="fc-versions-ellipsis">
            {version.message}
          </Text>
        </span>
        <Text variant="label-13" emphasis="secondary" className="fc-versions-ellipsis">
          {`${version.submitted_by.name} · ${relativeTime(version.submitted_at, now)}`}
        </Text>
      </span>
      <VersionStatusBadge status={version.status} />
      <Text variant="label-13" emphasis="secondary" className="fc-versions-row-tests">
        {testsSummary(version)}
        {version.test_run.total > 0 ? <span className="fc-visually-hidden"> testes passando</span> : null}
      </Text>
    </button>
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
