/**
 * Adds what the Allure report groups and links by to each allure-results file, before
 * `allure generate`: a `module` label from the row the test claims (else its area tag), a
 * `knownBug` label for a present known bug, and links from claimed rows to their catalog and from the bug to data/bugs.json.
 * Everything comes from data already in the results, so test code needs no Allure import:
 * `knownBug()`'s runtime annotation never reaches Allure, but its step does
 * (`Known bug <id>: <title>`), failed when the bug showed and the test passed as expected.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isRecord } from '../json';
import { testArea } from './area';

export const KNOWN_BUG_STEP = /^Known bug (issue-\d{4}-\d{2}-\d{2}-\d{5}):/;
const ROW_ID = /^([A-Z]{2,4})-[A-Z0-9-]+$/;

export interface LabelContext {
  /** Area tags, with `@`. */
  areas: ReadonlySet<string>;
  /**
   * Every registered tag (areas and cross tags), with `@`. Only these stay Allure tags: the row
   * ids `claims()` adds as tags (for --grep) become links to their catalog instead.
   */
  tags: ReadonlySet<string>;
  /** Row prefix (`CAT`) → repo path of its catalog JSON. */
  catalogFiles: ReadonlyMap<string, string>;
  /** Row prefix (`CAT`) → module id (`catalog`): a test's module is its claimed row's. */
  moduleByPrefix: ReadonlyMap<string, string>;
  /** `https://github.com/<owner>/<repo>/blob/<sha>/`. */
  blobBase: string;
}

interface Label { name: string; value: string }
interface Link { name: string; url: string; type: string }

const isLabel = (value: unknown): value is Label => isRecord(value) && typeof value.name === 'string' && typeof value.value === 'string';
const isLink = (value: unknown): value is Link => isRecord(value) && typeof value.name === 'string' && typeof value.url === 'string';

/** The bug id of a failed known-bug step at any depth, or null. */
function failedKnownBug(steps: unknown): string | null {
  if (!Array.isArray(steps)) return null;
  for (const step of steps) {
    if (!isRecord(step)) continue;
    const match = typeof step.name === 'string' ? KNOWN_BUG_STEP.exec(step.name) : null;
    if (match?.[1] !== undefined && step.status === 'failed') return match[1];
    const nested = failedKnownBug(step.steps);
    if (nested !== null) return nested;
  }
  return null;
}

export function labelAllureResult(result: unknown, context: LabelContext): unknown {
  if (!isRecord(result) || !Array.isArray(result.labels)) return result;
  const all: Label[] = result.labels.filter(isLabel);
  const tags = all.filter((l) => l.name === 'tag').map((l) => l.value);
  const labels = all.filter((l) => l.name !== 'tag' || context.tags.has(`@${l.value}`));
  const links: Link[] = Array.isArray(result.links) ? result.links.filter(isLink) : [];
  const addLabel = (label: Label) => {
    if (!labels.some((l) => l.name === label.name && l.value === label.value)) labels.push(label);
  };
  const addLink = (link: Link) => {
    if (!links.some((l) => l.name === link.name && l.url === link.url)) links.push(link);
  };

  const area = testArea(tags.map((tag) => `@${tag}`), tags.filter((tag) => ROW_ID.test(tag)), context.areas, context.moduleByPrefix);
  if (area !== null && !labels.some((l) => l.name === 'module')) addLabel({ name: 'module', value: area });
  for (const tag of tags) {
    const prefix = ROW_ID.exec(tag)?.[1];
    const file = prefix === undefined ? undefined : context.catalogFiles.get(prefix);
    if (file !== undefined) addLink({ name: tag, url: `${context.blobBase}${file}`, type: 'tms' });
  }
  const bug = result.status === 'passed' ? failedKnownBug(result.steps) : null;
  if (bug !== null) {
    addLabel({ name: 'knownBug', value: bug });
    addLink({ name: bug, url: `${context.blobBase}data/bugs.json`, type: 'issue' });
  }
  return { ...result, labels, links };
}

/** Rewrites every `*-result.json` in the folders. */
export function labelAllureResults(dirs: string[], context: LabelContext): { files: number; knownBugs: number } {
  let files = 0;
  let knownBugs = 0;
  for (const dir of dirs) {
    for (const name of readdirSync(dir).filter((n) => n.endsWith('-result.json'))) {
      const file = path.join(dir, name);
      let parsed: unknown;
      try {
        parsed = JSON.parse(readFileSync(file, 'utf8'));
      } catch {
        // A worker killed mid-write leaves a truncated file; Allure skips it too.
        console.warn(`::warning::${name} in ${dir} is not valid JSON; left unlabelled`);
        continue;
      }
      const labelled = labelAllureResult(parsed, context);
      writeFileSync(file, JSON.stringify(labelled));
      files += 1;
      if (isRecord(labelled) && Array.isArray(labelled.labels) && labelled.labels.some((l) => isLabel(l) && l.name === 'knownBug')) {
        knownBugs += 1;
      }
    }
  }
  return { files, knownBugs };
}
