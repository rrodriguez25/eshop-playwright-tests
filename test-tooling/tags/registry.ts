/**
 * The tags specs may use: one area tag per module (`@<module id>`, from `test-tooling/modules.json`)
 * and the tags in `test-tooling/tags/tags.json` (`@suite`, the cross tags). See conventions §9.
 */
import { isRecord, readJson } from '../json';
import type { ModuleEntry, Problem } from '../types';

export type TagKind = 'area' | 'cross';

export interface RegisteredTag {
  tag: string;
  kind: TagKind;
  description: string;
  /** The module whose area tag this is; absent for tags from tags.json. */
  module?: string;
}

const TAG_PATTERN = /^@[a-z0-9]+(-[a-z0-9]+)*$/;
const KINDS: readonly string[] = ['area', 'cross'];

const isKind = (value: string): value is TagKind => KINDS.includes(value);

/** The module tags, then `file`'s tags, with every problem in `file`. */
export function readTagRegistry(file: string, modules: ModuleEntry[]): { tags: RegisteredTag[]; problems: Problem[] } {
  const tags: RegisteredTag[] = modules.map((m) => ({
    tag: `@${m.id}`, kind: 'area', module: m.id, description: `Tests of the ${m.name} module.`,
  }));
  const read = readJson(file);
  if ('error' in read) return { tags, problems: [{ level: 'error', where: file, message: `not valid JSON: ${read.error}` }] };
  const list = isRecord(read.value) ? read.value.tags : undefined;
  if (!Array.isArray(list)) return { tags, problems: [{ level: 'error', where: file, message: '"tags" is not a list' }] };

  const problems: Problem[] = [];
  const error = (message: string) => problems.push({ level: 'error', where: file, message });
  const listed = new Set<string>();
  list.forEach((raw: unknown, index) => {
    if (!isRecord(raw) || typeof raw.tag !== 'string' || typeof raw.kind !== 'string' || typeof raw.description !== 'string') {
      error(`tag ${index} needs tag, kind and description (strings)`);
      return;
    }
    const { tag, kind, description } = raw;
    if (!TAG_PATTERN.test(tag)) return error(`'${tag}' must be @ followed by lowercase words joined by dashes`);
    if (!isKind(kind)) return error(`'${tag}' kind must be area or cross`);
    const module = modules.find((m) => `@${m.id}` === tag);
    if (module) return error(`'${tag}' is already the tag of module ${module.id}`);
    if (listed.has(tag)) return error(`'${tag}' is listed twice`);
    listed.add(tag);
    tags.push({ tag, kind, description });
  });
  return { tags, problems };
}
