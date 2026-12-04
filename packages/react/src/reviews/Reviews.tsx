import { useId, type ReactNode } from 'react';
import { Button, Card, EmptyState, Loading, Notice, Skeleton, Text } from '../design-system';
import { useSession } from '../session';
import { VERSIONS_APPROVE, VERSIONS_PUBLISH, VersionStatusBadge, relativeTime, versionLabel } from '../workflows';
import { ReviewIcon } from './icons';
import { DECIDED_LIMIT, PUBLISH_ACTION, REVIEW_ACTION, isNoPermission, readErrorMessage, testsText } from './messages';
import { useReviews, type TenantVersion } from './queries';
import './reviews.css';

const IN_REVIEW = { status: ['in_review'] } as const;
const APPROVED = { status: ['approved'] } as const;
const DECIDED = { status: ['published', 'returned'] } as const;

export interface ReviewsProps {
  /** Opens the screen of a version (`/workflows/:id/versions/:number` in the module). */
  onOpenVersion: (workflowId: string, number: number) => void;
}

/** Who decided a decided version and when: who published it, or who returned it. */
function decidedBy(version: TenantVersion): { name: string; at: string; verb: string } | null {
  if (version.status === 'published' && version.published_by && version.published_at) {
    return { name: version.published_by.name, at: version.published_at, verb: 'publicada' };
  }
  if (version.status === 'returned' && version.decision) return { name: version.decision.by.name, at: version.decision.at, verb: 'devolvida' };
  return null;
}

/**
 * Revisões (E10-33; design §15), the tenant screen of the versions: **Em revisão** and **Aprovadas sem publicar** in the style
 * of the deploys (estilos.md §7.6), each row with the workflow, "v2" and the message, who sent it and when, and the summary of
 * the tests, and the action by permission (**Revisar versão** with `versions.approve`, **Publicar versão** with
 * `versions.publish`); **Decididas recentemente** below, the 20 last published or returned. Every row opens the screen of the
 * version. The four states of estilos.md §14. Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function Reviews({ onOpenVersion }: ReviewsProps) {
  const session = useSession();
  const inReview = useReviews(IN_REVIEW);
  const approved = useReviews(APPROVED);
  const decided = useReviews(DECIDED);
  const nothingWaiting = inReview.data?.length === 0 && approved.data?.length === 0;

  return (
    <div className="fc-reviews">
      <header className="fc-reviews-top">
        <Text as="h1" variant="heading-32" className="fc-reviews-heading">
          Revisões
        </Text>
        <Text as="p" variant="copy-14" emphasis="secondary" className="fc-reviews-heading">
          As versões dos workflows do tenant esperando uma decisão.
        </Text>
      </header>
      {nothingWaiting ? (
        <Card>
          <EmptyState
            icon={<ReviewIcon />}
            title="Nenhuma versão esperando revisão"
            description="Quando alguém enviar um rascunho para revisão, a versão aparece aqui."
          />
        </Card>
      ) : (
        <>
          <Section
            title="Em revisão"
            query={inReview}
            action={session.hasPermission(VERSIONS_APPROVE) ? REVIEW_ACTION : undefined}
            empty="Nenhuma versão em revisão."
            onOpenVersion={onOpenVersion}
          />
          <Section
            title="Aprovadas sem publicar"
            query={approved}
            action={session.hasPermission(VERSIONS_PUBLISH) ? PUBLISH_ACTION : undefined}
            empty="Nenhuma versão aprovada esperando publicação."
            onOpenVersion={onOpenVersion}
          />
        </>
      )}
      <Section
        title="Decididas recentemente"
        query={decided}
        empty="Nenhuma versão publicada ou devolvida ainda."
        onOpenVersion={onOpenVersion}
        limit={DECIDED_LIMIT}
      />
    </div>
  );
}

interface SectionProps {
  title: string;
  query: ReturnType<typeof useReviews>;
  /** The label of the action of each row; without it (no permission, or the decided section) the row has no action. */
  action?: string;
  empty: string;
  onOpenVersion: (workflowId: string, number: number) => void;
  /** Shows only this many rows and no **Carregar mais** (the decided section). */
  limit?: number;
}

function Section({ title, query, action, empty, onOpenVersion, limit }: SectionProps) {
  const titleId = useId();
  const all = query.data;
  const versions = all && limit !== undefined ? all.slice(0, limit) : all;

  let content: ReactNode;
  if (!versions && query.isError) {
    content = (
      <Notice
        type="error"
        title={`Não foi possível carregar: ${title.toLocaleLowerCase('pt-BR')}`}
        actions={
          isNoPermission(query.error) ? undefined : (
            <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
              Tentar de novo
            </Button>
          )
        }
      >
        {readErrorMessage(query.error)}
      </Notice>
    );
  } else if (!versions) {
    content = (
      <Loading label={`Carregando: ${title.toLocaleLowerCase('pt-BR')}`}>
        <Card padding="none">
          <ul className="fc-reviews-list" aria-hidden="true">
            {Array.from({ length: 2 }, (_, index) => (
              <li key={index} className="fc-reviews-item fc-reviews-item-loading">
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
      <Text as="p" variant="copy-14" emphasis="secondary" className="fc-reviews-heading">
        {empty}
      </Text>
    );
  } else {
    const now = new Date();
    content = (
      <>
        <Card padding="none">
          <ul className="fc-reviews-list">
            {versions.map((version) => (
              <li key={`${version.workflow_id}:${version.number}`} className="fc-reviews-item">
                <Row version={version} now={now} onOpen={() => onOpenVersion(version.workflow_id, version.number)} />
                {action ? (
                  <Button
                    size="small"
                    aria-label={`${action}: ${version.workflow.name}, ${versionLabel(version.number)}`}
                    onClick={() => onOpenVersion(version.workflow_id, version.number)}
                  >
                    {action}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
        {query.isError ? (
          <Notice
            type="error"
            title="Não foi possível carregar mais versões"
            actions={
              <Button size="small" loading={query.isFetching} onClick={() => void query.fetchNextPage()}>
                Tentar de novo
              </Button>
            }
          >
            {readErrorMessage(query.error)}
          </Notice>
        ) : limit === undefined && query.hasNextPage ? (
          <Button className="fc-reviews-more" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
            Carregar mais
          </Button>
        ) : null}
      </>
    );
  }

  return (
    <section className="fc-reviews-section" aria-labelledby={titleId}>
      <Text as="h2" variant="heading-16" id={titleId} className="fc-reviews-heading">
        {title}
      </Text>
      {content}
    </section>
  );
}

/** One row (estilos.md §7.6): the workflow, then "v2" in mono and the message, then who sent it and when; the tests on the right. */
function Row({ version, now, onOpen }: { version: TenantVersion; now: Date; onOpen: () => void }) {
  const decision = decidedBy(version);
  return (
    <button type="button" className="fc-reviews-row" onClick={onOpen}>
      <span className="fc-reviews-row-main">
        <Text variant="heading-14" className="fc-reviews-ellipsis">
          {version.workflow.name}
        </Text>
        <span className="fc-reviews-line">
          <Text variant="mono-13" medium>
            {versionLabel(version.number)}
          </Text>
          <Text variant="label-14" className="fc-reviews-ellipsis">
            {version.message}
          </Text>
        </span>
        <Text variant="label-13" emphasis="secondary" className="fc-reviews-ellipsis">
          {decision
            ? `enviada por ${version.submitted_by.name} · ${decision.verb} por ${decision.name} ${relativeTime(decision.at, now)}`
            : `enviada por ${version.submitted_by.name} ${relativeTime(version.submitted_at, now)}`}
        </Text>
      </span>
      {decision ? <VersionStatusBadge status={version.status} /> : <span />}
      <Text variant="label-13" emphasis="secondary" className="fc-reviews-row-tests">
        {testsText(version)}
      </Text>
    </button>
  );
}
