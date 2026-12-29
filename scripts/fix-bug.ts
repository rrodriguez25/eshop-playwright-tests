// Marks a known eShop bug fixed in data/bugs.json: sets status, fixedOn (today), fixedBy and fix.
// The only way a bug becomes fixed: the issue fixer's suite PR (--by issue-fixer) or Loop B
// confirming a looks-fixed bug (--by developer) runs it, once the fix is proven.
// Usage: pnpm bugs:fix <bug id> --by <issue-fixer|developer> --fix <https link to the PR or commit>
// Needs neither eShop nor .env.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { localDate, markFixed, parseBugs } from '../test-tooling/bugs/bug-list';
import { BUGS_FILE } from '../test-tooling/paths';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    by: { type: 'string' },
    fix: { type: 'string' },
  },
});

const [id] = positionals;
if (id === undefined || positionals.length > 1 || values.by === undefined || values.fix === undefined) {
  console.error('Usage: pnpm bugs:fix <bug id> --by <issue-fixer|developer> --fix <https link to the PR or commit>');
  process.exit(1);
}

try {
  const bugs = parseBugs(JSON.parse(readFileSync(BUGS_FILE, 'utf8')));
  // markFixed validates every value the same way loading bugs.json does.
  const updated = markFixed(bugs, id, { fixedBy: values.by, fix: values.fix, fixedOn: localDate(new Date()) });
  writeFileSync(BUGS_FILE, `${JSON.stringify(updated, null, 2)}\n`);
  console.log(`Marked ${id} fixed by ${values.by}: ${values.fix}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
