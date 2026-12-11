// Checks inventory.mjs: what a regenerated inventory changed. Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./inventory.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'loop-inventory-'));

function run(...args) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr };
}
function inventory(name, items) {
  const file = join(dir, name);
  writeFileSync(file, JSON.stringify({ about: 'test', items }));
  return file;
}

test('diff: lists new, moved and removed items', () => {
  const before = inventory('a.json', [
    { id: 'webapp:/cart', module: 'basket' },
    { id: 'webapp:/user/orders', module: 'ordering' },
    { id: 'webapp:/old', module: 'catalog' },
  ]);
  const after = inventory('b.json', [
    { id: 'webapp:/cart', module: 'basket' },
    { id: 'webapp:/user/orders', module: 'identity' },
    { id: 'webapp:/user/profile', module: 'identity' },
  ]);

  assert.equal(run('diff', 'screen', before, after).out, [
    '- screen `webapp:/user/orders` moved from ordering to identity',
    '- New screen `webapp:/user/profile` (identity)',
    '- Removed screen `webapp:/old` (was catalog)',
  ].join('\n'));
});

test('diff: the same items print nothing, and a missing old file counts as empty', () => {
  const same = inventory('c.json', [{ id: 'GET /api/orders', module: 'ordering' }]);

  assert.equal(run('diff', 'endpoint', same, same).out, '');
  assert.equal(run('diff', 'endpoint', join(dir, 'none.json'), same).out, '- New endpoint `GET /api/orders` (ordering)');
});

test('diff: a kind other than screen or endpoint is a usage error', () => {
  assert.equal(run('diff', 'page', 'x', 'y').code, 2);
});
