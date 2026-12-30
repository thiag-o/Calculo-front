import { Text } from '../../design-system';
import { parametersSummary } from '../list/format';
import { USES_STATE_TEXT, versionsText, warningTexts, type Dependent } from './messages';

/** The parameters, the versions and the warnings of a dependent: the same in the list and in the dialog. */
export function DependentSummary({ item, showState = false }: { item: Dependent; showState?: boolean }) {
  const parameters = parametersSummary(item.parameters);
  const versions = versionsText(item);
  return (
    <>
      {parameters ? (
        <Text as="p" variant="label-13" emphasis="secondary">
          {parameters}
        </Text>
      ) : null}
      {versions ? (
        <Text as="p" variant="label-13" emphasis="secondary">
          {versions}
        </Text>
      ) : null}
      {showState && item.uses_state ? (
        <Text as="p" variant="label-13" emphasis="secondary">
          {USES_STATE_TEXT}
        </Text>
      ) : null}
      {warningTexts(item).map((text) => (
        <Text key={text} as="p" variant="label-13">
          {text}
        </Text>
      ))}
    </>
  );
}
