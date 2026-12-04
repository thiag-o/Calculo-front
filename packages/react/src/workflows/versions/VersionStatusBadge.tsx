import { Badge, type BadgeProps, type BadgeTone } from '../../design-system';
import { STATUS_LABEL } from './messages';
import type { VersionStatus } from './queries';

const STATUS_TONE: Record<VersionStatus, BadgeTone> = {
  in_review: 'blue',
  approved: 'green',
  published: 'green',
  superseded: 'gray',
  returned: 'gray',
};

export interface VersionStatusBadgeProps extends Omit<BadgeProps, 'tone' | 'children'> {
  status: VersionStatus;
}

/**
 * The state of a version as a badge (estilos.md §7.4): "Em revisão" blue, "Aprovada" and "Publicada" green, "Substituída" and
 * "Devolvida" neutral. For the list of versions, the screen of a version, the editor, the Overview and Revisões.
 */
export function VersionStatusBadge({ status, ...rest }: VersionStatusBadgeProps) {
  return (
    <Badge tone={STATUS_TONE[status]} {...rest}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}
