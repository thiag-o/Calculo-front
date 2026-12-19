// The component instance on the canvas (estilos.md §8, E12-25): a block the size of the others when collapsed, with the
// `--fc-cat-group` square and a solid border (a group's is dashed), the name, the reference `pontuacao@v1` in mono (or "sem
// versão" in amber), and the ports of the interface: the inputs on the left and the outputs on the right, one for each link.
// Expandir opens the nodes of the pinned version inside the box, read only (VersionContent). The links are derived from the
// analysis, never drawn by hand: the handles only anchor them. The canvas builds the data; this folder never imports it.
import { Handle, Position as Side, type Node, type NodeProps } from '@xyflow/react';
import { memo, type ComponentType, type ReactNode } from 'react';
import { Button, textClasses } from '../../../design-system';
import type { ComponentNode } from '../../definition';
import { NewerVersionBadge } from '../version-notice/NewerVersionBadge';
import { AlertIcon, ChevronDownIcon, ChevronRightIcon, ComponentIcon } from './icons';
import { COLLAPSE_ACTION, COMPONENT_KIND_LABEL, EXPAND_ACTION, NO_VERSION_REASON, componentProblemsText } from './messages';
import { ComponentReference, VersionContent, type InnerRun } from './VersionContent';
import './component-node.css';

/** One port of the interface: the handle that anchors its link, the name and the type of the variable it carries. */
export interface ComponentPort {
  handle: string;
  label: string;
  /** `decimal(2)`, `text`, `lista`; `null` when the analysis does not know the type. */
  type: string | null;
}

export interface ComponentBoxView {
  component: ComponentNode;
  /** The inputs of the interface, one per link, with the type of the variable linked to each. */
  reads: ComponentPort[];
  /** The outputs the workflow uses, under the name they get in it. */
  outputs: ComponentPort[];
}

export interface ComponentBoxData extends Record<string, unknown> {
  view: ComponentBoxView;
  problems: number;
  /** Whether the instance is drawn collapsed: the `collapsed` of the draft or, read only, the choice made on this screen. */
  collapsed: boolean;
  /** Expandir and Recolher: saves `collapsed` in the draft (one undo step) or, read only, keeps it on this screen. */
  onToggle: (id: string, collapsed: boolean) => void;
  /** After a run (E12-30): the status of the instance (dot + word, drawn by the canvas) and what the run drew inside it. */
  runStatus?: string;
  runMark?: ReactNode;
  innerRun?: InnerRun;
  /** The menu of the node ("Mais ações"), drawn by the canvas. */
  menu?: ComponentType<{ id: string; name: string }>;
}

export type ComponentBoxNodeType = Node<ComponentBoxData, 'component'>;

function PortRow({ port, side }: { port: ComponentPort; side: 'in' | 'out' }) {
  return (
    <li className="fc-component-port" data-side={side}>
      <Handle
        type={side === 'in' ? 'target' : 'source'}
        position={side === 'in' ? Side.Left : Side.Right}
        id={port.handle}
        isConnectable={false}
        className="fc-component-port-dot"
        aria-hidden="true"
      />
      <span className={`fc-component-port-name ${textClasses({ variant: 'mono-12' })}`}>{port.label}</span>
      {port.type ? <span className={`fc-component-port-type ${textClasses({ variant: 'mono-12', emphasis: 'tertiary' })}`}>{port.type}</span> : null}
    </li>
  );
}

/**
 * The instance of a component: header (category square, icon, name, problems, Expandir/Recolher and the menu), the
 * reference, the ports of the interface and, expanded, the nodes of the pinned version. An instance without a version
 * cannot expand (there is nothing pinned to read).
 */
export const ComponentBoxNode = memo(function ComponentBoxNode({ id, data, selected }: NodeProps<ComponentBoxNodeType>) {
  const { component, reads, outputs } = data.view;
  const name = component.name || component.id;
  const { workflow_id: workflowId, version } = component.ref;
  const expanded = !data.collapsed && version !== null;
  const Menu = data.menu;
  return (
    <div className="fc-component" data-selected={selected ? 'true' : undefined} data-expanded={expanded ? 'true' : undefined} data-run-status={data.runStatus}>
      <div className="fc-component-head">
        <span className="fc-component-category" data-kind="component" aria-hidden="true" />
        <ComponentIcon size={14} />
        <span className={`fc-component-name ${textClasses({ variant: 'mono-13', medium: true })}`}>{name}</span>
        {data.runMark}
        {data.problems > 0 ? (
          <span className="fc-component-problems" role="img" aria-label={componentProblemsText(data.problems)}>
            <AlertIcon size={14} />
            <span aria-hidden="true">{data.problems.toLocaleString('pt-BR')}</span>
          </span>
        ) : null}
        <span className="fc-component-actions nodrag">
          <Button
            variant="ghost"
            size="small"
            iconOnly
            label={expanded ? COLLAPSE_ACTION : EXPAND_ACTION}
            icon={expanded ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
            aria-expanded={expanded}
            // The keyboard reaches the node itself (Tab passes through the nodes) and expands it by its menu.
            tabIndex={-1}
            disabledReason={version === null ? NO_VERSION_REASON : undefined}
            onClick={(event) => {
              event.stopPropagation();
              // The new `collapsed`: an expanded instance collapses, a collapsed one expands.
              data.onToggle(id, expanded);
            }}
          />
          {Menu ? <Menu id={id} name={name} /> : null}
        </span>
      </div>
      <div className="fc-component-reference">
        <ComponentReference workflowId={workflowId} version={version} />
        <span className="fc-component-kind">{COMPONENT_KIND_LABEL}</span>
      </div>
      <NewerVersionBadge workflowId={workflowId} version={version} />
      {reads.length > 0 ? (
        <ul className="fc-component-ports" aria-label="Entradas do componente">
          {reads.map((port) => (
            <PortRow key={port.handle} port={port} side="in" />
          ))}
        </ul>
      ) : null}
      {outputs.length > 0 ? (
        <ul className="fc-component-ports" aria-label="Saídas do componente">
          {outputs.map((port) => (
            <PortRow key={port.handle} port={port} side="out" />
          ))}
        </ul>
      ) : null}
      {expanded && version !== null ? <VersionContent workflowId={workflowId} version={version} name={name} scope={[id]} run={data.innerRun} /> : null}
    </div>
  );
});
