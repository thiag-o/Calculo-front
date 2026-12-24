// The rule of the types of a parameter of a dependency (C3, "Tipos dos parâmetros"; D371): which `@parameters` of the workflow
// can fill a parameter of the workflow of origin. The problems themselves come from the API analysis.
import type { Schemas } from '../../../api';
import { parameterReferences, type ParameterReference, type WorkflowParameter } from '../../../formula';

/** What decides whether a value fits: the type, the places of a `decimal` and whether it is a list. */
export type ValueShape = Pick<WorkflowParameter, 'type' | 'scale' | 'list'>;

/** A parameter of the workflow of origin. A `scale` or `list` that is not known (`undefined`) is not checked. */
export interface TargetParameter {
  name: string;
  type: ValueShape['type'];
  required: boolean;
  scale?: number | null;
  list?: boolean;
}

/**
 * The parameter of the result of a version as the editor compares it. `result-interface` does not tell the places nor whether
 * it is a list yet: when the contract brings `scale` and `list` (B366), pass them on here (D371).
 */
export function targetOf(parameter: Schemas['ResultParameter']): TargetParameter {
  return { name: parameter.name, type: parameter.type, required: parameter.required };
}

/**
 * The same type; an integer serves a decimal; a decimal serves a decimal with as many places or more; a period serves only a
 * period; a list serves only a list of the same type of item (a decimal one with as many places or more).
 */
export function typeFits(value: ValueShape, target: Pick<TargetParameter, 'type' | 'scale' | 'list'>): boolean {
  if (target.list !== undefined && value.list !== target.list) return false;
  if (value.type === 'integer' && target.type === 'decimal') return target.list !== true;
  if (value.type !== target.type) return false;
  return value.type !== 'decimal' || value.scale === null || (target.scale ?? null) === null || value.scale <= target.scale!;
}

/**
 * The references of the workflow's parameters that fit `target`, in the order of the parameters. A period goes whole to a
 * period and by its parts (`@periodo.inicio`, `@periodo.fim`, both dates) to a date. An optional parameter without a default
 * stays out of a required one, since it can arrive empty (D371).
 */
export function compatibleReferences(parameters: readonly WorkflowParameter[], target: TargetParameter): ParameterReference[] {
  const filled = target.required ? parameters.filter((parameter) => parameter.required || parameter.default !== null) : parameters;
  if (target.type === 'period') {
    return filled
      .filter((parameter) => typeFits(parameter, target))
      .map((parameter) => ({ text: `@${parameter.name}`, parameter, part: null, typeLabel: 'período' }));
  }
  return parameterReferences(filled).filter((reference) =>
    typeFits(reference.part === null ? reference.parameter : { type: 'date', scale: null, list: false }, target),
  );
}

/**
 * The automatic link by the same name (E13-43): for each parameter of the origin that has no value yet, the workflow's
 * parameter of the same name, when it fits. Only the new values are returned.
 */
export function linksByName(
  parameters: readonly WorkflowParameter[],
  targets: readonly TargetParameter[],
  stored: readonly Schemas['DependencyParameter'][],
): Schemas['DependencyParameter'][] {
  return targets.flatMap((target) => {
    if (stored.some((value) => value.name === target.name)) return [];
    const found = compatibleReferences(parameters, target).find(
      (reference) => reference.part === null && reference.parameter.name === target.name,
    );
    return found ? [{ name: target.name, value: found.text }] : [];
  });
}
