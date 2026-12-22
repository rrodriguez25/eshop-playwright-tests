// Writes one Loop A run's launch files: the .sh with its settings, the .notes.md with the
// requester's notes (read from stdin), and the .cmd that runs the .sh with Git Bash. The
// loop-launch skill calls it; it never starts the run (docs/loop-system.md, "Starting a run").
//
//   node loop/lib/launch-files.mjs <mode> <module> --why "<one line>" [options] < notes.md
//   node loop/lib/launch-files.mjs resume <run id> --why "<one line>" [limits]
//   node loop/lib/launch-files.mjs triage <Regression run id> --why "<one line>" [options] < notes.md
//     Loop B (loop/loop-b.sh): files named <date>-b-triage-<run id>; options --local,
//     --base-branch, --timeout, --max-rounds, --repeat-each, --budget-usd.
//
// Options are loop.sh's, passed through: --rows, --timeout, --max-rounds, --max-batches,
// --repeat-each, --budget-usd, --usage-stop-pct, --base-branch, --local. A resume takes only the
// limits (the number options) and writes no notes file: the run keeps its own rows, notes, base
// branch and --local, and its files are named <date>-a-resume-<run id>. Two more are the
// launcher's own:
//   --dir <folder>      where to write (default: .loop/launch in the repository's main checkout,
//                       the one the person runs loops from, even when called from a worktree)
//   --date YYYY-MM-DD   the date in the file names (default: today)
// Files are named <date>-a-<mode>-<module>, with -2, -3... when that name is taken; none is
// ever overwritten. Prints the paths written. Exits 2 on a wrong request, writing nothing.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODES = ['write', 'mine', 'harvest'];
const NUMBER_OPTIONS = ['timeout', 'max-rounds', 'max-batches', 'repeat-each', 'budget-usd', 'usage-stop-pct'];
const TEXT_OPTIONS = ['rows', 'base-branch'];

function fail(message) {
  console.error(`launch-files: ${message}`);
  process.exit(2);
}

function parse(argv) {
  const [mode, module, ...rest] = argv;
  const options = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith('--')) fail(`unexpected argument '${arg}'`);
    const name = arg.slice(2);
    if (name === 'local') { options.local = true; continue; }
    const value = rest[++i];
    if (value === undefined || value === '') fail(`--${name} needs a value`);
    options[name] = value;
  }
  return { mode, module, options };
}

function mainCheckout() {
  // The first worktree git lists is the main checkout.
  const out = execFileSync('git', ['worktree', 'list', '--porcelain'], { encoding: 'utf8' });
  const first = out.split('\n').find((line) => line.startsWith('worktree '));
  if (!first) fail("couldn't find the repository's main checkout");
  return first.slice('worktree '.length).trim();
}

// The .cmd beside a launch script: Git Bash runs the .sh of the same name.
function cmdFile(title) {
  return ['@echo off', `rem ${title}. Runs the launch script beside this file with Git Bash.`,
    'call "%~dp0..\\..\\loop\\launch.cmd" "%~dpn0.sh"', ''].join('\r\n');
}

// `resume <run id>`: a .sh and .cmd that carry a stopped Write run on (loop.sh --resume). No notes
// file and no --rows, --base-branch or --local: a resume keeps the run's own. Exits when done.
function resume(runId, options) {
  if (!/^\d{4}-\d{2}-\d{2}-\d{6}-write-[a-z0-9-]+$/.test(runId ?? '')) {
    fail(`resume needs a Write run's id (<date>-<time>-write-<module>), not '${runId ?? ''}'`);
  }
  const why = options.why?.trim();
  if (!why || /[\r\n]/.test(why)) fail('--why needs one line saying what was asked for');
  for (const name of Object.keys(options)) {
    if (!['why', 'dir', 'date', ...NUMBER_OPTIONS].includes(name)) fail(`--${name} can't be given to a resume: it keeps the run's own`);
  }
  for (const name of NUMBER_OPTIONS) {
    if (name in options && !/^\d+(\.\d+)?$/.test(options[name])) fail(`--${name} must be a number`);
  }
  const date = options.date ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('--date must be YYYY-MM-DD');
  const dir = options.dir ? resolve(options.dir) : join(mainCheckout(), '.loop', 'launch');

  mkdirSync(dir, { recursive: true });
  let name = `${date}-a-resume-${runId}`;
  for (let n = 2; ['.sh', '.cmd'].some((ext) => existsSync(join(dir, name + ext))); n++) name = `${date}-a-resume-${runId}-${n}`;
  const title = `Loop A, resume ${runId}`;
  const args = [`loop/loop.sh --resume ${runId}`];
  for (const opt of NUMBER_OPTIONS) if (opt in options) args.push(`--${opt} ${options[opt]}`);
  const sh = [
    '#!/usr/bin/env bash',
    `# ${title}. Asked for on ${date}: ${why}`,
    '# Run it from your own terminal; loop.sh refuses to start from a Claude session.',
    'set -euo pipefail',
    'cd "$(git rev-parse --show-toplevel)"',
    `exec ${args.join(' \\\n  ')}`,
    '',
  ].join('\n');
  writeFileSync(join(dir, `${name}.sh`), sh);
  writeFileSync(join(dir, `${name}.cmd`), cmdFile(title));
  console.log(join(dir, `${name}.sh`));
  console.log(join(dir, `${name}.cmd`));
  process.exit(0);
}

// `triage <run id>`: Loop B's .sh, .notes.md and .cmd, named <date>-b-triage-<run id>. The .sh runs
// loop/loop-b.sh on the run. Takes --local, --base-branch and the limits Loop B has; no --rows.
const TRIAGE_NUMBER_OPTIONS = ['timeout', 'max-rounds', 'repeat-each', 'budget-usd'];
function triage(runId, options) {
  if (!/^\d+$/.test(runId ?? '')) fail(`triage needs a Regression run's id (the number in its URL), not '${runId ?? ''}'`);
  const why = options.why?.trim();
  if (!why || /[\r\n]/.test(why)) fail('--why needs one line saying what was asked for');
  for (const name of Object.keys(options)) {
    if (!['why', 'dir', 'date', 'local', 'base-branch', ...TRIAGE_NUMBER_OPTIONS].includes(name)) fail(`--${name} can't be given to triage: Loop B triages a run`);
  }
  for (const name of TRIAGE_NUMBER_OPTIONS) {
    if (name in options && !/^\d+(\.\d+)?$/.test(options[name])) fail(`--${name} must be a number`);
  }
  const date = options.date ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('--date must be YYYY-MM-DD');
  const dir = options.dir ? resolve(options.dir) : join(mainCheckout(), '.loop', 'launch');
  const notes = process.stdin.isTTY ? '' : readFileSync(0, 'utf8').replace(/\r\n/g, '\n').trim();

  mkdirSync(dir, { recursive: true });
  let name = `${date}-b-triage-${runId}`;
  for (let n = 2; ['.sh', '.cmd', '.notes.md'].some((ext) => existsSync(join(dir, name + ext))); n++) name = `${date}-b-triage-${runId}-${n}`;
  const title = `Loop B, triage of run ${runId}`;
  const args = [`loop/loop-b.sh --run ${runId}`];
  if ('base-branch' in options) args.push(`--base-branch ${quote(options['base-branch'])}`);
  for (const opt of TRIAGE_NUMBER_OPTIONS) if (opt in options) args.push(`--${opt} ${options[opt]}`);
  if (options.local) args.push('--local');
  args.push(`--notes .loop/launch/${name}.notes.md`);
  const sh = [
    '#!/usr/bin/env bash',
    `# ${title}. Asked for on ${date}: ${why}`,
    '# Run it from your own terminal; loop-b.sh refuses to start from a Claude session.',
    'set -euo pipefail',
    'cd "$(git rev-parse --show-toplevel)"',
    `exec ${args.join(' \\\n  ')}`,
    '',
  ].join('\n');
  writeFileSync(join(dir, `${name}.sh`), sh);
  writeFileSync(join(dir, `${name}.notes.md`), `${notes || 'No notes: the run triages what its options say.'}\n`);
  writeFileSync(join(dir, `${name}.cmd`), cmdFile(title));
  for (const ext of ['.sh', '.notes.md', '.cmd']) console.log(join(dir, name + ext));
  process.exit(0);
}

// A value for bash, in single quotes.
function quote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

const { mode, module, options } = parse(process.argv.slice(2));
if (mode === 'resume') resume(module, options);
if (mode === 'triage') triage(module, options);
if (!MODES.includes(mode)) fail(`mode must be one of ${MODES.join(', ')}, not '${mode ?? ''}'`);
const why = options.why?.trim();
if (!why || /[\r\n]/.test(why)) fail('--why needs one line saying what was asked for');

const known = ['why', 'dir', 'date', 'local', ...NUMBER_OPTIONS, ...TEXT_OPTIONS];
for (const name of Object.keys(options)) if (!known.includes(name)) fail(`unknown option --${name}`);
for (const name of NUMBER_OPTIONS) {
  if (name in options && !/^\d+(\.\d+)?$/.test(options[name])) fail(`--${name} must be a number`);
}

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const modules = JSON.parse(readFileSync(join(repo, 'test-tooling', 'modules.json'), 'utf8')).modules.map((m) => m.id);
if (!modules.includes(module)) fail(`unknown module '${module ?? ''}'; modules: ${modules.join(', ')}`);

const date = options.date ?? new Date().toISOString().slice(0, 10);
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('--date must be YYYY-MM-DD');
const dir = options.dir ? resolve(options.dir) : join(mainCheckout(), '.loop', 'launch');

const notes = process.stdin.isTTY ? '' : readFileSync(0, 'utf8').replace(/\r\n/g, '\n').trim();

mkdirSync(dir, { recursive: true });
let name = `${date}-a-${mode}-${module}`;
for (let n = 2; ['.sh', '.cmd', '.notes.md'].some((ext) => existsSync(join(dir, name + ext))); n++) {
  name = `${date}-a-${mode}-${module}-${n}`;
}

const title = `Loop A, ${mode[0].toUpperCase()}${mode.slice(1)}, ${module}`;
const args = [`loop/loop.sh ${mode} ${module}`];
for (const opt of [...TEXT_OPTIONS, ...NUMBER_OPTIONS]) {
  if (opt in options) args.push(`--${opt} ${opt === 'rows' || opt === 'base-branch' ? quote(options[opt]) : options[opt]}`);
}
if (options.local) args.push('--local');
args.push(`--notes .loop/launch/${name}.notes.md`);

const sh = [
  '#!/usr/bin/env bash',
  `# ${title}. Asked for on ${date}: ${why}`,
  '# Run it from your own terminal; loop.sh refuses to start from a Claude session.',
  'set -euo pipefail',
  'cd "$(git rev-parse --show-toplevel)"',
  `exec ${args.join(' \\\n  ')}`,
  '',
].join('\n');
const notesFile = `${notes || 'No notes: the run does what its mode and options say.'}\n`;
const cmd = cmdFile(title);

writeFileSync(join(dir, `${name}.sh`), sh);
writeFileSync(join(dir, `${name}.notes.md`), notesFile);
writeFileSync(join(dir, `${name}.cmd`), cmd);
console.log(join(dir, `${name}.sh`));
console.log(join(dir, `${name}.notes.md`));
console.log(join(dir, `${name}.cmd`));
