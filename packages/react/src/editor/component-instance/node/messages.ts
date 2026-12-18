// Texts of the component instance on the canvas (pt-BR; estilos §13, E12-33: one label per intention).
import type { DefinitionNode } from '../../definition';

/** The labels of the node's actions. `Expandir` and `Recolher` are the same words the group uses, without "grupo". */
export const EXPAND_ACTION = 'Expandir';
export const COLLAPSE_ACTION = 'Recolher';
export const OPEN_COMPONENT_ACTION = 'Abrir componente';

/** The type of the node beside its name (11px, tertiary) and in its accessible name. */
export const COMPONENT_KIND_LABEL = 'Componente';

/** The reference of an instance that has no version chosen yet (amber). */
export const NO_VERSION_TEXT = 'sem versão';

/** Why Expandir is disabled: there is no pinned version to read. */
export const NO_VERSION_REASON = 'Escolha uma versão do componente para ver o que há dentro.';

/** The note under the lock, above the nodes of the version (read only). */
export const READ_ONLY_NOTE = 'Para mudar, abra o componente.';

/** The four states of the expansion (estilos §14). */
export const EMPTY_VERSION_TEXT = 'Esta versão não tem blocos.';
export const LOAD_ERROR_FALLBACK = 'Não foi possível carregar os blocos desta versão.';
export const LOAD_ERROR_TITLE = 'Não foi possível ler a versão';
export const RETRY_LABEL = 'Tentar de novo';

/** "pontuacao@v1": the name of the function workflow and the pinned version. Without the name (still loading), just `v1`. */
export function referenceText(workflowName: string | null, version: number): string {
  return workflowName ? `${workflowName}@v${version}` : `v${version}`;
}

/** "1 problema", "3 problemas". */
export function componentProblemsText(count: number): string {
  return count === 1 ? '1 problema' : `${count.toLocaleString('pt-BR')} problemas`;
}

/**
 * The accessible name of an instance on the canvas: "Pontuação, Componente, versão 1, expandido, 1 problema" (or "sem
 * versão" when none was chosen).
 */
export function componentLabel(name: string, version: number | null, expanded: boolean, problems: number): string {
  return [
    name,
    COMPONENT_KIND_LABEL,
    version === null ? NO_VERSION_TEXT : `versão ${version}`,
    expanded ? 'expandido' : null,
    problems > 0 ? componentProblemsText(problems) : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/** The announcement after Expandir or Recolher. */
export function expandedText(name: string, expanded: boolean): string {
  return expanded ? `Componente ${name} expandido` : `Componente ${name} recolhido`;
}

/** The label of the list of nodes of the version, for screen readers. */
export function innerNodesLabel(name: string): string {
  return `Blocos de ${name}`;
}

/** The type of an inner node beside its name, as on the canvas blocks. */
export function innerKindLabel(node: DefinitionNode): string {
  switch (node.type) {
    case 'calculation':
      return 'Cálculo';
    case 'decision_table':
      return 'Tabela de Decisão';
    case 'source':
      return node.mode === 'multiple' ? 'Fonte Múltiplo' : node.mode === 'filter' ? 'Fonte Filtro' : 'Fonte Linear';
    case 'state':
      return 'Estado';
    case 'group':
      return 'Grupo';
    case 'component':
      return COMPONENT_KIND_LABEL;
  }
}

/** The category square of an inner node (estilos §2.4): a Fonte Múltiplo has its own. */
export function innerCategory(node: DefinitionNode): string {
  return node.type === 'source' && node.mode === 'multiple' ? 'multiple' : node.type;
}
