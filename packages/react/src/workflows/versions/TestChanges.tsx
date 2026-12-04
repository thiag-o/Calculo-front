import { useId } from 'react';
import { Badge, Text } from '../../design-system';
import { relativeTime } from '../list';
import type { DiffTestChange } from './queries';

const ORIGIN: Record<DiffTestChange['origin'], { label: string; tone: 'blue' | 'gray' }> = {
  client: { label: 'Cliente', tone: 'blue' },
  configurator: { label: 'Configurador', tone: 'gray' },
};

const CHANGE_LABEL: Record<DiffTestChange['change'], string> = {
  added: 'Novo',
  removed: 'Removido',
  renamed: 'Renomeado',
  inputs_changed: 'Entradas alteradas',
  expected_changed: 'saída esperada alterada',
};

/**
 * The tests that changed in a version (E10-30, "O que muda"), under the text diff: the client's with the expected output
 * changed first and in highlight (design §12, "o aprovador vê a alteração em destaque"): the "Cliente" badge and "saída
 * esperada alterada" in amber, the justification, who and when. The others follow with the kind of change. Without changes:
 * "Nenhum teste mudou.".
 */
export function TestChanges({ tests }: { tests: readonly DiffTestChange[] }) {
  const titleId = useId();
  // The highlighted first, each group in the order of the API.
  const ordered = [...tests.filter((test) => test.highlighted), ...tests.filter((test) => !test.highlighted)];
  const now = new Date();
  return (
    <section className="fc-version-tests-changed" aria-labelledby={titleId}>
      <Text as="h3" variant="heading-14" id={titleId} className="fc-versions-heading">
        Testes que mudaram
      </Text>
      {ordered.length === 0 ? (
        <Text as="p" variant="copy-14" emphasis="secondary" className="fc-versions-heading">
          Nenhum teste mudou.
        </Text>
      ) : (
        <ul className="fc-version-test-changes">
          {ordered.map((test) => (
            <li
              key={test.test_case_id}
              className={['fc-version-test-change', test.highlighted ? 'fc-version-test-change-highlighted' : null].filter(Boolean).join(' ')}
            >
              <div className="fc-versions-line">
                <Text variant="heading-14" className="fc-versions-wrap">
                  {test.name}
                </Text>
                <Badge tone={ORIGIN[test.origin].tone}>{ORIGIN[test.origin].label}</Badge>
                <Badge tone={test.highlighted ? 'amber' : 'gray'}>{CHANGE_LABEL[test.change]}</Badge>
              </div>
              {test.justification ? (
                <Text as="p" variant="copy-14" className="fc-versions-wrap fc-versions-heading">
                  <span className="fc-text-secondary">Justificativa: </span>
                  {test.justification}
                </Text>
              ) : null}
              {test.by ? (
                <Text as="p" variant="label-13" emphasis="secondary" className="fc-versions-heading">
                  {test.at ? `${test.by.name} · ${relativeTime(test.at, now)}` : test.by.name}
                </Text>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
