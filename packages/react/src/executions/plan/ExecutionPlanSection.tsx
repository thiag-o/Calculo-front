import { Button, Notice, Text } from '../../design-system';
import { ORIGINS_TITLE, PLAN_FAILURE, actionText, versionText } from './messages';
import type { ExecutionPlanState } from './queries';
import './plan.css';

export interface ExecutionPlanSectionProps {
  plan: ExecutionPlanState;
}

/**
 * The section **Origens** (E13-46) of the "Executar lote" and "Simular" dialogs: one line per origin, with its name, version
 * and what the trigger does with it. It shows only when the plan has items; a workflow with no dependency shows nothing.
 * While the plan loads, nothing shows. If it fails, a note says the trigger is still possible, with **Tentar de novo**. The
 * wrapper is always in the page, as a polite live region, so a screen reader announces the section when it comes or changes.
 */
export function ExecutionPlanSection({ plan }: ExecutionPlanSectionProps) {
  const items = plan.status === 'ready' ? plan.items : [];
  return (
    <div className="fc-plan" role="status" aria-label={ORIGINS_TITLE}>
      {items.length > 0 ? (
        <section className="fc-plan-section">
          <Text as="h3" variant="heading-14">
            {ORIGINS_TITLE}
          </Text>
          <ul className="fc-plan-list">
            {items.map((item) => (
              <li key={`${item.workflow.id}:${item.version}`} className="fc-plan-item">
                <span className="fc-plan-origin">
                  <Text as="span" variant="label-14">
                    {item.workflow.name}
                  </Text>
                  <Text as="span" variant="mono-13" emphasis="secondary">
                    {versionText(item.version)}
                  </Text>
                </span>
                <Text as="span" variant="label-13" emphasis="secondary" className={item.action === 'blocked' ? 'fc-plan-blocked' : undefined}>
                  {actionText(item)}
                </Text>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {plan.status === 'error' ? (
        <Notice
          type="warning"
          actions={
            <Button size="small" loading={plan.retrying} onClick={plan.retry}>
              Tentar de novo
            </Button>
          }
        >
          {PLAN_FAILURE}
        </Notice>
      ) : null}
    </div>
  );
}
