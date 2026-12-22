// Checks loop/loop-b.sh refuses what it can't triage before it takes the lock or makes a run
// record: a Claude session, a missing run id, a run still going, a run that isn't Regression,
// one from before run.json, and one with nothing to triage. A fake `gh` first on PATH plays the
// run. Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./loop-b.sh', import.meta.url));
// On Windows, `bash` on PATH may be WSL's; the loop runs on Git Bash.
const bash = process.env.CLAUDE_CODE_GIT_BASH_PATH
  || (process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash');

const root = mkdtempSync(join(tmpdir(), 'loop-b-'));
const bin = join(root, 'bin');
mkdirSync(bin);
// The fake gh: `run view` prints the run, `run download` writes the artifacts FAKE_* ask for,
// `api` prints nothing.
writeFileSync(join(bin, 'gh'), `#!/usr/bin/env bash
case "$1 $2" in
  "run view")
    printf '{"status":"%s","conclusion":"failure","workflowName":"%s","headSha":"abc","url":"https://example/run/1"}\\n' "$FAKE_STATUS" "$FAKE_WORKFLOW" ;;
  "run download")
    dir=""; name=""
    while (( $# )); do case $1 in -D) dir=$2; shift 2 ;; -n) name=$2; shift 2 ;; *) shift ;; esac; done
    if [[ $name == playwright-report ]]; then
      mkdir -p "$dir/playwright-report" "$dir/test-results"
      echo '<html></html>' > "$dir/playwright-report/index.html"
      printf '%s' "$FAKE_RESULTS" > "$dir/test-results/run-results.json"
      if [[ $FAKE_RUN_JSON == yes ]]; then echo '{"runId":"1","eshopRepository":"x/eShop","eshopCommit":"e1","seeded":false,"suiteCommit":"s1","suiteBranch":"main"}' > "$dir/test-results/run.json"; fi
    else
      mkdir -p "$dir/eshop-log-1"
    fi ;;
  *) ;;
esac
`);
chmodSync(join(bin, 'gh'), 0o755);

const FAILED = JSON.stringify({ tests: [{ title: 'A › B - fails', file: 'tests/ui/a.ui.spec.ts', line: 1, outcome: 'unexpected', status: 'failed' }] });
const ONLY_KNOWN = JSON.stringify({ tests: [{ title: 'A › B - known', file: 'tests/ui/a.ui.spec.ts', line: 1, outcome: 'expected', status: 'failed' }] });

function loopB(args, fake = {}, claudeCode) {
  const runsDir = mkdtempSync(join(root, 'runs-'));
  const env = {
    ...process.env,
    PATH: `${bin}${delimiter}${process.env.PATH}`,
    LOOP_RUNS_DIR: runsDir,
    FAKE_STATUS: 'completed', FAKE_WORKFLOW: 'Regression', FAKE_RUN_JSON: 'yes', FAKE_RESULTS: FAILED,
    ...fake,
  };
  delete env.CLAUDECODE;
  if (claudeCode) env.CLAUDECODE = claudeCode;
  const r = spawnSync(bash, [script, ...args], { encoding: 'utf8', env });
  return { code: r.status, out: `${r.stdout}${r.stderr}`, records: readdirSync(runsDir) };
}

test('the key is piped to the score from the suite commit, never written into the run record', () => {
  const source = readFileSync(fileURLToPath(new URL('./loop-b.sh', import.meta.url)), 'utf8');

  assert.doesNotMatch(source, /key\.json/);
  assert.match(source, /git show "\$SUITE_COMMIT:data\/seeded-faults\.json"[^|\n]*\|\s*node "\$LOOP_LIB\/score\.mjs" -/);
});

test('refuses to start when CLAUDECODE is set', () => {
  const r = loopB(['--run', '1'], {}, '1');

  assert.equal(r.code, 2);
  assert.match(r.out, /refusing to start from a Claude session/);
});

test('--run is required', () => {
  const r = loopB([]);

  assert.equal(r.code, 2);
  assert.match(r.out, /Usage:/);
});

test('--run takes a run id of digits', () => {
  const r = loopB(['--run', 'abc']);

  assert.equal(r.code, 2);
});

test('refuses a run that is still going, before any run record', () => {
  const r = loopB(['--run', '1'], { FAKE_STATUS: 'in_progress' });

  assert.equal(r.code, 1);
  assert.match(r.out, /still running/);
  assert.deepEqual(r.records, []);
});

test("refuses a run that isn't Regression", () => {
  const r = loopB(['--run', '1'], { FAKE_WORKFLOW: 'Scoped tests' });

  assert.equal(r.code, 1);
  assert.match(r.out, /not a Regression run/);
  assert.deepEqual(r.records, []);
});

test('refuses a run from before run.json', () => {
  const r = loopB(['--run', '1'], { FAKE_RUN_JSON: 'no' });

  assert.equal(r.code, 1);
  assert.match(r.out, /predates run\.json/);
  assert.deepEqual(r.records, []);
});

test('a run refused by the lock removes its own run folder and says another run is in progress', (t) => {
  // loop-b.sh keeps its lock in the checkout's .loop/, so the test uses it only when nobody holds it.
  const lock = fileURLToPath(new URL('../.loop/run.lock', import.meta.url));
  if (existsSync(lock)) return t.skip('a loop run holds the lock');
  // A live process of bash's own to name as the lock's owner (kill -0 must find it).
  const holder = spawnSync(bash, ['-c', 'sleep 120 > /dev/null 2>&1 & echo $!'], { encoding: 'utf8' });
  const pid = holder.stdout.trim();
  mkdirSync(lock, { recursive: true });
  writeFileSync(join(lock, 'owner'), `${pid} other-run\n`);
  try {
    const r = loopB(['--run', '1']);

    assert.equal(r.code, 1);
    assert.match(r.out, /Another loop run is in progress/);
    assert.deepEqual(r.records, []);
  } finally {
    rmSync(lock, { recursive: true, force: true });
    spawnSync(bash, ['-c', `kill ${pid}`]);
  }
});

test('a run whose only failures are known bugs has nothing to triage', () => {
  const r = loopB(['--run', '1'], { FAKE_RESULTS: ONLY_KNOWN });

  assert.equal(r.code, 0);
  assert.match(r.out, /Nothing to triage/);
  assert.deepEqual(r.records, []);
});
