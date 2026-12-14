// Checks every test's tags and the Scoped tests checkboxes against the tag registry.
// Usage: pnpm check:tags. Exits 1 on any error. Needs neither eShop nor .env, so CI runs it.
import { readFileSync } from 'node:fs';
import { MODULES_FILE, SCOPED_TESTS_WORKFLOW, TAGS_FILE, TESTS_DIR, repoRelative } from '../test-tooling/paths';
import { readModules } from '../test-tooling/modules';
import { printProblems } from '../test-tooling/print';
import { checkTestTags, checkWorkflowTags } from '../test-tooling/tags/check';
import { readTagRegistry } from '../test-tooling/tags/registry';
import { scanTags } from '../test-tooling/tags/scan';
import { readDispatchInputs } from '../test-tooling/tags/workflow';
import { REPO_ROOT } from '../config/paths';

const { modules, problems: moduleProblems } = readModules(MODULES_FILE);
const { tags, problems: registryProblems } = readTagRegistry(TAGS_FILE, modules);
const { tests, problems: scanProblems } = scanTags(TESTS_DIR, REPO_ROOT);
const workflow = repoRelative(SCOPED_TESTS_WORKFLOW);
const { inputs, problems: workflowReadProblems } = readDispatchInputs(readFileSync(SCOPED_TESTS_WORKFLOW, 'utf8'));

const problems = [
  ...moduleProblems,
  ...registryProblems,
  ...scanProblems,
  ...workflowReadProblems.map((p) => ({ ...p, where: workflow })),
  ...checkTestTags(tests, tags, modules),
  ...checkWorkflowTags(inputs, tags, workflow),
];
printProblems(problems);

const errors = problems.filter((p) => p.level === 'error').length;
console.log(`${tests.length} test(s) read; ${tags.length} registered tag(s); ${errors} error(s).`);
if (errors > 0) process.exit(1);
