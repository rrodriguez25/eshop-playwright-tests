// Loop B's report: the pull request's description and summary.md (docs/loop-system.md, "Loop B").
//
//   node triage-report.mjs body <run-dir> <out.md>
//
// Reads what loop-b.sh leaves in the run's folder: run-info.tsv, stop.txt, attention.txt,
// steps.tsv, evidence/run-results.json (the failures), triage.answer.json (the triager's
// findings), write.answer.json and fix-<r>.answer.json (the writer), review-<r>.answer.json (the
// reviewer) and, on a seeded run, score.json (score.mjs).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [command, ...args] = process.argv.slice(2);

const readJson = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
const readLines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim()) : []);
const list = (items) => items.map((i) => `- ${i}`).join('\n');
const tasks = (items) => items.map((i) => `- [ ] ${i}`).join('\n');
const yesNo = (value) => (value ? 'yes' : 'no');

function info(dir) {
  const map = new Map();
  for (const line of readLines(join(dir, 'run-info.tsv'))) {
    const [key, ...rest] = line.split('\t');
    map.set(key, rest.join('\t'));
  }
  return map;
}

/** A logged bug: its id and title, then Expected, Actual and Source each on a sub-bullet. */
function bugLine(bug) {
  const details = [['Expected', bug.expected], ['Actual', bug.actual], ['Source', bug.source]]
    .filter(([, value]) => value)
    .map(([label, value]) => `\n  - ${label}: ${value}`);
  return `${bug.id}: ${bug.title}${details.join('')}`;
}

function costTable(dir) {
  const steps = readLines(join(dir, 'steps.tsv')).map((l) => l.split('\t'));
  if (!steps.length) return [];
  const out = ['| Step | Agent | Result | Cost | Turns | Time |', '| --- | --- | --- | --- | --- | --- |'];
  let total = 0;
  for (const [step, agent, , status, answer, cost, turns, took] of steps) {
    total += Number(cost) || 0;
    const result = answer && answer !== '-' ? `${status} (${answer})` : status;
    out.push(`| ${step} | ${agent} | ${result} | $${(Number(cost) || 0).toFixed(2)} | ${turns} | ${Math.round(Number(took) / 60)} min |`);
  }
  out.push('', `Total: $${total.toFixed(2)}.`);
  return out;
}

/** The writer's answers, first pass then fix rounds, and the reviewer's, in order. */
function rounds(dir) {
  const writer = [readJson(join(dir, 'write.answer.json'))];
  const reviews = [];
  for (let r = 1; existsSync(join(dir, `review-${r}.answer.json`)) || existsSync(join(dir, `fix-${r}.answer.json`)); r++) {
    reviews.push(readJson(join(dir, `review-${r}.answer.json`)));
    writer.push(readJson(join(dir, `fix-${r}.answer.json`)));
  }
  return { writer: writer.filter(Boolean), reviews: reviews.filter(Boolean) };
}

function scoreSection(score) {
  const out = ['### Score', '', `**kinds ${score.kindsRight}/${score.showed}, grouping ${score.exact}/${score.showed}**`, ''];
  const shown = score.faults.filter((f) => f.showed);
  if (shown.length) {
    out.push('| Fault | Kind | Failed tests | Kind right | Grouping exact |', '| --- | --- | --- | --- | --- |');
    for (const f of shown) out.push(`| ${f.id} | ${f.kind} | ${f.failedTests.length} | ${yesNo(f.kindRight)} | ${yesNo(f.groupingExact)} |`);
    out.push('');
  }
  const gone = score.faults.filter((f) => !f.showed);
  if (gone.length) out.push(`${gone.map((f) => f.id).join(', ')}: didn't show (none of their tests failed), so not scored.`, '');
  if (score.extra.length) {
    out.push('Extra failures, outside the key and not scored:', list(score.extra.map((e) => `${e.test}: ${e.kind ?? 'in no finding'}`)), '');
  }
  return out;
}

function body(dir) {
  const run = info(dir);
  const stop = existsSync(join(dir, 'stop.txt')) ? readFileSync(join(dir, 'stop.txt'), 'utf8').trim() : '';
  const triage = readJson(join(dir, 'triage.answer.json'));
  const findings = triage?.findings ?? [];
  const seeded = run.get('seeded') === 'true';
  const [repo, commit = ''] = (run.get('eshop') ?? '').split('@');
  const out = [`## Loop B: triage of Regression run ${run.get('triaged_run')}`, ''];

  out.push(`[Regression run ${run.get('triaged_run')}](${run.get('run_url')}) · eShop \`${repo}@${commit.slice(0, 7)}\` · `
    + `${seeded ? 'seeded faults run (this pull request never merges)' : 'real run'} · ${run.get('failures') ?? '?'} failure(s).`, '');
  if (stop && !stop.startsWith('Done')) out.push(`**Stopped early:** ${stop}`, '');
  if (triage?.summary) out.push(triage.summary, '');

  const score = readJson(join(dir, 'score.json'));
  if (seeded && score) out.push(...scoreSection(score));

  const { writer, reviews } = rounds(dir);
  if (findings.length) {
    out.push('### Findings', '');
    findings.forEach((f, i) => {
      const done = f.kind === 'environment'
        ? 'Nothing changed: for a person (Needs attention).'
        : writer.length ? 'The writer acted on it; see the commits.' : 'Not acted on: the run stopped first.';
      out.push(`${i + 1}. **${f.kind}** (${f.confidence} confidence): ${f.cause}`);
      out.push(`   - Tests: ${f.tests.join('; ')}`);
      if (f.evidence?.length) out.push(`   - Evidence: ${f.evidence.join('; ')}`);
      if (f.writer) out.push(`   - For the writer: ${f.writer}`);
      out.push(`   - Done: ${done}`);
    });
    out.push('');
  }

  const bugs = new Map();
  for (const answer of writer) for (const bug of answer.bugs ?? []) bugs.set(bug.id, bug);
  if (bugs.size) out.push('### Issues found', '', list([...bugs.values()].map(bugLine)), '');

  const failures = (readJson(join(dir, 'evidence', 'run-results.json'))?.tests ?? [])
    .filter((t) => t.outcome === 'unexpected').map((t) => t.title);
  // A finding may name a test by its short title (after the last " › "), as score.mjs accepts.
  const short = (title) => String(title).split(' › ').pop().trim();
  const named = new Set(findings.flatMap((f) => f.tests).map(short));
  const failedShort = new Set(failures.map(short));
  const attention = [
    ...findings.filter((f) => f.kind === 'environment').map((f) => `Environment: ${f.cause}`),
    ...findings.filter((f) => f.kind !== 'environment' && f.confidence === 'low').map((f) => `Low confidence, check it: ${f.cause}`),
  ];
  const missing = failures.filter((t) => !named.has(short(t)));
  if (missing.length) attention.push(`In no finding, not triaged: ${missing.join('; ')}`);
  const unknown = findings.flatMap((f) => f.tests).filter((t) => !failedShort.has(short(t)));
  if (unknown.length) attention.push(`Not among the run's failures, though a finding names them: ${unknown.join('; ')}`);
  // Fix rounds resume the writer's session, so its last answer is its current to-do list and
  // checks; earlier answers' would repeat them.
  const lastWriter = writer.at(-1);
  attention.push(...(lastWriter?.todo ?? []));
  const lastReview = reviews.at(-1);
  if (lastReview?.status === 'pass') attention.push(...(lastReview.findings ?? []).filter((f) => f.severity === 'nit').map((f) => `Nit: \`${f.file}\`: ${f.summary}`));
  attention.push(...readLines(join(dir, 'attention.txt')));
  if (attention.length) out.push('### Needs attention', '', tasks([...new Set(attention)]), '');

  const checks = [...new Set([...(lastWriter?.checks ?? []), ...(lastReview?.checks ?? [])].map((c) => `\`${c.command}\`: ${c.result}`))];
  out.push('### Checks and cost', '');
  if (checks.length) out.push(list(checks), '');
  out.push(...costTable(dir));
  return `${out.join('\n').trimEnd()}\n`;
}

/** The findings the writer acts on, as Markdown for its prompt; nothing when there are none. */
function writerMarkdown(triage) {
  const quote = (value) => `"${String(value).replace(/"/g, '\\"')}"`;
  return (triage.findings ?? [])
    .filter((f) => f.kind === 'test-issue' || f.kind === 'eshop-bug')
    .map((f, i) => {
      const branch = { outdated: 'out of date', unreliable: 'unreliable' }[f.testIssue] ?? 'branch not given';
      const kind = f.kind === 'test-issue' ? `test-issue, ${branch}` : f.kind;
      const lines = [`${i + 1}. **${kind}**: ${f.cause}`,`   - Tests: ${f.tests.join('; ')}`];
      if (f.evidence?.length) lines.push(`   - Evidence: ${f.evidence.join('; ')}`);
      lines.push(`   - What to do: ${f.writer ?? '(no instruction: work it out from the cause and evidence)'}`);
      if (f.kind === 'eshop-bug' && f.bug) {
        const b = f.bug;
        const fields = [`--title ${quote(b.title)}`, `--priority ${b.priority}`, b.module ? `--module ${b.module}` : '', '--found triage',
          `--expected ${quote(b.expected)}`, `--actual ${quote(b.actual)}`, `--source ${quote(b.source)}`].filter(Boolean);
        lines.push(`   - Log it: \`pnpm bugs:add ${fields.join(' ')}\``);
      }
      return lines.join('\n');
    })
    .join('\n');
}

if (command === 'body') {
  writeFileSync(args[1], body(args[0]));
} else if (command === 'writer') {
  const triage = readJson(args[0]);
  if (!triage) {
    console.error(`triage-report.mjs writer: no triage answer at ${args[0]}`);
    process.exit(1);
  }
  const text = writerMarkdown(triage);
  if (text) console.log(text);
} else {
  console.error('usage: triage-report.mjs body <run-dir> <out.md> | writer <triage.answer.json>');
  process.exit(2);
}
