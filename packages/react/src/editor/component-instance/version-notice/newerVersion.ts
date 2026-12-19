// What the notice of a new version reads (E12-28): the `components` of the analysis (`useDraftEditor().components`), by the
// `node_id` of the instance. Only the strip also reads the list of versions, for the date, the author and the message.
import { useDraftEditor } from '../../draft';

/**
 * The latest published version of the function when it is newer than the one pinned in the instance, or `null`. The pinned number
 * is the one the definition has now, not the analysis' `version`: right after **Atualizar para a v2** the notice is gone without
 * waiting for the analysis, and undo brings it back. An instance with no pinned version has no notice (the other notice says
 * to publish), and one the analysis does not know yet (just added) has none until the next analysis.
 */
export function useNewerVersion(nodeId: string, pinned: number | null): number | null {
  const { components } = useDraftEditor();
  if (pinned === null) return null;
  const latest = components.find((usage) => usage.node_id === nodeId)?.latest_version ?? null;
  return latest !== null && latest > pinned ? latest : null;
}
