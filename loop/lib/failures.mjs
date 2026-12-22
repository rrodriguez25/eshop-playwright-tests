// The failures Loop B triages, from a Regression run's run-results.json (docs/loop-system.md,
// "Loop B"). A failure is a test whose outcome is `unexpected`: a known bug that showed is
// `expected`, already logged, and not triaged again.
//
//   node failures.mjs <run-results.json> <out.md>
//     Writes one section per failure (title, file:line, project, status, error, steps, evidence
//     files) to <out.md> and prints how many there are.
//   node failures.mjs files <run-results.json>
//     Prints each failing spec file once.
import { readFileSync, writeFileSync } from 'node:fs';

const [command, ...args] = process.argv.slice(2);

function failures(file) {
  const results = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(results.tests)) throw new Error(`${file} isn't a run-results.json: it has no tests`);
  return results.tests.filter((t) => t.outcome === 'unexpected');
}

function section(t) {
  const evidence = Object.entries(t.evidence ?? {}).map(([kind, name]) => `${kind}: ${name}`);
  return [
    `## ${t.title}`,
    '',
    `- File: ${t.file}:${t.line}`,
    `- Project: ${t.project}`,
    `- Status: ${t.status} (retries: ${t.retries ?? 0}, ${t.durationMs ?? 0} ms)`,
    `- Evidence: ${evidence.length ? evidence.join(', ') : 'none attached'}`,
    '- Steps:',
    ...(t.steps?.length ? t.steps.map((s) => `  - ${s}`) : ['  - (none recorded)']),
    '- Error:',
    '',
    '```',
    String(t.error ?? '').trim() || '(no error text)',
    '```',
    '',
  ].join('\n');
}

if (command === 'files') {
  for (const file of new Set(failures(args[0]).map((t) => t.file))) console.log(file);
} else if (command && args.length === 1) {
  const list = failures(command);
  const head = `# Failures to triage (${list.length})\n\n`;
  writeFileSync(args[0], head + list.map(section).join('\n'));
  console.log(list.length);
} else {
  console.error('usage: failures.mjs <run-results.json> <out.md> | failures.mjs files <run-results.json>');
  process.exit(2);
}
