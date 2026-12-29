// Marks an open eShop bug obsolete in data/bugs.json: eShop removed the behaviour before the bug
// was fixed, so there is nothing left to fix. Sets status, obsoleteOn (today) and removedBy. Run it
// in the PR that retires the bug's tests and rows (docs/playwright-conventions.md §9).
// Usage: pnpm bugs:obsolete <bug id> --removed-by <https link to the commit or PR that removed the behaviour>
// Needs neither eShop nor .env.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { localDate, markObsolete, parseBugs } from '../test-tooling/bugs/bug-list';
import { BUGS_FILE } from '../test-tooling/paths';

const USAGE = 'Usage: pnpm bugs:obsolete <bug id> --removed-by <https link to the commit or PR that removed the behaviour>';

let parsed;
try {
  parsed = parseArgs({ allowPositionals: true, options: { 'removed-by': { type: 'string' } } });
} catch (error) {
  console.error(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
  process.exit(1);
}
const { values, positionals } = parsed;
const [id] = positionals;
const removedBy = values['removed-by'];
if (id === undefined || positionals.length > 1 || removedBy === undefined) {
  console.error(USAGE);
  process.exit(1);
}

try {
  const bugs = parseBugs(JSON.parse(readFileSync(BUGS_FILE, 'utf8')));
  // markObsolete validates every value the same way loading bugs.json does.
  const updated = markObsolete(bugs, id, { removedBy, obsoleteOn: localDate(new Date()) });
  writeFileSync(BUGS_FILE, `${JSON.stringify(updated, null, 2)}\n`);
  console.log(`Marked ${id} obsolete, removed by ${removedBy}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
