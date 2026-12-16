// Epic 10/11 simulated API: the answers (json, problem+json, Markdown) and the readers of a request (JSON, multipart, cursor), shared by its modules.
import type { Request } from '@playwright/test';
import { EXAMPLES, type Schemas } from './contract';
import type { RouteResponse } from './versions-simulation-model';

/** The cursor of a page: the position of its first item, as an opaque text. */
export function writeCursor(offset: number): string {
  return Buffer.from(`p:${offset}`, 'utf8').toString('base64url');
}

/** The position of a cursor (0 without one); `null` for a cursor this simulation did not make. */
export function readCursor(cursor: string | null): number | null {
  if (cursor === null) return 0;
  const match = /^p:(\d+)$/.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
  return match ? Number(match[1]) : null;
}

export const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

export const iso = (instant: number) => new Date(instant).toISOString();

export function json(status: number, body: unknown): RouteResponse {
  return { status, contentType: 'application/json', body };
}

export function markdown({ text, filename }: { text: string; filename: string }): RouteResponse {
  return { status: 200, contentType: 'text/markdown', body: text, headers: { 'content-disposition': `attachment; filename="${filename}"` } };
}

/** A problem+json body that is only the five members every problem has. */
type PlainProblem = { type: string; title: string; status: number; detail: string; code: string };

/** A problem+json body: the plain one, or the contract's type of each problem with members of its own (`fields`, `open_version`, `result_keys`…). */
export type ProblemExample =
  | PlainProblem
  | Schemas['InvalidDataProblem']
  | Schemas['DraftConflictProblem']
  | Schemas['DraftRunConflictProblem']
  | Schemas['VersionConflictProblem']
  | Schemas['TestCaseRejectedProblem']
  | Schemas['TriggerConflictProblem']
  | Schemas['ReprocessingConflictProblem']
  | Schemas['ResultKeysProblem'];

export function problem(example: ProblemExample): RouteResponse {
  return { status: example.status, contentType: 'application/problem+json', body: example };
}

/** The `409 version_not_published` of the contract: only the published version reprocesses, and `published_version` says which one. */
export function versionNotPublished(asked: unknown, published: number): Schemas['ReprocessingConflictProblem'] {
  return {
    ...EXAMPLES.VersionNotPublished,
    detail: `Só a versão publicada pode reprocessar. Publique a v${String(asked)} ou use a v${String(published)}.`,
    published_version: published,
  };
}

export function isMultipart(request: Request): boolean {
  return (request.headers()['content-type'] ?? '').startsWith('multipart/form-data');
}

export function readJson(request: Request): Record<string, unknown> | undefined {
  if (isMultipart(request)) return undefined;
  try {
    const body: unknown = request.postDataJSON();
    return isObject(body) ? body : undefined;
  } catch {
    return undefined;
  }
}

/** The `file` part of a `multipart/form-data` body: its file name and its bytes. */
export function readMultipartFile(request: Request): { name: string; content: Buffer } | null {
  const boundary = /boundary=(?:"([^"]+)"|([^;\s]+))/.exec(request.headers()['content-type'] ?? '');
  const body = request.postDataBuffer();
  const mark = boundary?.[1] ?? boundary?.[2];
  if (!mark || !body) return null;
  const text = body.toString('latin1');
  for (const part of text.split(`--${mark}`)) {
    const split = part.indexOf('\r\n\r\n');
    if (split < 0) continue;
    const headers = part.slice(0, split);
    if (!/name="file"/.test(headers)) continue;
    const name = /filename="([^"]*)"/.exec(headers)?.[1] ?? '';
    const content = part.slice(split + 4).replace(/\r\n$/, '');
    return { name: Buffer.from(name, 'latin1').toString('utf8'), content: Buffer.from(content, 'latin1') };
  }
  return null;
}
