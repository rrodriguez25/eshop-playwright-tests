/**
 * `pnpm check:tags`: every test's tags against the registry (conventions §9).
 */
import type { RegisteredTag } from './registry';
import type { TaggedTest } from './scan';
import type { WorkflowInput } from './workflow';
import type { ModuleEntry, Problem } from '../types';

const SUITE_TAG = '@suite';
/** GitHub's limit on a workflow_dispatch trigger's inputs. */
export const MAX_DISPATCH_INPUTS = 25;
/** The Scoped tests input that takes a free-text --grep pattern, not a tag. */
export const FREE_TEXT_INPUT = 'other';
/** The one tag ticked by default. */
const DEFAULT_TICKED = '@smoke';

/**
 * Every way the Scoped tests checkboxes differ from the registry: one boolean input per registered
 * tag, its id the tag without `@`, its description the tag, the tag's description as the comment
 * above it, ticked by default only for @smoke.
 */
export function checkWorkflowTags(inputs: WorkflowInput[], tags: RegisteredTag[], where: string): Problem[] {
  const problems: Problem[] = [];
  const error = (message: string, line?: number) =>
    problems.push({ level: 'error', where: line === undefined ? where : `${where}:${line}`, message });
  if (inputs.length > MAX_DISPATCH_INPUTS) {
    error(`${inputs.length} inputs: GitHub allows at most ${MAX_DISPATCH_INPUTS} workflow_dispatch inputs`);
  }
  for (const tag of tags) {
    const id = tag.tag.slice(1);
    const input = inputs.find((i) => i.id === id);
    if (!input) {
      error(`'${tag.tag}' has no checkbox: add input '${id}' (description '${tag.tag}')`);
      continue;
    }
    if (input.description !== tag.tag) error(`input '${id}' description must be '${tag.tag}'`, input.line);
    if (input.comment !== tag.description) {
      error(`input '${id}' needs the comment '# ${tag.description}' directly above it`, input.line);
    }
    if (input.type !== 'boolean') error(`input '${id}' must be type: boolean`, input.line);
    const expected = tag.tag === DEFAULT_TICKED ? 'true' : 'false';
    if (input.default !== expected) error(`input '${id}' default must be ${expected}`, input.line);
  }
  for (const input of inputs) {
    if (input.id === FREE_TEXT_INPUT || tags.some((t) => t.tag === `@${input.id}`)) continue;
    error(`input '${input.id}' is not a registered tag (@${input.id}); remove it or register the tag`, input.line);
  }
  return problems;
}

/**
 * Every way a test's tags break the rules: registered tags, on the describe only, and area tags
 * with the owner's first (one area tag when the test claims no rows; `@suite` always alone).
 */
export function checkTestTags(tests: TaggedTest[], tags: RegisteredTag[], modules: ModuleEntry[]): Problem[] {
  const byTag = new Map(tags.map((t) => [t.tag, t]));
  const areaTags = tags.filter((t) => t.kind === 'area').map((t) => t.tag);
  const problems: Problem[] = [];

  for (const test of tests) {
    const error = (message: string) => problems.push({ level: 'error', where: `${test.file}:${test.line} ${test.title}`, message });
    if (!test.insideDescribe) {
      error("is outside any test.describe: wrap it in its feature's describe, which carries the tags");
      continue;
    }
    if (test.ownTag) error('has its own tag: tags go on the test.describe only, never on a test or in claims()');
    for (const tag of test.tags) {
      if (!byTag.has(tag)) {
        error(`'${tag}' is not a registered tag (test-tooling/tags/tags.json or a module in test-tooling/modules.json)`);
      }
    }
    const areas = test.tags.filter((tag) => byTag.get(tag)?.kind === 'area');
    if (areas.length === 0) {
      error(`has no area tag: add one of ${areaTags.join(', ')}`);
      continue;
    }
    if (areas.length > 1 && areas.includes(SUITE_TAG)) {
      error('@suite never combines with a module tag');
      continue;
    }
    if (areas.length > 1 && test.claimedIds.length === 0) {
      error(`has ${areas.length} area tags (${areas.join(', ')}) but claims no rows: a test that claims none has exactly one`);
      continue;
    }
    // The owner, the module of the rows the test claims, comes first; the rest are modules it sets up or observes.
    const owner = areas[0];
    if (owner === SUITE_TAG) {
      if (test.claimedIds.length > 0) error('@suite tests check the suite, not eShop: they claim no rows');
      continue;
    }
    for (const id of test.claimedIds) {
      const prefix = id.split('-')[0];
      const module = modules.find((m) => m.prefix === prefix);
      if (module && `@${module.id}` !== owner) {
        error(`claims ${id} of module ${module.id} but its first area tag is ${owner}: the owner's tag comes first`);
      }
    }
  }
  return problems;
}
