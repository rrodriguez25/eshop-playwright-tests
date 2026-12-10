// PreToolUse hook for loop sessions (docs/loop-system.md, "Safety"). It refuses:
// - any shell command that reaches a remote (git push, git remote, gh): the loop's scripts push
//   and open pull requests, its agents never do;
// - a package manager (pnpm, npm, npx, yarn) run anywhere but the run's own checkout: in another
//   folder, such as eShop's clone, it would install packages there;
// - a file edit outside the run's own checkout, such as in eShop's clone, which is read-only.
// Claude Code sends the tool call as JSON on stdin, with the session's folder in `cwd`, and sets
// CLAUDE_PROJECT_DIR to the checkout. Exit code 2 refuses the call, with stderr as the reason
// the agent sees.
import { readFileSync } from 'node:fs';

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
