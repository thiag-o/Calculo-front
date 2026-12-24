import { NewerVersionDotMark } from '../../component-instance/version-notice/marks';
import { useNewerDependencyVersion } from './newerVersion';
import type { ResultOrigin } from './resultOrigin';
import './version-notice.css';

/** The blue dot of a newer version of the origin (the one of the components); nothing when there is none. */
export function NewerDependencyDot({ workflowId, version }: { workflowId: string | null; version: number | null }) {
  const newer = useNewerDependencyVersion(workflowId, version);
  if (newer === null) return null;
  return (
    <span className="fc-dependencies-newer-dot">
      <NewerVersionDotMark latest={newer} />
    </span>
  );
}

/** "campanha · v1" with the dot, after the name of a source over a result (canvas and Camadas). */
export function ResultOriginMark({ origin }: { origin: ResultOrigin }) {
  // Short of room, the alias is cut and " · v1" stays; the whole text is in the title.
  const separator = origin.text.lastIndexOf(' · ');
  const alias = separator < 0 ? origin.text : origin.text.slice(0, separator);
  return (
    <span className="fc-dependencies-source-mark" title={origin.text}>
      <span className="fc-dependencies-source-mark-text">{alias}</span>
      {/* A real space, so the text is read whole; flex does not draw it, the margin of the version does. */}
      {separator < 0 ? null : ' '}
      {separator < 0 ? null : <span className="fc-dependencies-source-mark-version">{origin.text.slice(separator + 1)}</span>}
      <NewerDependencyDot workflowId={origin.workflowId} version={origin.version} />
    </span>
  );
}
