import { createContext, useContext, type ReactNode } from 'react';

const FullScreenContext = createContext(false);

/** Marks what is inside as a screen that takes the whole module (the editor, **Depurar**): there the error message also has **Voltar**. */
export function FullScreenMark({ children }: { children: ReactNode }) {
  return <FullScreenContext.Provider value>{children}</FullScreenContext.Provider>;
}

export function useInFullScreen(): boolean {
  return useContext(FullScreenContext);
}
