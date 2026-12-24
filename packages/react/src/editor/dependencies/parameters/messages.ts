// Texts of the parameters of a dependency (pt-BR; E13-43, estilos §10 and §13). The texts of the problems come from the API.
export const PARAMETERS_TITLE = 'Parâmetros';
export const VALUE_LABEL = 'Valor';
export const REQUIRED = 'obrigatório';
export const OPTIONAL = 'opcional';
export const NO_VALUE = 'Sem valor';
export const USE_PARAMETER = 'Usar parâmetro';
export const REMOVE = 'Remover';
export const NO_PARAMETER_FITS = 'Nenhum parâmetro do workflow serve a este campo.';

export function defaultHint(workflow: string | null): string {
  return workflow === null ? 'Usa o padrão da origem.' : `Usa o padrão de ${workflow}.`;
}
