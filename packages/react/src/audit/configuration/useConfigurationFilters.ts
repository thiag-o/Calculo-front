import { useState, type RefObject } from 'react';
import { invertedPeriod, validDay } from '../access';
import { DRAFT_SAVED, type ConfigurationEntity } from './eventTypes';
import { NO_FILTERS } from './queries';
import type { ConfigurationFilters } from './queries';

/** The entity the list is already narrowed to by whoever uses the screen (the "Ver histórico na auditoria" link). */
export interface EntityFilter {
  entity: ConfigurationEntity;
  id: string;
}

/**
 * The filters of Audit › Configuration: what is in the fields, what applies to the list, and the filter that came from outside
 * (which the person can remove and which "Limpar filtros" removes too).
 */
export function useConfigurationFilters(
  entityFilter: EntityFilter | null,
  onEntityFilterClear: (() => void) | undefined,
  firstFilter: RefObject<HTMLElement | null>,
) {
  // What is in the fields and what applies to the list: an inverted period stays only in the fields, with the error, and the list
  // keeps the last valid period.
  const [fields, setFields] = useState<ConfigurationFilters>(NO_FILTERS);
  const [filters, setFilters] = useState<ConfigurationFilters>(NO_FILTERS);
  // The key of the outside filter the person removed, so that it does not come back until it changes.
  const [dismissed, setDismissed] = useState<string | null>(null);

  const outsideKey = entityFilter ? `${entityFilter.entity}:${entityFilter.id}` : null;
  if (outsideKey === null && dismissed !== null) setDismissed(null);
  const outside = entityFilter && dismissed !== outsideKey ? entityFilter : null;

  const applied: ConfigurationFilters = outside ? { ...filters, entity: outside.entity, entityId: outside.id } : filters;
  const filtered =
    applied.type !== null || applied.entity !== null || applied.from !== '' || applied.until !== '' || applied.showDraftSaves;

  function change(newOnes: ConfigurationFilters) {
    setFields(newOnes);
    const from = validDay(newOnes.from) ? newOnes.from : '';
    const until = validDay(newOnes.until) ? newOnes.until : '';
    // With the period inverted, the other filters still apply; the period stays at the last valid one until fixed.
    setFilters((current) =>
      invertedPeriod(from, until) ? { ...newOnes, from: current.from, until: current.until } : { ...newOnes, from, until },
    );
  }

  function toggleDraftSaves(show: boolean) {
    // Hiding the draft saves while "Rascunho salvo" is the chosen event would leave nothing to show: back to all events.
    change({ ...fields, showDraftSaves: show, type: !show && fields.type === DRAFT_SAVED ? null : fields.type });
  }

  function removeOutsideFilter() {
    setDismissed(outsideKey);
    onEntityFilterClear?.();
  }

  /** "Limpar filtros": every filter, the one that came from outside included. */
  function clearFilters() {
    setFields(NO_FILTERS);
    setFilters(NO_FILTERS);
    if (outside) removeOutsideFilter();
    firstFilter.current?.focus();
  }

  return { fields, applied, outside, filtered, change, toggleDraftSaves, clearFilters, removeOutsideFilter };
}
