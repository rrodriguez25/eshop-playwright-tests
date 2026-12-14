/**
 * Reads the `workflow_dispatch` inputs of a workflow file (the Scoped tests checkboxes), line by line
 * by indentation: enough for the plain block GitHub workflows use, with no YAML library.
 */
import type { Problem } from '../types';

export interface WorkflowInput {
  id: string;
  description: string;
  type: string;
  default: string;
  /** The text of a `# …` line directly above the input's id, without `# `; null when there is none. */
  comment: string | null;
  /** 1-based line of the input's id. */
  line: number;
}

const indentOf = (line: string) => line.length - line.trimStart().length;

/** A scalar's value without its quotes: `'it''s'` → `it's`, `"x"` → `x`, `x` → `x`. */
function unquote(raw: string): string {
  const value = raw.trim();
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) return value.slice(1, -1);
  return value;
}

/** Index of the first line after `from` that is `key:` at an indent deeper than `parentIndent`, or -1. */
function findKey(lines: string[], from: number, parentIndent: number, key: string): number {
  for (let i = from; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    if (indentOf(line) <= parentIndent) return -1;
    if (line.trim() === `${key}:`) return i;
  }
  return -1;
}

export function readDispatchInputs(text: string): { inputs: WorkflowInput[]; problems: Problem[] } {
  const lines = text.split(/\r?\n/);
  const on = lines.findIndex((l) => /^on:\s*$/.test(l) || /^['"]on['"]:\s*$/.test(l));
  const dispatch = on < 0 ? -1 : findKey(lines, on + 1, 0, 'workflow_dispatch');
  const inputsAt = dispatch < 0 ? -1 : findKey(lines, dispatch + 1, indentOf(lines[dispatch] ?? ''), 'inputs');
  if (inputsAt < 0) return { inputs: [], problems: [{ level: 'error', where: 'workflow', message: 'no workflow_dispatch inputs found' }] };

  const inputsIndent = indentOf(lines[inputsAt] ?? '');
  const inputs: WorkflowInput[] = [];
  let childIndent = -1;
  let current: WorkflowInput | null = null;
  for (let i = inputsAt + 1; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const indent = indentOf(line);
    if (indent <= inputsIndent) break;
    if (childIndent < 0) childIndent = indent;
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(trimmed);
    if (!match) continue;
    const [, key = '', value = ''] = match;
    if (indent === childIndent) {
      const above = (lines[i - 1] ?? '').trim();
      current = {
        id: key, description: '', type: '', default: '',
        comment: above.startsWith('#') ? above.replace(/^#\s?/, '') : null, line: i + 1,
      };
      inputs.push(current);
    } else if (current && (key === 'description' || key === 'type' || key === 'default')) {
      current[key] = unquote(value);
    }
  }
  return { inputs, problems: [] };
}
