// How a newer version looks (E12-28): the badge and the dot, told only the number. The component instances and the
// dependencies of a workflow (E13-45) each find that number in the analysis and draw it with these.
import { Badge } from '../../../design-system';
import { NewerVersionIcon } from './icons';
import { newerBadgeText } from './messages';
import './version-notice.css';

/** "v2 disponível": the blue informative badge (estilos §7.4), icon and text. */
export function NewerVersionBadgeMark({ latest }: { latest: number }) {
  return (
    <Badge tone="blue" className="fc-newer-badge">
      <NewerVersionIcon size={12} />
      {newerBadgeText(latest)}
    </Badge>
  );
}

/** The blue dot: no text of its own; the name for screen readers is "v2 disponível". */
export function NewerVersionDotMark({ latest }: { latest: number }) {
  return <span className="fc-newer-dot" role="img" aria-label={newerBadgeText(latest)} />;
}
