import { Text } from '../../design-system';
import type { DescriptionSegment } from './queries';

/**
 * One sentence made of segments: `text` as it comes, `code` (formulas and names, as written) in mono and `value` (already
 * in the Brazilian pattern, such as `1,10`) as plain text, never recalculated. A `link` (the name of a component or of a
 * dependency, C10) calls `onOpenWorkflow` with that workflow and the version of the segment; without it, it is plain text.
 */
export function Segments({
  segments,
  onOpenWorkflow,
}: {
  segments: readonly DescriptionSegment[];
  onOpenWorkflow?: (id: string, version: number | null) => void;
}) {
  return (
    <>
      {segments.map((segment, index) => {
        if (segment.kind === 'code') {
          return (
            <Text key={index} as="code" variant="mono-13" className="fc-description-code">
              {segment.text}
            </Text>
          );
        }
        const { workflow_id: target } = segment;
        if (segment.kind === 'link' && target !== null && onOpenWorkflow) {
          return (
            <button key={index} type="button" className="fc-description-link" onClick={() => onOpenWorkflow(target, segment.version)}>
              {segment.text}
            </button>
          );
        }
        return <span key={index}>{segment.text}</span>;
      })}
    </>
  );
}
