import type { ReactNode } from 'react';
import { Badge, Button, Loading, Notice, Skeleton, Text, type BadgeTone } from '../../design-system';
import { loadErrorMessage } from './messages';
import { Segments } from './Segments';
import { useDescriptionDiff, type DescriptionDiff, type DescriptionTarget, type DiffChange } from './queries';

const KIND_LABEL: Record<DiffChange['kind'], string> = {
  added: 'Novo',
  removed: 'Removido',
  changed: 'Mudou',
  moved: 'Moveu',
};

// Neutral badge for every kind; the removed one is red only in the badge (the sentence stays in the text color).
const KIND_TONE: Record<DiffChange['kind'], BadgeTone> = {
  added: 'gray',
  removed: 'red',
  changed: 'gray',
  moved: 'gray',
};

/** The sections in the order of the description, with the title the API gives them there. */
const SECTION_ORDER: readonly { key: DiffChange['section']; title: string }[] = [
  { key: 'records', title: 'De onde vêm os registros' },
  { key: 'sources', title: 'Dados que complementam' },
  { key: 'parameters', title: 'Parâmetros' },
  { key: 'steps', title: 'Decisões e cálculos, em ordem' },
  { key: 'states', title: 'Estados' },
  { key: 'output', title: 'Saída' },
  { key: 'tests', title: 'Testes' },
];

/** Text of the diff with nothing to show. */
export const NO_CHANGES_MESSAGE = 'Nenhuma mudança no fluxo.';

/**
 * The sentences of a diff (E10-31): a list with the kind on the left ("Mudou", "Novo", "Removido", "Moveu", in a badge),
 * grouped by the section of the description. Without changes: "Nenhuma mudança no fluxo.". The tests that changed are in
 * `diff.tests`; the screen that shows them (the version) draws them.
 */
export function DiffList({
  changes,
  onOpenWorkflow,
}: {
  changes: readonly DiffChange[];
  onOpenWorkflow?: (id: string, version: number | null) => void;
}) {
  if (changes.length === 0) {
    return (
      <Text as="p" variant="copy-14" emphasis="secondary" className="fc-diff-empty">
        {NO_CHANGES_MESSAGE}
      </Text>
    );
  }
  return (
    <div className="fc-diff">
      {SECTION_ORDER.map(({ key, title }) => {
        const inSection = changes.filter((change) => change.section === key);
        if (inSection.length === 0) return null;
        return (
          <section key={key} className="fc-diff-section" aria-label={title}>
            <Text as="h3" variant="heading-14" className="fc-diff-section-title">
              {title}
            </Text>
            <ul className="fc-diff-list">
              {inSection.map((change, index) => (
                <li key={`${change.node_id ?? 'none'}-${index}`} className="fc-diff-change">
                  <Badge tone={KIND_TONE[change.kind]} className="fc-diff-kind">
                    {KIND_LABEL[change.kind]}
                  </Badge>
                  <Text as="span" variant="copy-14">
                    <Segments segments={change.segments} onOpenWorkflow={onOpenWorkflow} />
                  </Text>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export interface WorkflowDiffProps {
  workflowId: string;
  /** The draft (against the published version) or a version (against `against`, or its base). */
  target: DescriptionTarget;
  /** The version number on the other side; only for a version target. */
  against?: number;
  /** Draws what comes after the sentences once the diff is loaded (the version screen shows the changed tests here). */
  children?: (diff: DescriptionDiff) => ReactNode;
  /** Opens the Overview of a workflow named in a sentence. With it, the name is a link; without it, plain text. */
  onOpenWorkflow?: (id: string, version: number | null) => void;
}

/**
 * The text diff of a target, with its own four states: loading, error (with "Tentar de novo"), no change and the list.
 * Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function WorkflowDiff({ workflowId, target, against, children, onOpenWorkflow }: WorkflowDiffProps) {
  const query = useDescriptionDiff(workflowId, target, against);

  if (query.isError && !query.data) {
    return (
      <Notice
        type="error"
        title="Não foi possível carregar o que muda"
        actions={
          <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
            Tentar de novo
          </Button>
        }
      >
        {loadErrorMessage(query.error)}
      </Notice>
    );
  }
  if (!query.data) {
    return (
      <Loading label="Carregando o que muda">
        <div className="fc-diff-loading">
          <Skeleton width="60%" />
          <Skeleton width="45%" />
        </div>
      </Loading>
    );
  }
  return (
    <>
      <DiffList changes={query.data.changes} onOpenWorkflow={onOpenWorkflow} />
      {children?.(query.data)}
    </>
  );
}
