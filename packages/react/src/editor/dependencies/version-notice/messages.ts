// Texts of the newer version of a dependency and of the origin of a source (pt-BR; E13-45). The texts of the version itself
// (badge, sentence, message, button, confirmation) are the ones of the component's notice (E12-28).

/** The accessible name of the region of the notice. */
export const NOTICE_LABEL = 'Versão nova da dependência';

/** "campanha · v1"; `null`: the dependency has no version; `undefined`: no dependency declares the alias. */
export function resultOriginText(alias: string, version: number | null | undefined): string {
  if (version === undefined) return alias;
  return `${alias} · ${version === null ? 'sem versão' : `v${version}`}`;
}
