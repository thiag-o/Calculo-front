import { Text } from '../../design-system';
import { Segments } from './Segments';
import type { Description } from './queries';

type Item = Description['sections'][number]['items'][number];

function DescriptionItemView({ item, depth, onOpenWorkflow }: { item: Item; depth: number; onOpenWorkflow?: (id: string, version: number | null) => void }) {
  return (
    <li className="fc-description-item">
      <Text as="span" variant="label-14" medium className="fc-description-item-title">
        {item.title}
      </Text>
      {item.lines.length > 0 ? (
        <ul className="fc-description-lines">
          {item.lines.map((line, index) => (
            <li key={index} className="fc-description-line">
              <Text as="span" variant="copy-14">
                <Segments segments={line} onOpenWorkflow={onOpenWorkflow} />
              </Text>
            </li>
          ))}
        </ul>
      ) : null}
      {item.children.length > 0 ? (
        <ul className="fc-description-children" data-depth={depth + 1}>
          {item.children.map((child, index) => (
            <DescriptionItemView
              key={child.node_id ?? index}
              item={child}
              depth={depth + 1}
              onOpenWorkflow={onOpenWorkflow}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * The generated description (E10-31): the objective on top and the sections the API sent, in its order, each with its
 * items and the children of an item (the blocks of a group) indented.
 */
export function DescriptionView({
  description,
  onOpenWorkflow,
}: {
  description: Description;
  onOpenWorkflow?: (id: string, version: number | null) => void;
}) {
  return (
    <article className="fc-description">
      {description.objective ? (
        <Text as="p" variant="copy-14" className="fc-description-objective">
          {description.objective}
        </Text>
      ) : null}
      {description.sections.map((section) => (
        <section key={section.key} className="fc-description-section" aria-labelledby={`fc-description-${section.key}`}>
          <Text as="h2" variant="heading-16" id={`fc-description-${section.key}`} className="fc-description-section-title">
            {section.title}
          </Text>
          <ul className="fc-description-items">
            {section.items.map((item, index) => (
              <DescriptionItemView
                key={item.node_id ?? `${section.key}-${index}`}
                item={item}
                depth={0}
                onOpenWorkflow={onOpenWorkflow}
              />
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
