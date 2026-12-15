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
