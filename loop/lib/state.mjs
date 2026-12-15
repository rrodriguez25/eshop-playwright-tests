// A Write run's place, kept in its record as state.tsv, so `loop.sh --resume` can carry the run
// on from the step that stopped (docs/loop-system.md, "Resuming a run").
//
//   node state.mjs set <state.tsv> KEY=VALUE ...   sets keys, keeping the others
//   node state.mjs get <state.tsv> <key>           prints a value, or nothing
//   node state.mjs next <state.tsv>                prints where a resume starts:
//     new-batch     the last batch was pushed (or none started): the next batch, as usual
//     rewrite       the writer's first pass was cut off: back to the batch's base, write again
//     review <r>    the writer finished (r = 1) or fix round r-1 did: review round r
//     fix <r>       review round r asked for changes: fix round r in the writer's session
//     nits          the batch passed review: its nit round
//     nits-review   the nit round's writer finished: the nits' review
//     finish        the nit round finished: coverage, push and pull request
//
// The keys loop.sh writes: batch, passed, base, writer_session, writer_answer, review_answer,
// nits_before and step (write-started, write, review-<r>:<verdict>, fix-<r>, nits, nits-review,
// pushed).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

function read(file) {
  const state = new Map();
  if (!existsSync(file)) return state;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const tab = line.indexOf('\t');
    if (tab > 0) state.set(line.slice(0, tab), line.slice(tab + 1));
  }
  return state;
}

function next(step) {
  if (step === undefined || step === 'pushed') return 'new-batch';
  if (step === 'write-started') return 'rewrite';
  if (step === 'write') return 'review 1';
  if (step === 'nits') return 'nits-review';
  if (step === 'nits-review') return 'finish';
  const review = step.match(/^review-(\d+):(pass|changes-needed)$/);
  if (review) return review[2] === 'pass' ? 'nits' : `fix ${review[1]}`;
  const fix = step.match(/^fix-(\d+)$/);
  if (fix) return `review ${Number(fix[1]) + 1}`;
  return null;
}

const [command, file, ...args] = process.argv.slice(2);
if (command === 'set') {
  const state = read(file);
  for (const pair of args) {
    const at = pair.indexOf('=');
    if (at < 1) throw new Error(`not KEY=VALUE: ${pair}`);
    state.set(pair.slice(0, at), pair.slice(at + 1).replace(/[\t\r\n]/g, ' '));
  }
  writeFileSync(file, [...state].map(([key, value]) => `${key}\t${value}\n`).join(''));
} else if (command === 'get') {
  const value = read(file).get(args[0]);
  if (value !== undefined) console.log(value);
} else if (command === 'next') {
  const step = read(file).get('step');
  const where = next(step);
  if (!where) {
    console.error(`state.mjs: don't know where to resume after step '${step}'`);
    process.exit(1);
  }
  console.log(where);
} else {
  console.error('usage: state.mjs set|get|next <state.tsv> ...');
  process.exit(2);
}
