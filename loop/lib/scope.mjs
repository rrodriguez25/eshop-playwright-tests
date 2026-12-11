// Checks what the miner changed in a Mine or Harvest run, before anything is pushed
// (docs/loop-system.md, "Mine"). Run in the run's worktree:
//
//   node scope.mjs mine|harvest <base-commit>
//
// Mine may change only test-tooling/scenarios/. Harvest may also change existing specs under
// tests/, and only by adding claims(): each changed spec, with every claims(...) argument and the
// `claims` import removed and whitespace ignored, must equal the spec at <base-commit>. A new file
// under tests/ (a mining probe left behind, say) isn't allowed either.
// Prints one line per problem and exits 1 when there is one.
import { execFileSync } from 'node:child_process';

const [mode, base] = process.argv.slice(2);
if ((mode !== 'mine' && mode !== 'harvest') || !base) {
  console.error('usage: scope.mjs mine|harvest <base-commit>');
  process.exit(2);
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// A spec's text with its claims removed and whitespace ignored, so only claims() changes compare equal.
function withoutClaims(text) {
  return text
    .replace(/,\s*claims\(\s*(\[[^\]]*\]|'[^']*'|"[^"]*")\s*,\s*('[^']*'|"[^"]*")\s*\)/g, '')
    .replace(/^(\s*import\s*(?:type\s*)?\{)([^}]*)(\}\s*from\s*['"][^'"]*fixtures\/test['"])/gm, (_, open, names, close) => {
      const kept = names.split(',').map((n) => n.trim()).filter((n) => n && n !== 'claims');
      return `${open}${kept.join(',')}${close}`;
    })
    .replace(/\s+/g, '')
    .replace(/,([)\]}])/g, '$1');
}

const problems = [];
const changes = git('diff', '--name-status', '--no-renames', `${base}..HEAD`)
  .split('\n')
  .filter(Boolean)
  .map((line) => line.split('\t'));

for (const [status, file] of changes) {
  if (file.startsWith('test-tooling/scenarios/')) continue;
  if (mode === 'mine') {
    problems.push(`${file}: Mine may change only test-tooling/scenarios/`);
    continue;
  }
  if (!file.startsWith('tests/')) {
    problems.push(`${file}: Harvest may change only test-tooling/scenarios/ and the claims() of existing specs`);
    continue;
  }
  if (status !== 'M') {
    problems.push(`${file}: Harvest may only edit existing specs, not add or delete one (status ${status})`);
    continue;
  }
  if (withoutClaims(git('show', `${base}:${file}`)) !== withoutClaims(git('show', `HEAD:${file}`))) {
    problems.push(`${file}: changed more than claims(); Harvest may only add claims() to existing tests`);
  }
}

for (const p of problems) console.log(p);
process.exit(problems.length ? 1 : 0);
