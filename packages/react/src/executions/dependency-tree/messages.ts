import { ApiError, type Schemas } from '../../api';

/** How this execution got the result of an origin (E13-14). */
export const HOW_TEXTS: Readonly<Record<Schemas['DependencyHow'], string>> = {
  triggered: 'Disparada por esta execução',
  reused: 'Resultado reaproveitado',
  joined: 'Já estava rodando',
};

/** The warning of the records of the origin with error that could not block anybody (E13-18). */
export function unmatchedText(count: number, workflow: string): string {
  return count === 1
    ? `1 registro com erro em ${workflow} não pôde ser ligado a nenhum registro daqui.`
    : `${count.toLocaleString('pt-BR')} registros com erro em ${workflow} não puderam ser ligados a nenhum registro daqui.`;
}

export function treeErrorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Não foi possível concluir agora. Tente de novo em instantes.';
}
