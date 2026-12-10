import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { Tabs } from '../../design-system';
import { useSessionGeneration } from '../../session';
import { NotificationBellSlot, hasNotificationBell } from '../NotificationBellSlot';
import { groupBySection, type ScreenDefinition } from '../screens';
import { Breadcrumb, useBreadcrumb } from '../shell/Breadcrumb';
import { CommandPalette, SearchButton, useSearchShortcut } from '../shell/CommandPalette';
import { useNarrowWidth } from '../shell/useNarrowWidth';
import './embedded.css';

export interface EmbeddedLayoutProps {
  /** Only the screens the user can see. */
  screens: readonly ScreenDefinition[];
  /**
   * The search of Ctrl K (⌘K on the Mac, E11-25). Off by default: the host app may have its own shortcut. On, the shortcut opens
   * the search and the tab row gets the search button.
   */
  commandPalette?: boolean;
}

/**
 * Embedded layout (design.md §15, estilos.md §9 and §15): no sidebar and no top bar of its own, only the internal tabs
 * and the content. The width is whatever the host app gives; the theme comes from the --fc-* variables.
 * The tabs (design system `Tabs`) are the shell sidebar items: each loose screen is a tab, and each section (e.g. Admin)
 * is a single tab, which opens its first allowed screen and stays open on any screen of the section. A section without
 * allowed screens has no tab. Choosing a tab navigates to its route; the open screen is the tab panel.
 * Above the screen, the path (E11-25), when the open page is below its tab (a workflow, an execution…): the tab already names
 * the screen itself. The search of Ctrl K exists only with `commandPalette`.
 * The module is a named region, not a `main`: the host app page already has its own.
 */
export function EmbeddedLayout({ screens, commandPalette = false }: EmbeddedLayoutProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // Another person's token took over: the screen starts over, without the previous one's local state.
  const generation = useSessionGeneration();
  const { unsectioned, sections } = groupBySection(screens);
  const tabs = [
    ...unsectioned.map((screen) => ({ value: screen.id, label: screen.label, path: screen.path })),
    ...sections.map((group) => ({ value: `section-${group.section}`, label: group.label, path: group.path })),
  ];
  // The open tab is the one whose route contains the current address (a section tab stays open on any of its screens).
  const open = tabs.find((tab) => pathname === `/${tab.path}` || pathname.startsWith(`/${tab.path}/`));
  const withBell = hasNotificationBell(screens);
  const crumbs = useBreadcrumb(screens);
  const region = useRef<HTMLElement | null>(null);
  const narrow = useNarrowWidth(region);
  const [searching, setSearching] = useState(false);
  useSearchShortcut(region, commandPalette, () => setSearching(true));
  // The bell (and the search) go into the bar of the tabs (a flex row, at its end), so a narrow module leaves them room instead
  // of having them over the tabs. The bar belongs to `Tabs`, which has no slot for it: they are drawn into the bar by a portal.
  const [bar, setBar] = useState<Element | null>(null);
  const hasTabs = tabs.length > 0;
  useLayoutEffect(() => {
    setBar(hasTabs ? (region.current?.querySelector('.fc-tabs-bar') ?? null) : null);
  }, [hasTabs]);

  return (
    <section ref={region} className="fc-embedded" aria-label="Fluxo de Cálculo">
      <Tabs
        label="Telas do Fluxo de Cálculo"
        items={tabs}
        value={open?.value}
        onValueChange={(value) => {
          const tab = tabs.find((candidate) => candidate.value === value);
          if (tab) void navigate(`/${tab.path}`);
        }}
        className="fc-embedded-tabs"
        listClassName="fc-embedded-tabs-list"
        panelClassName="fc-module-content fc-embedded-panel"
      >
        <div className="fc-module-page">
          {crumbs.length > 1 ? <Breadcrumb crumbs={crumbs} narrow={narrow} className="fc-embedded-breadcrumb" /> : null}
          <Outlet key={generation} />
        </div>
      </Tabs>
      {/* The search and the bell (E7-27) at the end of the tab row, after the tabs in the Tab order. */}
      {(withBell || commandPalette) && bar
        ? createPortal(
            <div className="fc-embedded-bell">
              {commandPalette ? <SearchButton onOpen={() => setSearching(true)} compact /> : null}
              {withBell ? <NotificationBellSlot screens={screens} /> : null}
            </div>,
            bar,
          )
        : null}
      {commandPalette ? <CommandPalette open={searching} onOpenChange={setSearching} screens={screens} /> : null}
    </section>
  );
}
