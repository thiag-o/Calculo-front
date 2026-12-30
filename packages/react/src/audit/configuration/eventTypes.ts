// The configuration audit event types and entities (contract: GET /v1/audit/configuration-events), each with one word
// phrase in pt-BR: the screen never shows the code. The dot follows the access screen: green for what goes forward
// (published, approved), amber for what goes back (returned) and gray for the rest (estilos.md §1.4 and §11).
import type { Schemas } from '../../api';
import type { StatusTone } from '../../design-system';

export type ConfigurationEventType = Schemas['ConfigurationEventType'];
export type ConfigurationEntity = Schemas['ConfigurationEntity'];

export interface ConfigurationEventKind {
  type: ConfigurationEventType;
  label: string;
  tone: StatusTone;
}

/** The type of the draft autosave: it goes out every 2 s (E4-23), so the list hides it by default. */
export const DRAFT_SAVED: ConfigurationEventType = 'workflow_draft_saved';

/** In the contract order, which is also the order of the event filter. */
export const EVENT_KINDS: readonly ConfigurationEventKind[] = [
  { type: 'connection_created', label: 'Conexão criada', tone: 'gray' },
  { type: 'connection_updated', label: 'Conexão alterada', tone: 'gray' },
  { type: 'credential_updated', label: 'Credencial alterada', tone: 'gray' },
  { type: 'connection_deleted', label: 'Conexão excluída', tone: 'gray' },
  { type: 'excel_file_uploaded', label: 'Arquivo Excel enviado', tone: 'gray' },
  { type: 'excel_file_deleted', label: 'Arquivo Excel excluído', tone: 'gray' },
  { type: 'dataset_created', label: 'Dataset criado', tone: 'gray' },
  { type: 'dataset_updated', label: 'Dataset alterado', tone: 'gray' },
  { type: 'dataset_deleted', label: 'Dataset excluído', tone: 'gray' },
  { type: 'variable_created', label: 'Variável criada', tone: 'gray' },
  { type: 'variable_updated', label: 'Variável alterada', tone: 'gray' },
  { type: 'variable_deleted', label: 'Variável excluída', tone: 'gray' },
  { type: 'schedule_created', label: 'Agendamento criado', tone: 'gray' },
  { type: 'schedule_updated', label: 'Agendamento alterado', tone: 'gray' },
  { type: 'schedule_deleted', label: 'Agendamento excluído', tone: 'gray' },
  { type: 'reference_file_uploaded', label: 'Arquivo de referência enviado', tone: 'gray' },
  { type: 'reference_file_deleted', label: 'Arquivo de referência excluído', tone: 'gray' },
  { type: 'state_created', label: 'Estado criado', tone: 'gray' },
  { type: 'state_updated', label: 'Estado alterado', tone: 'gray' },
  { type: 'state_deleted', label: 'Estado excluído', tone: 'gray' },
  { type: 'state_adjusted', label: 'Valor do estado ajustado', tone: 'gray' },
  { type: 'workflow_multiple_rows_accepted', label: 'Aceite de mais de uma linha', tone: 'gray' },
  { type: 'workflow_created', label: 'Workflow criado', tone: 'gray' },
  { type: 'workflow_updated', label: 'Workflow alterado', tone: 'gray' },
  { type: 'workflow_deleted', label: 'Workflow excluído', tone: 'gray' },
  { type: 'workflow_draft_saved', label: 'Rascunho salvo', tone: 'gray' },
  { type: 'workflow_version_submitted', label: 'Versão enviada para revisão', tone: 'gray' },
  { type: 'workflow_version_returned', label: 'Versão devolvida', tone: 'amber' },
  { type: 'workflow_version_approved', label: 'Versão aprovada', tone: 'green' },
  { type: 'workflow_version_published', label: 'Versão publicada', tone: 'green' },
  { type: 'workflow_test_case_created', label: 'Teste criado', tone: 'gray' },
  { type: 'workflow_test_case_updated', label: 'Teste alterado', tone: 'gray' },
  { type: 'workflow_test_case_deleted', label: 'Teste excluído', tone: 'gray' },
  { type: 'workflow_test_cases_imported', label: 'Testes importados', tone: 'gray' },
  { type: 'execution_records_dismissed', label: 'Registros ignorados', tone: 'gray' },
  { type: 'execution_reprocessing_confirmed', label: 'Reprocessamento confirmado', tone: 'gray' },
  { type: 'workflow_group_componentized', label: 'Grupo componentizado', tone: 'gray' },
  { type: 'execution_reprocessing_propagated', label: 'Reprocessamento propagado', tone: 'gray' },
];

const BY_TYPE = new Map<string, ConfigurationEventKind>(EVENT_KINDS.map((kind) => [kind.type, kind]));

/** Label and dot of a type. A type the front does not know yet shows the raw code with the gray dot (never blank). */
export function kindPresentation(type: string): { label: string; tone: StatusTone } {
  return BY_TYPE.get(type) ?? { label: type, tone: 'gray' };
}

/** The entities, in the contract order, which is also the order of the entity filter. */
export const ENTITIES: readonly { entity: ConfigurationEntity; label: string }[] = [
  { entity: 'connection', label: 'Conexão' },
  { entity: 'excel_file', label: 'Arquivo Excel' },
  { entity: 'dataset', label: 'Dataset' },
  { entity: 'variable', label: 'Variável' },
  { entity: 'workflow', label: 'Workflow' },
  { entity: 'schedule', label: 'Agendamento' },
  { entity: 'reference_file', label: 'Arquivo de referência' },
  { entity: 'state', label: 'Estado' },
  { entity: 'execution', label: 'Execução' },
];

const ENTITY_LABELS = new Map<string, string>(ENTITIES.map((item) => [item.entity, item.label]));

export function entityName(entity: string): string {
  return ENTITY_LABELS.get(entity) ?? entity;
}

/** The first 8 characters of an id, for when the event has no name. */
export function shortId(id: string): string {
  return id.slice(0, 8);
}
