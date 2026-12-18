// The properties of a component instance (E12-26, F214): the version, the links of the inputs and the outputs.
// `editor/properties` routes a selected instance here.
export { ComponentProperties } from './ComponentProperties';
export type { ComponentPropertiesProps } from './ComponentProperties';
export { fetchComponentInterface, useComponentInterface, useComponentVersions, COMPONENTS_KEY } from './queries';
export type { ComponentInterface, ComponentInterfaceInput, ComponentInterfaceOutput, ComponentVersion } from './queries';
export { isCalculated, typeLabel, visibleVariables } from './linking';
export type { Variable } from './linking';
