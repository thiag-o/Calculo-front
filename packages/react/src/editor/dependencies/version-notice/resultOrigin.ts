// The origin a source over a result shows beside its name (E13-45): "{apelido} · v1", the version pinned in the draft.
import type { DependencyDeclaration } from '../../definition';
import { resultOriginText } from './messages';

export interface ResultOrigin {
  /** "campanha · v1", "campanha · sem versão", or only the alias when no dependency declares it. */
  text: string;
  /** What the newer version is looked up by; `null` when the alias is not declared. */
  workflowId: string | null;
  version: number | null;
}

/** The origin of a source that reads the alias `dependency`; `null` for a source with a dataset (`dependency` absent or `null`). */
export function resultOrigin(
  dependencies: readonly DependencyDeclaration[] | undefined,
  dependency: string | null | undefined,
): ResultOrigin | null {
  if (!dependency) return null;
  const declared = dependencies?.find((candidate) => candidate.alias === dependency);
  return {
    text: resultOriginText(dependency, declared ? declared.version : undefined),
    workflowId: declared?.workflow_id ?? null,
    version: declared?.version ?? null,
  };
}
