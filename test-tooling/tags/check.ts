/**
 * `pnpm check:tags`: every test's tags against the registry (conventions §9).
 */
import type { RegisteredTag } from './registry';
import type { TaggedTest } from './scan';
import type { ModuleEntry, Problem } from '../types';

const SUITE_TAG = '@suite';

/** Every way a test's tags break the rules: one area tag, registered tags, on the describe only. */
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
    if (areas.length > 1) {
      error(`has ${areas.length} area tags (${areas.join(', ')}): a test belongs to exactly one`);
      continue;
    }
    const area = areas[0];
    if (area === SUITE_TAG) {
      if (test.claimedIds.length > 0) error('@suite tests check the suite, not eShop: they claim no rows');
      continue;
    }
    for (const id of test.claimedIds) {
      const prefix = id.split('-')[0];
      const module = modules.find((m) => m.prefix === prefix);
      if (module && `@${module.id}` !== area) error(`claims ${id} of module ${module.id} but is tagged ${area}`);
    }
  }
  return problems;
}
