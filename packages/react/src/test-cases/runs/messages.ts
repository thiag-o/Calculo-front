// What the test runs say when they fail: by the `code` of each error (ADR 0008), with the API text where the plan asks for it
// (the `409 draft_has_problems` of E10-28 and the other `409`).
import { ApiError } from '../../api';
import { RunDeadlineError } from './deadline';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';
const NO_PERMISSION_MESSAGE = 'Você não tem permissão para rodar os testes deste workflow. Peça acesso a um Admin.';
const DEADLINE_MESSAGE = 'A rodada demorou demais. Rode de novo.';
const NOT_FOUND_MESSAGE = 'Este workflow não existe mais. Ele pode ter sido removido por outra pessoa.';

/** What a failed run says: the note (the API text) and, for `draft_has_problems`, the problems of the saved draft. */
export interface RunError {
  note: string;
  problems: string[];
}

/** The error of a run: the API text of the `409` and `404`, a fixed text for no permission, and the problems of the draft. */
export function runError(error: unknown): RunError {
  if (error instanceof RunDeadlineError) return { note: DEADLINE_MESSAGE, problems: [] };
  if (!(error instanceof ApiError)) return { note: UNKNOWN_MESSAGE, problems: [] };
  if (error.code === 'no_permission') return { note: NO_PERMISSION_MESSAGE, problems: [] };
  if (error.code === 'not_found') return { note: NOT_FOUND_MESSAGE, problems: [] };
  const raw: unknown = error.body?.problems;
  const problems = Array.isArray(raw)
    ? raw.flatMap((problem: unknown) =>
        typeof problem === 'object' && problem !== null && 'message' in problem && typeof problem.message === 'string' ? [problem.message] : [],
      )
    : [];
  return { note: error.message, problems };
}
