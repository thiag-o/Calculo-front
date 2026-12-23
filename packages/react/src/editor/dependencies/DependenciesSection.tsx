import { useRef, useState } from 'react';
import { Button, Dialog, DialogClose, FieldMessage, Text } from '../../design-system';
import { DEPENDENCIES_MAX, dependencyUsers, type DependencyDeclaration, type DependencyUser } from '../definition';
import { READ_ONLY_REASON, useDraftEditor } from '../draft';
import { PlusIcon } from '../properties';
import { AddDependencyDialog } from './AddDependencyDialog';
import { DependencyItem } from './DependencyItem';
import { dependencyKey, indexOfDependency, updateDependencies, withoutDependency } from './dependencyIdentity';
import { dependencyPath, dependencyProblems, sectionProblems } from './dependencyProblems';
import {
  ADD_LABEL,
  CANCEL_LABEL,
  FULL_REASON,
  LIST_LABEL,
  REMOVE_LABEL,
  REMOVE_TITLE,
  SECTION_NOTE,
  SECTION_TITLE,
  removeDescription,
} from './messages';
import './dependencies.css';

interface Removal {
  dependency: DependencyDeclaration;
  users: DependencyUser[];
}

/**
 * The Dependências section of the workflow panel (E13-41): the workflows whose result this one uses, with **Adicionar
 * dependência**. Each dependency is known by its object (ADR 0044): its problems follow it while the analysis of an inclusion or
 * a removal is on the way. A removal in use asks for a confirmation that names the blocks, which keep the alias (the analysis
 * then finds `unknown_dependency`). A workflow função has no dependencies (E13-9): the section is not there.
 */
export function DependenciesSection() {
  const { definition, analyzedDefinition, problems, workflowDependencies, readOnly, change } = useDraftEditor();
  const dependencies = definition.dependencies;
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Removal | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const addButton = () => addRef.current;

  if (definition.kind === 'function') return null;

  const full = dependencies.length >= DEPENDENCIES_MAX;
  const addReason = readOnly ? READ_ONLY_REASON : full ? FULL_REASON : undefined;
  const own = sectionProblems(problems);
  const aliases = dependencies.map((dependency) => dependency.alias);

  function remove(dependency: DependencyDeclaration) {
    change((current) => updateDependencies(current, (all) => withoutDependency(all, dependency)));
  }

  function askToRemove(dependency: DependencyDeclaration) {
    const users = dependencyUsers(definition, dependency.alias);
    if (users.length > 0) {
      setRemoving({ dependency, users });
      return;
    }
    remove(dependency);
    // The removed item's button is gone: the focus goes to "Adicionar dependência".
    addRef.current?.focus();
  }

  return (
    <fieldset className="fc-properties-group">
      <legend className="fc-properties-group-title">{SECTION_TITLE}</legend>
      {own.length > 0 ? (
        <ul className="fc-properties-problems" aria-label="Problemas das dependências">
          {own.map((problem, index) => (
            <li key={`${problem.code}-${index}`}>
              <FieldMessage type="error">{problem.message}</FieldMessage>
            </li>
          ))}
        </ul>
      ) : null}
      {dependencies.length === 0 ? (
        <Text as="p" variant="label-12" emphasis="secondary" className="fc-dependencies-summary">
          {SECTION_NOTE}
        </Text>
      ) : (
        <ol className="fc-properties-list" aria-label={LIST_LABEL}>
          {dependencies.map((dependency) => {
            const index = indexOfDependency(analyzedDefinition.dependencies, dependency);
            const at = index < 0 ? null : dependencyPath(index);
            const analyzedAlias = index < 0 ? null : analyzedDefinition.dependencies[index]!.alias;
            return (
              <DependencyItem
                key={dependencyKey(dependency)}
                dependency={dependency}
                at={at}
                usage={workflowDependencies.find((usage) => usage.alias === analyzedAlias) ?? null}
                problems={dependencyProblems(problems, at)}
                aliases={aliases}
                onRemove={() => askToRemove(dependency)}
              />
            );
          })}
        </ol>
      )}
      <Button
        ref={addRef}
        size="small"
        className="fc-properties-add"
        icon={<PlusIcon size={14} />}
        disabledReason={addReason}
        onClick={() => setAdding(true)}
      >
        {ADD_LABEL}
      </Button>
      {adding ? <AddDependencyDialog onClose={() => setAdding(false)} focusOnClose={addButton} /> : null}
      <Dialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        focusOnClose={addButton}
        title={REMOVE_TITLE}
        description={removing ? removeDescription(removing.dependency.alias, removing.users.map((user) => user.name)) : null}
        actions={
          <>
            <DialogClose>
              <Button>{CANCEL_LABEL}</Button>
            </DialogClose>
            <Button
              variant="danger"
              onClick={() => {
                if (removing) remove(removing.dependency);
                setRemoving(null);
              }}
            >
              {REMOVE_LABEL}
            </Button>
          </>
        }
      />
    </fieldset>
  );
}
