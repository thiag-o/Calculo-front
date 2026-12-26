// Vertical "module" (ADR 0003).
// <FluxoCalculo>: module root, internal routes and navigation (sidebar in the app, tabs when embedded).
// <Home>, <Catalog>, <Workflows>, <Executions>, <States>, <Reviews>, <Admin> and <Audit>: each screen on its own, with the same internal provider (root, API and cache).
// This file is the vertical's public interface; the rest of the folder is private.
export { FluxoCalculo } from './FluxoCalculo';
export type { FluxoEvent, FluxoCalculoProps } from './FluxoCalculo';
export type { FluxoNavigation } from './router/ModuleRouter';
export type { FluxoScreen } from './screens';
// Sign-in and new password, without a session, protected like the standalone screens.
export { ResetPassword, SignIn } from './standalone/SignedOutScreens';
export { Admin, Audit, Catalog, Executions, Home, Reviews, States, Workflows } from './standalone/StandaloneScreens';
export type { AdminProps, AuditProps, CatalogProps, ExecutionsProps, HomeProps, ReviewsProps, StandaloneScreenProps, StatesProps, WorkflowsProps } from './standalone/StandaloneScreens';
