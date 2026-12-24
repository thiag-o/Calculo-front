import { NewerVersionBadgeMark, NewerVersionDotMark } from './marks';
import { useNewerVersion } from './newerVersion';

export interface NewerVersionProps {
  /** The instance (`node_id`): the analysis tells, by it, whether a newer version of its function is available. */
  nodeId: string;
  /** The version pinned in the instance now (`null` without one: nothing to compare). */
  version: number | null;
}

/**
 * "v2 disponível" on the instance (E12-28): the badge, from the analysis (no request of its own). Nothing when the pinned
 * version is the latest, when there is none or before the analysis knows the instance.
 */
export function NewerVersionBadge({ nodeId, version }: NewerVersionProps) {
  const newer = useNewerVersion(nodeId, version);
  return newer === null ? null : <NewerVersionBadgeMark latest={newer} />;
}

/**
 * The blue dot on the instance's item in Camadas (E12-28). It has no text of its own (the tree is read by its text): the
 * name for screen readers is "v2 disponível", as the problem icon has "1 problema".
 */
export function NewerVersionDot({ nodeId, version }: NewerVersionProps) {
  const newer = useNewerVersion(nodeId, version);
  return newer === null ? null : <NewerVersionDotMark latest={newer} />;
}
