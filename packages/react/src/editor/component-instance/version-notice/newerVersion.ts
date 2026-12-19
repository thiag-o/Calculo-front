// What the notice of a new version reads (E12-28): the newest published version of the function, by the list of versions
// the properties already read (same cache key), compared with the one pinned in the instance. This is the same fact as the
// `newer_available` of the analysis (`latest_version` greater than `version`), taken from the list because the editor's
// draft context does not carry the analysis' `components` and the list also tells the date, the author and the message.
import { useComponentVersions, type ComponentVersion } from '../properties/queries';

/** The newest of the published and replaced versions (the list is newest first, but the number is what decides). */
export function latestVersion(versions: readonly ComponentVersion[]): ComponentVersion | null {
  let latest: ComponentVersion | null = null;
  for (const version of versions) if (latest === null || version.number > latest.number) latest = version;
  return latest;
}

/**
 * The version newer than the pinned one, or `null`: the instance has no version (the other notice says to publish), the list is
 * still loading or failed (the notice never blocks anything, so it only appears when it is sure), or the pinned one is the latest.
 */
export function useNewerVersion(workflowId: string, pinned: number | null): ComponentVersion | null {
  const versions = useComponentVersions(workflowId);
  if (pinned === null || !versions.data) return null;
  const latest = latestVersion(versions.data);
  return latest !== null && latest.number > pinned ? latest : null;
}
