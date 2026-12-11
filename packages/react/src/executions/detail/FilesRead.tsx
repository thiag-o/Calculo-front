import { Badge, Text } from '../../design-system';
import type { Execution } from '../api';
import { shortHash } from '../failure-retry';

/** The Excel files the execution read: dataset, file, the cut SHA-256 (the whole one in the `title`) and "corrigido" (E11-20). */
export function FilesRead({ files }: { files: Execution['files_read'] }) {
  return (
    <section className="fc-execution-box" aria-label="Arquivos lidos">
      <Text as="h2" variant="heading-16">
        Arquivos lidos
      </Text>
      <ul className="fc-execution-files">
        {files.map((file) => (
          <li key={file.dataset_id} className="fc-execution-file">
            <Text as="span" variant="heading-14" className="fc-execution-wrap">
              {file.dataset_name}
            </Text>
            <Text as="span" variant="label-14" className="fc-execution-wrap">
              {file.file_name}
            </Text>
            <Text as="span" variant="mono-13" emphasis="secondary" title={file.sha256}>
              <span className="fc-visually-hidden">SHA-256 </span>
              {shortHash(file.sha256)}
            </Text>
            {file.corrected ? <Badge tone="blue">corrigido</Badge> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
