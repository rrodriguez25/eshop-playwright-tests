// PreToolUse hook for loop sessions (docs/loop-system.md, "Safety"). It refuses:
// - any shell command that reaches a remote (git push, git remote, gh): the loop's scripts push
//   and open pull requests, its agents never do;
// - a package manager (pnpm, npm, npx, yarn) run anywhere but the run's own checkout: in another
//   folder, such as eShop's clone, it would install packages there;
// - a file edit outside the run's own checkout, such as in eShop's clone, which is read-only.
// Claude Code sends the tool call as JSON on stdin, with the session's folder in `cwd`, and sets
// CLAUDE_PROJECT_DIR to the checkout. Exit code 2 refuses the call, with stderr as the reason
// the agent sees.
import { readFileSync, realpathSync } from 'node:fs';
import { posix, win32 } from 'node:path';

const call = JSON.parse(readFileSync(0, 'utf8'));
const project = normalise(process.env.CLAUDE_PROJECT_DIR ?? '');

/** A path in one form for comparing: forward slashes, lower case, `/c/x` as `c:/x`. */
function normalise(path) {
  return String(path)
    .replace(/\\/g, '/')
    .replace(/^\/([a-zA-Z])\//, '$1:/')
    .replace(/\/+$/, '')
    .toLowerCase();
}

function inProject(path) {
  if (!project) return true;
  const p = normalise(path);
  return p === project || p.startsWith(`${project}/`);
}

function refuse(reason) {
  process.stderr.write(`${reason}\n`);
  process.exit(2);
}

// --blind, for Loop B's failure-triager: on top of the rules below, it reads only its own
// checkout and the folders in LOOP_BLIND_ROOTS (';'-separated: the run's evidence and eShop's
// source without history), uses no git, and touches nothing naming the planted faults of a seeded
// run, so a seeded run's score means something (docs/loop-system.md, "Loop B").
if (process.argv.includes('--blind')) {
  const roots = (process.env.LOOP_BLIND_ROOTS ?? '').split(';').map(normalise).filter(Boolean);
  // Paths are resolved first (relative to the session's folder, `..` collapsed, links followed
  // where the path exists), so no path can start in an allowed folder and climb out of it.
  const base = call.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  // Windows paths (C:\x, and /c/x from Git Bash) are resolved as Windows paths on any OS, so the
  // tests' Windows paths hold on Linux CI too.
  const windows = /^[a-zA-Z]:[\\/]/.test(String(base));
  const resolved = (p) => {
    const full = (windows ? win32 : posix).resolve(base, String(p).replace(/^\/([a-zA-Z])\//, '$1:/'));
    try {
      return realpathSync(full);
    } catch {
      return full;
    }
  };
  const readable = (p) => {
    const r = resolved(p);
    const n = normalise(r);
    return inProject(r) || roots.some((root) => n === root || n.startsWith(`${root}/`));
  };
  const blindRefuse = (what) =>
    refuse(`${what} is not allowed for the triager: it works from the run's evidence (${process.env.LOOP_BLIND_ROOTS}) and its own checkout only, without git.`);
  const climbs = /(?:^|[\s'"=\\/])\.\.(?:[\\/]|$|[\s'"])/;
  const input = JSON.stringify(call.tool_input ?? {});
  if (/seeded[-_ ]?faults?|seed[-_ ]?faults?|\.github|check-seeded|test-tooling[\\/]+seeded/i.test(input)) blindRefuse('That path or pattern');
  const path = call.tool_input?.file_path ?? call.tool_input?.notebook_path ?? call.tool_input?.path;
  if (typeof path === 'string' && path && !readable(path)) blindRefuse(path);
  // A Glob pattern and a Grep glob are paths too: no `..`, and an absolute one must be readable up
  // to its first wildcard. (Grep's own `pattern` is a regex, where `..` is ordinary.)
  const globs = [call.tool_name === 'Glob' ? call.tool_input?.pattern : undefined, call.tool_input?.glob];
  for (const g of globs) {
    if (typeof g !== 'string' || !g) continue;
    if (climbs.test(g)) blindRefuse(g);
    const fixed = g.split(/[*?[{]/)[0] ?? '';
    if (/^(?:[a-zA-Z]:[\\/]|\/)/.test(fixed) && !readable(fixed || '/')) blindRefuse(g);
  }
  const shell = String(call.tool_input?.command ?? '');
  if (shell) {
    if (/(?:^|[;&|(\x60\n]\s*)git(?:\.exe)?\b/.test(shell)) blindRefuse('git');
    if (climbs.test(shell)) blindRefuse('A path with ..');
    // An absolute path in a command (C:\x, C:/x, /c/x) must be readable too.
    for (const [, abs] of shell.matchAll(/(?:^|[\s'"=])((?:[a-zA-Z]:[\\/]|\/[a-zA-Z]\/)[^\s'"]*)/g)) {
      if (!readable(abs)) blindRefuse(abs);
    }
  }
}

if (['Edit', 'Write', 'NotebookEdit'].includes(call.tool_name)) {
  const file = call.tool_input?.file_path ?? call.tool_input?.notebook_path ?? '';
  if (file && !inProject(file)) {
    refuse(`A loop agent writes only inside its own checkout (${process.env.CLAUDE_PROJECT_DIR}); ${file} is outside it.`);
  }
  process.exit(0);
}

const command = String(call.tool_input?.command ?? '');

// A command word starts the string or follows a separator: ; & | ( ` or a newline.
const start = String.raw`(?:^|[;&|(\x60\n]\s*)`;
// git, optionally with global options before the subcommand (git -C dir push).
const git = String.raw`git(?:\s+-{1,2}[\w-]+(?:[ =](?!push\b|remote\b)\S+)?)*\s+`;
const remote = [
  { pattern: new RegExp(`${start}${git}push\\b`), what: 'git push' },
  { pattern: new RegExp(`${start}${git}remote\\b`), what: 'git remote' },
  { pattern: new RegExp(`${start}gh(?:\\.exe)?\\b`), what: 'gh' },
];
const hit = remote.find(({ pattern }) => pattern.test(command));
if (hit) {
  refuse(
    `${hit.what} is not allowed in a loop session: the loop script pushes and opens pull requests. ` +
      'Commit your work and report; if you need something from the remote, say so in your answer.',
  );
}

const packageManager = new RegExp(`${start}(?:pnpm|npm|npx|yarn)(?:\\.cmd|\\.exe)?\\b`);
if (packageManager.test(command)) {
  const changesFolder = new RegExp(`${start}(?:cd|pushd)\\s|\\s(?:--dir|--prefix|--cwd|-C)[\\s=]`).test(command);
  if (changesFolder || (call.cwd && !inProject(call.cwd))) {
    refuse(
      `Run pnpm only in the run's own checkout (${process.env.CLAUDE_PROJECT_DIR}), as a command of its own, ` +
        'without cd, --dir or -C: anywhere else it would install packages there. Read other folders with absolute paths.',
    );
  }
}
