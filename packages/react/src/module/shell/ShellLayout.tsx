import { useId, useRef, useState, type ReactNode } from 'react';
import { Navigate, NavLink, Outlet, useMatch } from 'react-router';
import { Notice, Button, Tooltip } from '../../design-system';
import { useSessionGeneration, type Session } from '../../session';
import { CollapseMenuIcon, DescriptionIcon, ExecutionsIcon, ExpandMenuIcon, OverviewIcon, TestsIcon, VersionsIcon } from '../icons';
import { NotificationBellSlot, hasNotificationBell } from '../NotificationBellSlot';
import { groupBySection, type ScreenDefinition } from '../screens';
import { Breadcrumb, useBreadcrumb } from './Breadcrumb';
import { CommandPalette, SearchButton, useSearchShortcut } from './CommandPalette';
import { signOutErrorMessage, switchErrorMessage } from './messages';
import { UserMenu } from './UserMenu';
import { TenantSelector } from './TenantSelector';
import { WorkflowContext } from './WorkflowContext';
import { useNarrowWidth } from './useNarrowWidth';
import './shell.css';

export interface ShellLayoutProps {
  session: Session;
  /** Only the screens the user can see in the current tenant. */
  screens: readonly ScreenDefinition[];
}

/**
 * Shell app layout (design.md §15, estilos.md §9 and §15): single 240px sidebar, with the tenant selector at the
 * top, the items by permission and whoever is signed in at the footer. Each section (Administração) is a single item at the
 * menu footer; its areas are the screen's internal tabs, as in embedded mode (ADR 0027). The menu can be collapsed and
 * becomes icons only (64px, name in the tooltip) when the module is narrower than 1180px. The content bar (56px) has the path,
 * the search (Ctrl K, ⌘K on the Mac) and the bell (E11-25).
 */
export function ShellLayout({ session, screens }: ShellLayoutProps) {
  const reference = useRef<HTMLDivElement>(null);
  const narrow = useNarrowWidth(reference);
  const [collapsed, setCollapsed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const navigationId = useId();
  const crumbs = useBreadcrumb(screens);
  // Ctrl K (⌘K) opens the search anywhere in the shell (E11-25): here the module is the whole page.
  useSearchShortcut(reference, true, () => setSearching(true));
  // Another tenant took over: the screen starts over (the sidebar and the focus on the selector stay).
  const generation = useSessionGeneration();
  const compact = narrow || collapsed;
  const { unsectioned, sections } = groupBySection(screens);
  // A workflow is open (its Overview): the selector gets the "tenant › workflow" line and the menu is the workflow's (E4-25).
  const allowsWorkflows = screens.some((screen) => screen.id === 'workflows');
  // The workflow menu also has Execuções (E6-20), for who can see the executions.
  const allowsExecutions = screens.some((screen) => screen.id === 'executions');
  const matchedWorkflowId = useMatch('/workflows/:id/*')?.params.id;
  const matchedExecutionId = useMatch('/executions/:id')?.params.id;
  // What is open belongs to one tenant: a workflow (and its pages) or the panel of an execution.
  const matchedItem = matchedWorkflowId ?? matchedExecutionId;
  // Switching tenant with a workflow open: the workflow belongs to the old tenant, so the bar stops showing it at once, the
  // screen is not rendered again under the old URL (that would fetch the old workflow in the new tenant) and the module goes
  // to the list of the new tenant, or to the Início without access to Workflows (E4-25). The panel of an execution is the same:
  // it goes to the executions of the new tenant (or the Início). State adjusted while rendering.
  const tenantId = session.current_tenant.id;
  const [seenTenant, setSeenTenant] = useState(tenantId);
  const [leaving, setLeaving] = useState(false);
  if (seenTenant !== tenantId) {
    setSeenTenant(tenantId);
    setLeaving(matchedItem !== undefined);
  } else if (leaving && matchedItem === undefined) {
    setLeaving(false);
  }
  const redirecting = leaving && matchedItem !== undefined;
  const workflowId = redirecting || !allowsWorkflows ? undefined : matchedWorkflowId;
  const destination = matchedWorkflowId !== undefined ? (allowsWorkflows ? '/workflows' : '/home') : allowsExecutions ? '/executions' : '/home';
  const classes = ['fc-shell', compact ? 'fc-shell-compact' : null, narrow ? 'fc-shell-narrow' : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={reference} className={classes}>
      <aside className="fc-sidebar" aria-label="Menu lateral">
        <div className="fc-sidebar-top">
          <TenantSelector
            session={session}
            homeLink={workflowId !== undefined}
            compact={compact}
            onSwitch={() => setNotice(null)}
            onFailure={(error) => setNotice(switchErrorMessage(error))}
          />
          {workflowId ? <WorkflowContext workflowId={workflowId} /> : null}
        </div>

        <nav id={navigationId} className="fc-sidebar-nav" aria-label="Navegação principal">
          {workflowId ? (
            <>
              <SidebarItem
                item={{ label: 'Visão geral', path: `workflows/${encodeURIComponent(workflowId)}`, icon: <OverviewIcon /> }}
                compact={compact}
                end
              />
              {/* Versões and Descrição (E10-35): `workflows.view`, like the rest of the workflow menu. */}
              <SidebarItem
                item={{ label: 'Versões', path: `workflows/${encodeURIComponent(workflowId)}/versions`, icon: <VersionsIcon /> }}
                compact={compact}
              />
              {allowsExecutions ? (
                <SidebarItem
                  item={{
                    label: 'Execuções',
                    path: `workflows/${encodeURIComponent(workflowId)}/executions`,
                    icon: <ExecutionsIcon />,
                  }}
                  compact={compact}
                />
              ) : null}
              {/* Testes (E7-25): `workflows.view`, which the whole workflow menu already needs (`workflowId` only exists with it). */}
              <SidebarItem
                item={{ label: 'Testes', path: `workflows/${encodeURIComponent(workflowId)}/tests`, icon: <TestsIcon /> }}
                compact={compact}
              />
              <SidebarItem
                item={{ label: 'Descrição', path: `workflows/${encodeURIComponent(workflowId)}/description`, icon: <DescriptionIcon /> }}
                compact={compact}
              />
            </>
          ) : (
            <>
              {unsectioned.map((screen) => (
                <SidebarItem key={screen.id} item={screen} compact={compact} />
              ))}
              {sections.length > 0 ? (
                <div className="fc-sidebar-sections">
                  {sections.map((group) => (
                    <SidebarItem key={group.section} item={group} compact={compact} />
                  ))}
                </div>
              ) : null}
            </>
          )}
        </nav>

        <div className="fc-sidebar-footer">
          <UserMenu user={session.user} onFailure={(error) => setNotice(signOutErrorMessage(error))} />
          {/* Below 1180px the menu is icons only anyway: there is nothing to expand. */}
          {narrow ? null : (
            <Button
              iconOnly
              variant="ghost"
              size="small"
              className="fc-sidebar-toggle"
              label={collapsed ? 'Expandir menu' : 'Recolher menu'}
              icon={collapsed ? <ExpandMenuIcon /> : <CollapseMenuIcon />}
              aria-expanded={!collapsed}
              aria-controls={navigationId}
              onClick={() => setCollapsed((current) => !current)}
            />
          )}
        </div>
      </aside>

      <div className="fc-shell-body">
        {/* The content bar (estilos.md §9): the path, the search (Ctrl K) and the bell (only with `executions.view`). */}
        <div className="fc-content-bar">
          <Breadcrumb crumbs={redirecting ? [] : crumbs} narrow={narrow} />
          <div className="fc-content-bar-actions">
            <SearchButton onOpen={() => setSearching(true)} compact={narrow} />
            {hasNotificationBell(screens) ? <NotificationBellSlot screens={screens} /> : null}
          </div>
        </div>
        <CommandPalette open={searching} onOpenChange={setSearching} screens={screens} />
        <main className="fc-module-content">
          <div className="fc-module-page">
            {notice ? (
              <Notice
                type="error"
                actions={
                  <Button size="small" onClick={() => setNotice(null)}>
                    Fechar aviso
                  </Button>
                }
              >
                {notice}
              </Notice>
            ) : null}
            {redirecting ? (
              <Navigate to={destination} replace />
            ) : (
              <Outlet key={generation} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

/** A sidebar item: a screen, or a whole section, active on any of its screens. */
function SidebarItem({
  item,
  compact,
  end,
}: {
  item: { label: string; path: string; icon?: ReactNode };
  compact: boolean;
  /** Active only on its own path: "Visão geral" is a prefix of the workflow's other pages. */
  end?: boolean;
}) {
  const link = (
    <NavLink to={`/${item.path}`} end={end} className="fc-sidebar-item">
      <span className="fc-sidebar-item-icon" aria-hidden="true">
        {item.icon}
      </span>
      <span className="fc-sidebar-item-label">{item.label}</span>
    </NavLink>
  );
  // With icons only, the name shows in the tooltip (estilos.md §15); the label stays on the link for the screen reader.
  return compact ? (
    <Tooltip content={item.label} side="right">
      {link}
    </Tooltip>
  ) : (
    link
  );
}
