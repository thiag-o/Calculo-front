import { useState } from 'react';
import { Tabs, Text } from '../design-system';
import type { TabItem } from '../design-system';
import { AccessEvents } from './access';
import { ConfigurationEvents } from './configuration';
import type { EntityFilter } from './configuration';
import './audit.css';

/** The Audit areas, in the order of the tabs. */
export type AuditTab = 'access' | 'configuration';

const TABS: readonly TabItem<AuditTab>[] = [
  { value: 'access', label: 'Acessos' },
  { value: 'configuration', label: 'Configuração' },
];

export interface AuditProps {
  /**
   * Open tab, when whoever uses the screen controls the choice (`<FluxoCalculo>` binds each tab to a route). Without it, the
   * screen keeps the choice by itself and starts on "Acessos".
   */
  tab?: AuditTab;
  /** Called when the person picks another tab (click or keyboard). */
  onTabChange?: (tab: AuditTab) => void;
  /** Narrows the Configuration tab to one entity (the workflow history link: `?entity=workflow&entity_id=…`). */
  entityFilter?: EntityFilter | null;
  /** Called when the person removes that filter. */
  onEntityFilterClear?: () => void;
}

/**
 * Audit screen: the "Auditoria" title (h1) and the internal tabs Acessos and Configuração, each with its own h2. Needs
 * `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function Audit(props: AuditProps = {}) {
  const { entityFilter } = props;
  // The uncontrolled tab reads the outside filter only when it mounts: another filter mounts the screen again.
  return <AuditTabs key={entityFilter ? `${entityFilter.entity}:${entityFilter.id}` : 'none'} {...props} />;
}

function AuditTabs({ tab, onTabChange, entityFilter, onEntityFilterClear }: AuditProps) {
  // An entity filter coming from outside opens the tab it narrows, when the screen is not controlled.
  const [localChoice, setLocalChoice] = useState<AuditTab>(entityFilter ? 'configuration' : 'access');
  const chosen = tab ?? localChoice;
  return (
    <div className="fc-audit">
      <Text as="h1" variant="heading-24">
        Auditoria
      </Text>
      <Tabs
        label="Auditoria"
        size="small"
        items={TABS}
        value={chosen}
        onValueChange={(next) => {
          setLocalChoice(next);
          onTabChange?.(next);
        }}
      >
        {(open) =>
          open === 'configuration' ? (
            <ConfigurationEvents entityFilter={entityFilter} onEntityFilterClear={onEntityFilterClear} />
          ) : (
            <AccessEvents />
          )
        }
      </Tabs>
    </div>
  );
}
