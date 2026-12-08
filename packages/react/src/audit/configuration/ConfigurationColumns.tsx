import { Button, Status, Text } from '../../design-system';
import type { TableColumn } from '../../design-system';
import { dateTime } from '../access';
import { entityName, kindPresentation, shortId } from './eventTypes';
import type { ConfigurationEvent } from './queries';
import { shortDateTime } from './shortDate';

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return (first + last).toLocaleUpperCase('pt-BR');
}

/** The columns of the list of events; "Ver detalhe" hands the event and the button (who gets the focus back) to `onOpenDetail`. */
export function configurationColumns(
  onOpenDetail: (event: ConfigurationEvent, trigger: HTMLElement) => void,
): readonly TableColumn<ConfigurationEvent>[] {
  return [
    {
      key: 'when',
      title: 'Quando',
      width: '112px',
      skeletonWidth: 88,
      cell: (event) => (
        <Text variant="label-14" className="fc-config-number" title={dateTime(event.occurred_at)}>
          {shortDateTime(event.occurred_at)}
        </Text>
      ),
    },
    {
      key: 'who',
      title: 'Quem',
      skeletonWidth: 140,
      cell: (event) =>
        event.user ? (
          <span className="fc-config-person">
            <span className="fc-config-avatar" aria-hidden="true">
              {initials(event.user.name)}
            </span>
            <Text variant="label-14" className="fc-config-wrap">
              {event.user.name}
            </Text>
          </span>
        ) : (
          <Text variant="label-14" emphasis="secondary">
            Pessoa removida
          </Text>
        ),
    },
    {
      key: 'event',
      title: 'Evento',
      skeletonWidth: 160,
      cell: (event) => {
        const kind = kindPresentation(event.type);
        return <Status tone={kind.tone}>{kind.label}</Status>;
      },
    },
    {
      key: 'entity',
      title: 'Entidade',
      skeletonWidth: 180,
      cell: (event) => (
        <Text variant="label-14" className="fc-config-wrap">
          {entityName(event.entity)}
          {' · '}
          {event.entity_label ? (
            event.entity_label
          ) : (
            <Text variant="mono-13" as="span">
              {shortId(event.entity_id)}
            </Text>
          )}
        </Text>
      ),
    },
    {
      key: 'actions',
      title: 'Detalhe',
      hiddenTitle: true,
      align: 'end',
      skeletonWidth: 88,
      cell: (event) => (
        <Button
          size="small"
          variant="secondary"
          aria-label={`Ver detalhe: ${kindPresentation(event.type).label}, ${shortDateTime(event.occurred_at)}`}
          onClick={(click) => onOpenDetail(event, click.currentTarget)}
        >
          Ver detalhe
        </Button>
      ),
    },
  ];
}
