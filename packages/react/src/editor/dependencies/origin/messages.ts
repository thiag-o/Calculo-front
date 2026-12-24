// The texts of the choice of the origin of a source (E13-44).
export const ORIGIN_LABEL = 'Origem';
export const ORIGIN_LABELS = { dataset: 'Dataset', dependency: 'Resultado de workflow' } as const;
export const DEPENDENCY_LABEL = 'Dependência';
export const NO_DEPENDENCY_TEXT = 'Nenhuma dependência declarada.';
export const ADD_LABEL = 'Adicionar dependência';
/** A dependency without a version has no result to read: nothing to try again (F243). */
export const noVersionText = (alias: string) => `A dependência ${alias} está sem versão. Escolha a versão no painel Dependências ou troque a origem.`;

/** The groups of the columns of a result, in this order (C2). */
export const COLUMN_GROUPS = { key: 'Chave do registro', output: 'Saídas' } as const;
/** A column the result no longer has, where no name was saved. */
export const REMOVED_COLUMN = 'coluna removida';
