import { useState } from 'react';
import { Button } from '../../../design-system';
import { NewerVersionBadgeMark } from '../../component-instance/version-notice/marks';
import { newerVersionText, updateToText, versionMessageText } from '../../component-instance/version-notice/messages';
import { NewerVersionStrip, UpdatedNote } from '../../component-instance/version-notice/strip';
import { READ_ONLY_REASON } from '../../draft';
import type { OriginVersion } from '../queries';
import { NOTICE_LABEL } from './messages';
import { useNewerDependencyVersion } from './newerVersion';

export interface DependencyVersionNoticeProps {
  workflowId: string;
  /** The version pinned in the draft now. */
  version: number | null;
  /** The name of the workflow of origin (or the alias while it is not known). */
  name: string;
  /** The list of versions of the origin; `undefined` while it loads or if it failed. */
  versions: readonly OriginVersion[] | undefined;
  readOnly: boolean;
  /** Pins the version in the draft, as any other edit. */
  onUpdate: (version: number) => void;
}

/**
 * The strip of a newer version of the origin (E13-45), the same design as the one of a component (E12-28), without
 * **Simular**: the badge, the date, author and message of the version (from the list of versions) and
 * **Atualizar para a v2**. It blocks nothing and is not a problem of the analysis.
 */
export function DependencyVersionNotice({ workflowId, version, name, versions, readOnly, onUpdate }: DependencyVersionNoticeProps) {
  const newer = useNewerDependencyVersion(workflowId, version);
  const [updatedTo, setUpdatedTo] = useState<number | null>(null);
  if (newer === null) return updatedTo !== null && version === updatedTo ? <UpdatedNote version={updatedTo} /> : null;
  // Without the details the strip says the number the analysis knows and keeps the button.
  const details = versions?.find((candidate) => candidate.number === newer) ?? null;

  return (
    <NewerVersionStrip
      label={NOTICE_LABEL}
      badge={<NewerVersionBadgeMark latest={newer} />}
      text={newerVersionText(name, newer, details)}
      message={details?.message ? versionMessageText(details.message) : null}
      actions={
        <Button
          size="small"
          variant="primary"
          disabledReason={readOnly ? READ_ONLY_REASON : undefined}
          onClick={() => {
            setUpdatedTo(newer);
            onUpdate(newer);
          }}
        >
          {updateToText(newer)}
        </Button>
      }
    />
  );
}
