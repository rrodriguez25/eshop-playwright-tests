// Turns the agents' JSON answers into Markdown for the loop's Write mode (docs/loop-system.md).
//
//   node report.mjs batch <writer-answer.json>      What the writer says a batch does, for the reviewer's prompt.
//   node report.mjs findings <review-answer.json>   The reviewer's findings, for the writer's fix prompt.
//   node report.mjs set-aside <writer-answer.json>  The ids of rows the writer set aside, one per line.
//   node report.mjs nits <review-answer.json>       A passing review's nits, numbered; nothing when there are none.
//   node report.mjs disputed <writer-answer.json>   The findings the writer disputed, with its reasons.
//   node report.mjs body <run-dir> <out.md>          The run's report: the pull request's description and summary.md.
//
// `body` reads what loop.sh leaves in the run's folder: run-info.tsv (key, value), steps.tsv (one
// line per agent call, from run-agent.sh), attention.txt (the script's own notes), stop.txt (why
// the run stopped) and stops.txt (a resumed run's earlier stops, one per line). Write:
// batch-<n>-write / -fix-<r> / -review-<r>.answer.json and batch-<n>.outcome (pass, or why the batch stopped); after a nit round, batch-<n>-nits /
// -nits-review.answer.json and batch-<n>-nits.outcome (fixed, all disputed, or dropped: why). Mine and Harvest: <mode>.answer.json,
// <mode>-fix.answer.json after a fix round, and checks.txt (the script's checks).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [command, ...args] = process.argv.slice(2);

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const readLines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim()) : []);
const list = (items) => items.map((i) => `- ${i}`).join('\n');
// A GitHub task list: each item gets a box the person merging ticks once it's handled.
const tasks = (items) => items.map((i) => `- [ ] ${i}`).join('\n');
const quoted = (titles) => titles.map((t) => `"${t}"`).join(', ');

function rowLine(row) {
  if (row.result === 'set-aside') return `${row.id}: set aside. ${row.note ?? ''}`.trim();
  const how = row.result === 'blocked' ? 'blocked by a known bug' : 'covered';
  return `${row.id}: ${how}, by ${quoted(row.tests) || 'no test named'}`;
}

function checkLines(checks) {
  return (checks ?? []).map((c) => `\`${c.command}\`: ${c.result}`);
}

/**
 * A logged bug: its id and title, then Expected, Actual and Source each on a line of their own. An
 * answer written before those fields existed has one `evidence` string, kept on the title's line.
 */
function bugLine(bug) {
  if (bug.expected === undefined && bug.actual === undefined && bug.source === undefined) return `${bug.id}: ${bug.title}. ${bug.evidence ?? ''}`.trimEnd();
  const details = [['Expected', bug.expected], ['Actual', bug.actual], ['Source', bug.source]]
    .filter(([, value]) => value)
    .map(([label, value]) => `\n  - ${label}: ${value}`);
  return `${bug.id}: ${bug.title}${details.join('')}`;
}

function batchMarkdown(answer) {
  const parts = [answer.summary, '', 'Rows:', list((answer.rows ?? []).map(rowLine))];
  if (answer.added?.length) parts.push('', 'Added or changed:', list(answer.added.map((a) => `\`${a.file}\`: ${a.what}`)));
  if (answer.bugs?.length) parts.push('', 'Bugs logged:', list(answer.bugs.map(bugLine)));
  if (answer.disputed?.length) parts.push('', 'Findings disputed:', list(answer.disputed.map((d) => `${d.finding}: ${d.why}`)));
  if (answer.checks?.length) parts.push('', "The writer's checks:", list(checkLines(answer.checks)));
  return parts.join('\n');
}

function findingLine(f) {
  const where = f.line ? `${f.file}:${f.line}` : f.file;
  const scenario = f.failure_scenario ? ` When: ${f.failure_scenario}` : '';
  const unsure = f.uncertain ? ' (not verified)' : '';
  return `**${f.severity}**${unsure} \`${where}\`: ${f.summary}${scenario} Fix: ${f.fix}`;
}

/** A finding in the pull request's checklist: as findingLine, with the suggested fix on a line of its own. */
function findingItem(f) {
  return `${findingLine({ ...f, fix: '' }).replace(/ Fix: $/, '')}\n  - Fix: ${f.fix}`;
}

/**
 * How many tests the pull request adds, from the batches that passed review (the ones pushed):
 * unique test titles, so a test claiming two rows, or changed again in a later batch, counts once.
 * The description is rewritten after each batch, so the total grows as batches land.
 */
function testsWrittenLine(added) {
  const passed = added.filter((b) => b.outcome === 'passed');
  if (passed.length === 0) return '**Tests written:** none pushed yet.';
  const claimed = (b) => (b.writer.rows ?? []).filter((r) => r.result !== 'set-aside');
  const titles = (b) => new Set(claimed(b).flatMap((r) => r.tests ?? []));
  const tests = new Set(passed.flatMap((b) => [...titles(b)]));
  const rows = new Set(passed.flatMap((b) => claimed(b).map((r) => r.id)));
  const perBatch = passed.map((b) => `batch ${b.n}: ${titles(b).size}`).join(', ');
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  return `**Tests written:** ${count(tests.size, 'test', 'tests')} in ${count(passed.length, 'batch', 'batches')} (${perBatch}), claiming ${count(rows.size, 'row', 'rows')}.`;
}

/** How a batch's nit round ended, for its heading in Added; nothing when it had none. */
function nitNote(nits) {
  if (!nits.outcome) return nits.writer ? '; nit round not finished' : '';
  if (nits.outcome === 'fixed') return '; nits fixed and reviewed';
  if (nits.outcome === 'all disputed') return '; nits disputed';
  return '; nit fixes dropped';
}

/**
 * The early-stop line, when the run didn't finish. It leads "To do by hand". A run still going
 * (the description is updated after each batch) hasn't stopped, so it gets none.
 */
function stoppedEarly(stop) {
  return stop && !/^Done/.test(stop) && stop !== 'still running' ? [`The run stopped early: ${stop}`] : [];
}

/**
 * "Needs attention", split by what the person merging does with each item: fix or decide
 * before merging, do by hand (what the agents couldn't), or just know. The first two are task
 * lists, so each item can be ticked once it's handled; empty groups are left out.
 */
function attentionMarkdown(decide, todo, know) {
  if (!decide.length && !todo.length && !know.length) return ['Nothing.', ''];
  const out = [];
  if (decide.length) out.push('#### Fix or decide before merging', '', tasks(decide), '');
  if (todo.length) out.push('#### To do by hand', '', tasks(todo), '');
  if (know.length) out.push('#### Good to know', '', list(know), '');
  return out;
}

function findingsMarkdown(review) {
  const findings = review.findings ?? [];
  return findings.length ? findings.map((f, i) => `${i + 1}. ${findingLine(f)}`).join('\n') : '(none)';
}

// The run's files for batch n: the writer's last answer, the reviewer's answers in order.
function batchFiles(dir, n) {
  const files = readdirSync(dir);
  const round = (name, kind) => Number(name.match(new RegExp(`^batch-${n}-${kind}-(\\d+)\\.answer\\.json$`))?.[1] ?? NaN);
  const fixes = files.filter((f) => !Number.isNaN(round(f, 'fix'))).sort((a, b) => round(a, 'fix') - round(b, 'fix'));
  const reviews = files.filter((f) => !Number.isNaN(round(f, 'review'))).sort((a, b) => round(a, 'review') - round(b, 'review'));
  const first = `batch-${n}-write.answer.json`;
  const writer = fixes.at(-1) ?? (files.includes(first) ? first : undefined);
  const answer = (name) => (files.includes(name) ? readJson(join(dir, name)) : undefined);
  const nits = {
    outcome: readLines(join(dir, `batch-${n}-nits.outcome`))[0],
    writer: answer(`batch-${n}-nits.answer.json`),
    review: answer(`batch-${n}-nits-review.answer.json`),
  };
  // After a nit round that kept its commits (or committed nothing), its answer describes the batch.
  const nitsKept = nits.writer && (nits.outcome === 'fixed' || nits.outcome === 'all disputed');
  return {
    writer: nitsKept ? nits.writer : writer ? readJson(join(dir, writer)) : undefined,
    nits,
    writerAnswers: [first, ...fixes].filter((f) => files.includes(f)).map((f) => readJson(join(dir, f))),
    reviews: reviews.map((f) => readJson(join(dir, f))),
    outcome: readLines(join(dir, `batch-${n}.outcome`))[0] ?? 'not finished',
  };
}

function batchNumbers(dir) {
  const numbers = readdirSync(dir)
    .map((f) => Number(f.match(/^batch-(\d+)-write\.prompt\.md$/)?.[1] ?? NaN))
    .filter((n) => !Number.isNaN(n));
  return [...new Set(numbers)].sort((a, b) => a - b);
}

function body(dir) {
  const info = Object.fromEntries(readLines(join(dir, 'run-info.tsv')).map((l) => l.split('\t')));
  if (info.mode === 'mine' || info.mode === 'harvest') return mineBody(dir, info);
  const batches = batchNumbers(dir).map((n) => ({ n, ...batchFiles(dir, n) }));
  const stop = readLines(join(dir, 'stop.txt')).join(' ') || 'still running';
  const out = [];

  out.push(`## Loop A, Write: ${info.module ?? '?'}`, '');
  out.push(`Run \`${info.run_id ?? '?'}\`, started ${info.started ?? '?'}. ${stop}`);
  const earlier = readLines(join(dir, 'stops.txt'));
  if (earlier.length) out.push('', 'Earlier stops, each resumed:', list(earlier));
  if (info.rows && info.rows !== '-') out.push('', `Rows asked for: \`${info.rows}\``);
  if (info.notes) out.push('', `The requester's notes for this run are in \`${info.notes}\` on the machine that ran it.`);

  // Only batches that passed (or set their rows aside without a commit) are pushed: a batch that
  // stopped is in the run's worktree, not in the pull request, so nothing it says is reported.
  const written = batches.filter((b) => b.writer);
  const pushed = (b) => b.outcome === 'passed' || b.outcome.startsWith('nothing committed');
  const added = written.filter(pushed);
  const unpushed = written.filter((b) => !pushed(b));
  out.push('', testsWrittenLine(added));

  out.push('', '### Added', '');
  if (added.length === 0) out.push('Nothing yet.');
  for (const b of added) {
    const rounds = b.reviews.length;
    out.push(`**Batch ${b.n}** (${b.outcome}; ${rounds} review round${rounds === 1 ? '' : 's'}${nitNote(b.nits)}): ${b.writer.summary}`, '');
    out.push(list((b.writer.rows ?? []).filter((r) => r.result !== 'set-aside').map(rowLine)) || '- No row claimed.');
    if (b.writer.added?.length) out.push('', list(b.writer.added.map((a) => `\`${a.file}\`: ${a.what}`)));
    out.push('');
  }

  out.push('### Issues found', '');
  const bugs = added.flatMap((b) => b.writer.bugs ?? []);
  const blocked = added.flatMap((b) => (b.writer.rows ?? []).filter((r) => r.result === 'blocked'));
  if (bugs.length) out.push('Bugs logged in `data/bugs.json`:', list(bugs.map(bugLine)), '');
  if (blocked.length) out.push('Rows left blocked by a known bug:', list(blocked.map((r) => r.id)), '');
  if (!bugs.length && !blocked.length) out.push('None.', '');

  out.push('### Needs attention', '');
  const decide = [];
  const todo = stoppedEarly(stop);
  for (const b of unpushed) {
    todo.push(`Batch ${b.n} isn't in this pull request (${b.outcome}): its commits stay in the run's worktree, and its notes are left out of this description.`);
  }
  const know = [];
  for (const b of added) {
    for (const r of (b.writer.rows ?? []).filter((x) => x.result === 'set-aside')) {
      decide.push(`${r.id} was set aside, unclaimed: ${r.note ?? 'no reason given'}`);
    }
    for (const d of b.writerAnswers.flatMap((a) => a.disputed ?? [])) {
      decide.push(`Batch ${b.n}: the writer disputed "${d.finding}": ${d.why}`);
    }
    const last = b.reviews.at(-1);
    if (last?.status === 'pass') {
      const outcome = b.nits.outcome ?? '';
      const handled = outcome === 'fixed' || outcome === 'all disputed';
      const findings = (last.findings ?? []).filter((f) => !handled || f.severity !== 'nit');
      for (const f of findings) decide.push(`Batch ${b.n}, left by the passing review: ${findingItem(f)}`);
      if (handled) {
        for (const d of b.nits.writer?.disputed ?? []) decide.push(`Batch ${b.n}: the writer disputed a nit, "${d.finding}": ${d.why}`);
        for (const f of b.nits.review?.findings ?? []) decide.push(`Batch ${b.n}, left by the nit review: ${findingItem(f)}`);
      }
      if (outcome === 'fixed') know.push(`Batch ${b.n}: the writer fixed the passing review's nits, and a review of just those fixes passed.`);
      if (outcome.startsWith('dropped')) {
        know.push(`Batch ${b.n}: the nit fixes were dropped, so its nits are listed as the review left them. Why: ${outcome.replace(/^dropped: /, '')}`);
      }
    }
    for (const t of b.writer.todo ?? []) todo.push(`Batch ${b.n}: ${t}`);
    for (const n of [...(b.writer.notes ?? []), ...(b.writer.leftovers ?? [])]) know.push(`Batch ${b.n}: ${n}`);
    if (b.writer.data) know.push(`Batch ${b.n}, test data: ${b.writer.data}`);
  }
  todo.push(...readLines(join(dir, 'attention.txt')));
  know.push(...readLines(join(dir, 'notes.txt')));
  out.push(...attentionMarkdown(decide, todo, know));

  out.push('### Checks and cost', '');
  for (const b of added) {
    const last = b.reviews.at(-1);
    if (last?.checks?.length) out.push(`Batch ${b.n}, the reviewer's checks in its last round:`, list(checkLines(last.checks)), '');
  }
  out.push(...costTable(dir));
  return `${out.join('\n').trimEnd()}\n`;
}

// One line per agent call from steps.tsv, and the total.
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

// Mine and Harvest: one miner answer (the fix round's, when there was one) and the script's checks.
function mineBody(dir, info) {
  const mode = info.mode === 'harvest' ? 'Harvest' : 'Mine';
  const files = readdirSync(dir);
  const answerFile = [`${info.mode}-fix.answer.json`, `${info.mode}.answer.json`].find((f) => files.includes(f));
  const a = answerFile ? readJson(join(dir, answerFile)) : undefined;
  const stop = readLines(join(dir, 'stop.txt')).join(' ') || 'still running';
  const out = [`## Loop A, ${mode}: ${info.module ?? '?'}`, ''];
  out.push(`Run \`${info.run_id ?? '?'}\`, started ${info.started ?? '?'}. ${stop}`);
  if (info.rows && info.rows !== '-') out.push('', `Asked for: \`${info.rows}\``);
  if (info.notes) out.push('', `The requester's notes for this run are in \`${info.notes}\` on the machine that ran it.`);
  if (a) {
    out.push('', a.summary);
    out.push('', `**Merging this pull request approves the rows${mode === 'Harvest' ? ' and the claims' : ''}.** Write mode only uses rows on main.`);
  }

  const inventory = readLines(join(dir, 'inventory.md'));
  if (mode === 'Mine' && inventory.length) out.push('', '### Inventory', '', readFileSync(join(dir, 'inventory.md'), 'utf8').trimEnd());

  out.push('', '### Rows added', '');
  const rows = a?.rows ?? [];
  if (!rows.length) out.push('None.');
  for (const kind of ['happy', 'error', 'edge', 'regression']) {
    const ofKind = rows.filter((r) => r.kind === kind);
    const covers = (a?.kinds ?? []).find((k) => k.kind === kind)?.covers;
    if (!ofKind.length && !covers) continue;
    out.push(`**${kind}** (${ofKind.length})${covers ? `: ${covers}` : ''}`, '');
    if (ofKind.length) out.push(list(ofKind.map((r) => `${r.id}${r.suspected ? ' (suspected eShop bug)' : ''}: ${r.behaviour}`)), '');
  }

  if (mode === 'Harvest') {
    out.push('### Tests claimed', '');
    out.push(a?.claimed?.length ? list(a.claimed.map((c) => `${c.test}: ${c.rows.join(', ')}`)) : 'None.', '');
    if (a?.not_claimed?.length) out.push('Left unclaimed:', list(a.not_claimed.map((c) => `${c.test}: ${c.why}`)), '');
  }

  out.push('### Suspected eShop defects', '');
  out.push(a?.suspected?.length ? list(a.suspected.map((s) => `${s.row}: ${s.evidence}${s.seen ? ` Seen: ${s.seen}` : ''}`)) : 'None.', '');

  out.push('### Needs attention', '');
  const decide = [
    ...(a?.questions ?? []).map((q) => `Question: ${q}`),
    ...(a?.warnings ?? []).map((w) => `Warning: ${w.warning}. ${w.why}`),
  ];
  const todo = [...stoppedEarly(stop), ...(a?.todo ?? []), ...readLines(join(dir, 'attention.txt'))];
  const know = [
    ...(a?.claimable ?? []).map((c) => `Already checks a new row, for the test writer to claim: ${c.test} (${c.rows.join(', ')})`),
    ...(a?.gaps ?? []).map((g) => `Gap: ${g}`),
    ...(a?.notes ?? []),
    ...(a?.leftovers ?? []),
    ...(a?.data ? [`Probe data: ${a.data}`] : []),
    ...readLines(join(dir, 'notes.txt')),
  ];
  out.push(...attentionMarkdown(decide, todo, know));

  out.push('### Checks and cost', '');
  const scriptChecks = readLines(join(dir, 'checks.txt'));
  if (scriptChecks.length) out.push("The run's own checks before pushing:", list(scriptChecks), '');
  if (a?.checks?.length) out.push("The miner's checks:", list(checkLines(a.checks)), '');
  out.push(...costTable(dir));
  return `${out.join('\n').trimEnd()}\n`;
}

if (command === 'batch') {
  console.log(batchMarkdown(readJson(args[0])));
} else if (command === 'findings') {
  console.log(findingsMarkdown(readJson(args[0])));
} else if (command === 'set-aside') {
  const rows = readJson(args[0]).rows ?? [];
  for (const r of rows.filter((x) => x.result === 'set-aside')) console.log(r.id);
} else if (command === 'nits') {
  const nits = (readJson(args[0]).findings ?? []).filter((f) => f.severity === 'nit');
  if (nits.length) console.log(nits.map((f, i) => `${i + 1}. ${findingLine(f)}`).join('\n'));
} else if (command === 'disputed') {
  const disputed = readJson(args[0]).disputed ?? [];
  console.log(disputed.length ? list(disputed.map((d) => `"${d.finding}": ${d.why}`)) : '(none)');
} else if (command === 'body') {
  writeFileSync(args[1], body(args[0]));
} else {
  console.error('usage: report.mjs batch|findings|set-aside|nits|disputed|body ...');
  process.exit(2);
}
