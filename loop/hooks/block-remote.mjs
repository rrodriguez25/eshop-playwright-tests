// PreToolUse hook for loop sessions: refuses any shell command that reaches a remote (git push,
// git remote, gh). The loop's scripts push and open pull requests; its agents never do.
// Claude Code sends the tool call as JSON on stdin; exit code 2 refuses it, with stderr as the
// reason the agent sees.
import { readFileSync } from 'node:fs';

const call = JSON.parse(readFileSync(0, 'utf8'));
const command = String(call.tool_input?.command ?? '');

// A command word starts the string or follows a separator: ; & | ( ` or a newline.
const start = String.raw`(?:^|[;&|(\x60\n]\s*)`;
// git, optionally with global options before the subcommand (git -C dir push).
const git = String.raw`git(?:\s+-{1,2}[\w-]+(?:[ =](?!push\b|remote\b)\S+)?)*\s+`;
const blocked = [
  { pattern: new RegExp(`${start}${git}push\\b`), what: 'git push' },
  { pattern: new RegExp(`${start}${git}remote\\b`), what: 'git remote' },
  { pattern: new RegExp(`${start}gh(?:\\.exe)?\\b`), what: 'gh' },
];

const hit = blocked.find(({ pattern }) => pattern.test(command));
if (hit) {
  process.stderr.write(
    `${hit.what} is not allowed in a loop session: the loop script pushes and opens pull requests. ` +
      'Commit your work and report; if you need something from the remote, say so in your answer.\n',
  );
  process.exit(2);
}
