import { Button, EmptyState, Notice, Skeleton, Text } from '../../design-system';
import { versionLabel } from '../versions';
import {
  NO_COMPONENTS_DESCRIPTION,
  NO_COMPONENTS_TITLE,
  countsText,
  isNoPermission,
  loadErrorMessage,
  noMatchTitle,
} from './messages';
import { useComponents, type ComponentSummary } from './queries';
import './tenant-functions.css';

export interface ComponentListProps {
  /** Part of the name to search for (`?name`). The dialog of the editor owns the search field. */
  name?: string;
  /** Called with the component the person chose. */
  onSelect: (component: ComponentSummary) => void;
}

const LOADING_ROWS = 3;

/**
 * The components of the tenant to choose from (E12-26, for "Inserir componente"): each item has the name, the objective, the
 * published version and "5 entradas · 2 saídas". Four states: loading, error (with "Tentar de novo"), empty (with or without
 * a search) and loaded, with "Mostrar mais" when there is another page. The editor receives it by render prop from the
 * module (ADR 0062). Needs `ApiProvider` and `QueryClientProvider`.
 */
export function ComponentList({ name, onSelect }: ComponentListProps) {
  const query = useComponents({ name });
  const search = name?.trim() ?? '';

  if (query.isError) {
    return (
      <Notice
        type="error"
        title="Não foi possível carregar os componentes"
        actions={
          isNoPermission(query.error) ? undefined : (
            <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
              Tentar de novo
            </Button>
          )
        }
      >
        {loadErrorMessage(query.error)}
      </Notice>
    );
  }

  if (query.isPending) {
    return (
      <div role="status" aria-label="Carregando os componentes" className="fc-component-list-loading">
        {Array.from({ length: LOADING_ROWS }, (_, index) => (
          <div key={index} className="fc-component-list-skeleton" aria-hidden="true">
            <Skeleton width="40%" />
            <Skeleton width="70%" />
          </div>
        ))}
      </div>
    );
  }

  const components = query.data ?? [];
  if (components.length === 0) {
    return search ? (
      <EmptyState title={noMatchTitle(search)} description="Confira o nome ou limpe a busca." />
    ) : (
      <EmptyState title={NO_COMPONENTS_TITLE} description={NO_COMPONENTS_DESCRIPTION} />
    );
  }

  return (
    <div className="fc-component-list" aria-busy={query.isPlaceholderData || undefined}>
      <ul className="fc-component-list-items" aria-label="Componentes">
        {components.map((component) => (
          <li key={component.workflow_id}>
            <button type="button" className="fc-component-list-item" onClick={() => onSelect(component)}>
              <span className="fc-component-list-name">
                <Text variant="label-14" medium>
                  {component.name}
                </Text>
                <Text variant="mono-13" emphasis="secondary">
                  {versionLabel(component.published_version.number)}
                </Text>
              </span>
              {component.objective ? (
                <Text variant="label-13" emphasis="secondary" className="fc-component-list-objective">
                  {component.objective}
                </Text>
              ) : null}
              <Text variant="label-13" emphasis="secondary">
                {countsText(component.inputs_count, component.outputs_count)}
              </Text>
            </button>
          </li>
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button size="small" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
          Mostrar mais
        </Button>
      ) : null}
    </div>
  );
}
