// The notice of a new version of a component (E12-28, F216): the badge on the instance, the dot in Camadas, the strip in the
// properties with **Simular com a v2** and **Atualizar para a v2**, and the way the module gives to open the simulation's panel.
export { NewerVersionBadge, NewerVersionDot } from './NewerVersionBadge';
export type { NewerVersionProps } from './NewerVersionBadge';
export { NewerVersionNotice } from './NewerVersionNotice';
export type { NewerVersionNoticeProps } from './NewerVersionNotice';
export { ComponentSimulationProvider, useComponentSimulation } from './simulation';
export type { ComponentSimulation, ComponentSimulationProviderProps } from './simulation';
export { latestVersion, useNewerVersion } from './newerVersion';
