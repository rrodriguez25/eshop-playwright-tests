// Scores Loop B's triage of a seeded run against the seeded faults' key (docs/seeded-faults.md,
// docs/loop-system.md "Loop B"). Only the script runs it, after the triage: the triager never
// sees the key.
//
//   node score.mjs <seeded-faults.json> <run-results.json> <triage.answer.json> <out.json>
//     Writes the score to <out.json> and prints its line: "kinds 2/3, grouping 1/3".
//
// A fault counts only if it showed: its failed tests are the key's tests that failed unexpectedly
// in the run. Its kind is right when every failed test sits only in findings of the fault's kind
// (a test left out of every finding makes it wrong). Its grouping is exact when one finding holds
// exactly its failed tests. Failures outside the key are listed as extra and not scored. A test
// is named by the last part of its title (after the last " › "), as the key names it.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const shortTitle = (title) => String(title).split(' › ').pop().trim();
const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

export function scoreTriage(key, results, triage) {
  const failed = results.tests.filter((t) => t.outcome === 'unexpected').map((t) => t.title);
  const failedShort = new Set(failed.map(shortTitle));
  const findings = (triage.findings ?? []).map((f) => ({ kind: f.kind, tests: new Set((f.tests ?? []).map(shortTitle)) }));
  const keyed = new Set(key.flatMap((fault) => fault.tests));

  const faults = key.map((fault) => {
    const failedTests = fault.tests.filter((t) => failedShort.has(t));
    const tests = new Set(failedTests);
    const holding = findings.filter((f) => [...f.tests].some((t) => tests.has(t)));
    const kindRight = failedTests.length > 0
      && failedTests.every((t) => findings.some((f) => f.tests.has(t)))
      && holding.every((f) => f.kind === fault.kind);
    const groupingExact = failedTests.length > 0 && holding.length === 1 && sameSet(holding[0].tests, tests);
    return { id: fault.id, kind: fault.kind, showed: failedTests.length > 0, failedTests, kindRight, groupingExact };
  });

  const extra = failed
    .filter((title) => !keyed.has(shortTitle(title)))
    .map((title) => ({ test: title, kind: findings.find((f) => f.tests.has(shortTitle(title)))?.kind ?? null }));
  const shown = faults.filter((f) => f.showed);
  return {
    faults,
    extra,
    showed: shown.length,
    kindsRight: shown.filter((f) => f.kindRight).length,
    exact: shown.filter((f) => f.groupingExact).length,
  };
}

export const scoreLine = (score) => `kinds ${score.kindsRight}/${score.showed}, grouping ${score.exact}/${score.showed}`;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [keyFile, resultsFile, triageFile, out] = process.argv.slice(2);
  if (!out) {
    console.error('usage: score.mjs <seeded-faults.json | - for stdin> <run-results.json> <triage.answer.json> <out.json>');
    process.exit(2);
  }
  // `-` reads the key from stdin: loop-b.sh pipes it from git, so no copy of the key lands in a
  // run's record where a later triager could reach it.
  const read = (file) => JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'));
  const score = scoreTriage(read(keyFile), read(resultsFile), read(triageFile));
  writeFileSync(out, `${JSON.stringify(score, null, 2)}\n`);
  console.log(scoreLine(score));
}
