// Texts of the parameters of a dependency (pt-BR; E13-43, estilos §10 and §13). The texts of the problems come from the API.
export const PARAMETERS_TITLE = 'Parâmetros';
export const VALUE_LABEL = 'Valor';
export const REQUIRED = 'obrigatório';
export const OPTIONAL = 'opcional';
export const NO_VALUE = 'Sem valor';
export const USE_PARAMETER = 'Usar parâmetro';
export const REMOVE = 'Remover';
export const NO_PARAMETER_FITS = 'Nenhum parâmetro do workflow serve a este campo.';

/** What an optional parameter without a value gets: the default of the origin, or nothing when it has none. */
export function defaultHint(workflow: string | null, hasDefault: boolean): string {
  if (!hasDefault) return workflow === null ? 'Sem padrão na origem: fica vazio.' : `Sem padrão em ${workflow}: fica vazio.`;
  return workflow === null ? 'Usa o padrão da origem.' : `Usa o padrão de ${workflow}.`;
}
