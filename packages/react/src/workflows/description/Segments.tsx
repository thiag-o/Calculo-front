import { Text } from '../../design-system';
import type { DescriptionSegment } from './queries';

/**
 * One sentence made of segments: `text` as it comes, `code` (formulas and names, as written) in mono and `value` (already
 * in the Brazilian pattern, such as `1,10`) as plain text, never recalculated.
 */
export function Segments({ segments }: { segments: readonly DescriptionSegment[] }) {
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === 'code' ? (
          <Text key={index} as="code" variant="mono-13" className="fc-description-code">
            {segment.text}
          </Text>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}
