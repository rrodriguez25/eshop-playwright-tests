// Checks the writer's fix and nit prompts carry the rerun note a resume fills in. Run with
// `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const json = fileURLToPath(new URL('./lib/json.mjs', import.meta.url));
const prompts = fileURLToPath(new URL('./prompts/', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'loop-prompts-'));

const values = {
  'write-writer-fix.md': ['round=1', 'max_rounds=3', 'review_summary=Fine.', 'findings=None.', 'notes='],
  'write-writer-nits.md': ['findings=None.', 'repeat_each=2', 'notes='],
};
function render(name, rerun) {
  const out = join(dir, name);
  const args = [json, 'render', join(prompts, name), out, ...values[name]];
  if (rerun !== undefined) args.push(`rerun=${rerun}`);
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  return { code: r.status, err: r.stderr, text: r.status === 0 ? readFileSync(out, 'utf8') : '' };
}

for (const name of Object.keys(values)) {
  test(`${name}: a resume's rerun note is in the prompt`, () => {
    const r = render(name, 'Your previous attempt at this round was cut off and undone.');

    assert.equal(r.code, 0, r.err);
    assert.match(r.text, /Your previous attempt at this round was cut off and undone\./);
  });

  test(`${name}: needs a rerun value, empty on a normal run`, () => {
    assert.notEqual(render(name).code, 0);
    assert.doesNotMatch(render(name, '').text, /\{\{/);
  });
}

// The triager works blind (docs/loop-system.md, "Loop B"): its prompt gets the evidence folder and
// the failures only, never the requester's notes, and never names what a run might have planted.
test('triage-triager.md renders from the evidence and failures alone, and never says seed', () => {
  const template = join(prompts, 'triage-triager.md');
  const out = join(dir, 'triage-triager.md');

  const r = spawnSync(process.execPath, [json, 'render', template, out, 'evidence=C:\\runs\\r1\\evidence', 'failures=## A › B - fails'], { encoding: 'utf8' });

  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(readFileSync(template, 'utf8'), /seed/i);
  assert.match(readFileSync(out, 'utf8'), /## A › B - fails/);
});

// The writer and reviewer aren't blind: on a seeded run they're told so, so they neither edit the
// key nor ask for its changes (the triager's prompt has no such placeholder: tested above).
const triageValues = {
  'triage-writer.md': ['findings=None.', 'notes='],
  'triage-reviewer.md': ['base=abc', 'head=def', 'findings=None.', 'batch=None.', 'repeat_each=2', 'notes='],
};
for (const [name, base] of Object.entries(triageValues)) {
  test(`${name}: carries the seeded-run note the script fills, empty on a real run`, () => {
    const renderWith = (extra) => {
      const out = join(dir, name);
      const r = spawnSync(process.execPath, [json, 'render', join(prompts, name), out, ...base, ...extra], { encoding: 'utf8' });
      return { code: r.status, text: r.status === 0 ? readFileSync(out, 'utf8') : '' };
    };

    assert.notEqual(renderWith([]).code, 0, 'renders without a seeded value');
    assert.match(renderWith(['seeded=This run is seeded.']).text, /This run is seeded\./);
    assert.doesNotMatch(renderWith(['seeded=']).text, /\{\{/);
  });
}

// A refused chain of commands once read as "Bash is refused" and stopped a review (the first
// published Loop B run): each loop agent learns a refusal covers that one call.
for (const agent of ['test-writer', 'test-reviewer', 'scenario-miner', 'failure-triager']) {
  test(`${agent}: says a refusal covers that one call, and to run commands one at a time`, () => {
    const text = readFileSync(fileURLToPath(new URL(`../.claude/agents/${agent}.md`, import.meta.url)), 'utf8');

    assert.match(text, /refusal covers that one call/);
    assert.match(text, /one command at a time/);
  });
}

test("the triager's agent and skill never say seed", () => {
  for (const file of ['../.claude/agents/failure-triager.md', '../.claude/skills/failure-triage/SKILL.md']) {
    assert.doesNotMatch(readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8'), /seed/i, file);
  }
});

// A bug Loop B's writer logs is found by triage, whether it copies the triage's command or writes
// its own from the test-writer skill (the Bugs page counts what found each bug).
test('triage-writer.md and the test-writer skill log a Loop B bug with --found triage', () => {
  for (const file of ['prompts/triage-writer.md', '../.claude/skills/test-writer/SKILL.md']) {
    assert.match(readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8'), /--found triage/, file);
  }
});

// The issue fixer is a session skill (no loop yet); its gates are what a baseline run without it
// skipped (docs/ai-workflow.md). Each phrase is one gate the skill must name.
test('The issue-fixer skill names its gates', () => {
  const skill = readFileSync(fileURLToPath(new URL('../.claude/skills/issue-fixer/SKILL.md', import.meta.url)), 'utf8');
  for (const phrase of ['pnpm eshop:pins', "knownBug('", 'every wrapper', 'looks-fixed', '--repeat-each',
    'pnpm bugs:fix', '--by issue-fixer', '--force-with-lease', 'seeded-faults', 'seed_faults=true', 'gh workflow run scoped-tests.yml --ref fix/<bug id>', 'Never merge',
    'git status --short', 'git merge origin/main', '--ff-only']) {
    assert.ok(skill.includes(phrase), `issue-fixer skill should say ${phrase}`);
  }
  assert.match(skill, /^description: Use when /m);
  // A fix is proven by its module's tests, not the whole suite: sitting 1 never starts a plain Regression.
  assert.ok(!skill.includes('gh workflow run regression.yml --ref fix/<bug id>`'), 'issue-fixer skill should not start a whole-suite Regression in sitting 1');
  // The suite PR catches up with main by a merge: the only force-push stays the one to seeded-faults.
  assert.ok(!/push --force(?!-with-lease=seeded-faults)/.test(skill), 'issue-fixer skill should force-push only seeded-faults');
});
