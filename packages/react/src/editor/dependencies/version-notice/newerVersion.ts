// Whether the origin of a dependency has a newer published version (E13-45), from the `workflow_dependencies` of the analysis:
// no request of its own.
import { useDraftEditor } from '../../draft';

/**
 * The latest published version of the workflow of origin when it is newer than the pinned one, or `null`. The pinned number is
 * the one the definition has now, so the notice is gone right after **Atualizar para a v2** and undo brings it back. The
 * latest version is looked up by the workflow and not by the alias, so renaming the alias does not hide it.
 */
export function useNewerDependencyVersion(workflowId: string | null, pinned: number | null): number | null {
  const { workflowDependencies } = useDraftEditor();
  if (workflowId === null || pinned === null) return null;
  const usage = workflowDependencies.find((candidate) => candidate.workflow_id === workflowId && candidate.latest_version !== null);
  const latest = usage?.latest_version ?? null;
  return latest !== null && latest > pinned ? latest : null;
}
