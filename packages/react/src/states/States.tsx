import { Button } from '../design-system';
import { StateDetail } from './detail';
import { StateList } from './list';
import type { StatesLocation } from './routes';
import './states.css';

export interface StatesProps {
  /** The open view: the module keeps it in the route (`/states`, `/states/:id`, `/states/:id/cascades/:cascadeId`). */
  location: StatesLocation;
  onLocationChange: (location: StatesLocation) => void;
  /** Opens the Overview of a workflow (`/workflows/:id`, outside this screen). Without it, the workflow names are text. */
  onOpenWorkflow?: (id: string) => void;
  /** Opens the workflow list (`/workflows`), from the empty list. Without it, the empty list has no action. */
  onOpenWorkflows?: () => void;
  /** Opens the panel of an execution (`/executions/:id`, outside this screen). Without it, the executions are text. */
  onOpenExecution?: (id: string) => void;
  /**
   * Where the screen of a state was opened from (the execution panel or the editor, kept by the module): "Voltar" goes there,
   * with its own label. Without it, "Voltar para estados" goes to the list.
   */
  origin?: { label: string; onBack: () => void };
}

/**
 * The Estados screen (E9-27, E9-30): the list (`/states`) and the screen of a state (`/states/:id`), switched by the
 * `location` the module keeps in the route, and a cascade simulation (`/states/:id/cascades/:cascadeId`), which the screen of
 * the state draws in its place (with "Voltar para o estado"). The links to workflows and executions go out through the callbacks: `states` imports neither
 * vertical's screens (ADR 0081). Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function States({ location, onLocationChange, onOpenWorkflow, onOpenWorkflows, onOpenExecution, origin }: StatesProps) {
  if (location.view === 'list') {
    return <StateList onOpenState={(id) => onLocationChange({ view: 'detail', id })} onOpenWorkflows={onOpenWorkflows} />;
  }
  const id = location.id;
  return (
    <div className="fc-states-screen">
      {location.view === 'detail' ? (
        <Button variant="ghost" size="small" className="fc-states-back" onClick={origin ? origin.onBack : () => onLocationChange({ view: 'list' })}>
          {origin ? origin.label : 'Voltar para estados'}
        </Button>
      ) : null}
      <StateDetail
        key={id}
        stateId={id}
        onOpenWorkflow={onOpenWorkflow}
        onOpenExecution={onOpenExecution}
        cascadeId={location.view === 'cascade' ? location.cascadeId : undefined}
        onOpenCascade={(cascadeId) => onLocationChange({ view: 'cascade', id, cascadeId })}
        onCloseCascade={() => onLocationChange({ view: 'detail', id })}
      />
    </div>
  );
}
