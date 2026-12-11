// The values of a run that comes from outside the editor (E11-22, the "Depurar" screen): the trace of a stored record, drawn on
// the canvas of the frozen definition in read-only. With it, the canvas shows these values in place of the last "Calcular",
// never forgets the editor's last run and the banner names the record instead of offering "Limpar".
import { createContext, useContext } from 'react';
import type { RunViews } from './views';

export interface ExternalRun {
  views: RunViews;
}

export const ExternalRunContext = createContext<ExternalRun | null>(null);

/** The run from outside, when the canvas is the one of the "Depurar" screen; `null` in the editor. */
export function useExternalRun(): ExternalRun | null {
  return useContext(ExternalRunContext);
}
