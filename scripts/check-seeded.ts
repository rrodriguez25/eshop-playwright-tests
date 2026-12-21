// Checks the seeded faults' answer key: every fault is well formed and every test it names is
// one test in the suite. Usage: pnpm check:seeded. Exits 1 on any error. Needs neither eShop nor
// .env, so CI runs it. Rules: docs/seeded-faults.md.
import { readFileSync } from 'node:fs';
import { REPO_ROOT } from '../config/paths';
import { SEEDED_FAULTS_FILE, TESTS_DIR, repoRelative } from '../test-tooling/paths';
import { printProblems } from '../test-tooling/print';
import { checkSeededFaults, parseSeededFaults } from '../test-tooling/seeded/key';
import { scanTags } from '../test-tooling/tags/scan';

let faults;
try {
  faults = parseSeededFaults(JSON.parse(readFileSync(SEEDED_FAULTS_FILE, 'utf8')));
} catch (error) {
  console.error(`${repoRelative(SEEDED_FAULTS_FILE)}: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
const { tests, problems: scanProblems } = scanTags(TESTS_DIR, REPO_ROOT);
const problems = [...scanProblems, ...checkSeededFaults(faults, tests.map((t) => t.title))];
printProblems(problems);

const errors = problems.filter((p) => p.level === 'error').length;
const named = faults.reduce((sum, fault) => sum + fault.tests.length, 0);
console.log(`${faults.length} seeded fault(s), ${named} test(s) checked; ${errors} error(s).`);
if (errors > 0) process.exit(1);
