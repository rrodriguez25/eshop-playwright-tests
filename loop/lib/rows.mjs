// Reads `scenarios:report <module> --json` for the loop's Write mode (Git Bash has no jq).
//
//   node rows.mjs missing <report.json> <patterns> <exclude-file> <out.md>
//     Writes the rows that still owe a test, one line each with the layers they owe, to <out.md>
//     and prints how many there are. <patterns> is "-" for every row, or ids and globs separated
//     by commas or spaces ("ORD-READ-*, ORD-VAL-CREATE-NO-ITEMS"). Rows listed in <exclude-file>
//     (one id per line; the file may be missing) are left out: the writer set them aside earlier
//     in the run.
//   node rows.mjs done <report.json>
//     Prints how many obligations are covered or blocked. A batch that doesn't raise it made no
//     progress.
//   node rows.mjs unnamed <report.json> <patterns> <out.md>
//     Mine: the module's inventory screens and endpoints no row names yet, narrowed by <patterns>
//     (ids and globs: "webapp:/user/*, POST /Account/Login"). Writes them to <out.md>, prints the count.
//   node rows.mjs unclaimed <unclaimed.json> <patterns> <out.md>
//     Harvest: tests that claim no row (`scenarios:report --unclaimed --json`), narrowed by
//     <patterns> over their spec files ("tests/ui/login.ui.spec.ts, tests/api/identity*").
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const [command, ...args] = process.argv.slice(2);

function readReport(file) {
  const report = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(report.rows)) throw new Error(`${file} isn't a single module's scenarios:report --json`);
  return report;
}

function matcher(patterns) {
  if (patterns === '-' || patterns.trim() === '') return () => true;
  // Commas separate patterns; so do spaces, except inside an endpoint id ("POST /Account/Login").
  const regexes = patterns
    .split(',')
    .map((p) => p.trim())
    .flatMap((p) => (/^(GET|POST|PUT|PATCH|DELETE) \S/.test(p) ? [p] : p.split(/\s+/)))
    .filter(Boolean)
    .map((p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`));
  return (id) => regexes.some((r) => r.test(id));
}

if (command === 'missing') {
  const [reportFile, patterns, excludeFile, out] = args;
  const report = readReport(reportFile);
  const wanted = matcher(patterns);
  const excluded = new Set(
    existsSync(excludeFile) ? readFileSync(excludeFile, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [],
  );
  const lines = [];
  for (const { row, obligations } of report.rows) {
    if (!wanted(row.id) || excluded.has(row.id)) continue;
    const layers = obligations.filter((o) => o.state === 'missing').map((o) => o.layer);
    if (layers.length === 0) continue;
    lines.push(`- ${row.id} (${layers.join(', ')}; ${row.kind}): ${row.behaviour}`);
  }
  writeFileSync(out, lines.length ? `${lines.join('\n')}\n` : '');
  console.log(lines.length);
} else if (command === 'done') {
  const report = readReport(args[0]);
  const done = report.rows.flatMap((r) => r.obligations).filter((o) => o.state === 'covered' || o.state === 'blocked');
  console.log(done.length);
} else if (command === 'unnamed') {
  const [reportFile, patterns, out] = args;
  const report = readReport(reportFile);
  const wanted = matcher(patterns);
  const items = [
    ...report.unnamedScreens.filter(wanted).map((s) => `- screen ${s}`),
    ...report.unnamedEndpoints.filter(wanted).map((e) => `- endpoint ${e}`),
  ];
  writeFileSync(out, items.length ? `${items.join('\n')}\n` : '');
  console.log(items.length);
} else if (command === 'unclaimed') {
  const [unclaimedFile, patterns, out] = args;
  const tests = JSON.parse(readFileSync(unclaimedFile, 'utf8'));
  if (!Array.isArray(tests) || tests.some((t) => typeof t.file !== 'string' || typeof t.title !== 'string')) {
    throw new Error(`${unclaimedFile} isn't scenarios:report --unclaimed --json (a base branch without --unclaimed?)`);
  }
  const wanted = matcher(patterns);
  const lines = tests
    .filter((t) => wanted(t.file))
    .map((t) => `- ${t.file}:${t.line} (${t.layer}${t.skipped ? ', skipped' : ''}): ${t.title}`);
  writeFileSync(out, lines.length ? `${lines.join('\n')}\n` : '');
  console.log(lines.length);
} else {
  console.error('usage: rows.mjs missing|done|unnamed|unclaimed ...');
  process.exit(2);
}
