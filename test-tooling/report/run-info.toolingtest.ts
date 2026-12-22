import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInfo } from './run-info';

const base = { GITHUB_RUN_ID: '42', GITHUB_SHA: 'suite123', GITHUB_REF_NAME: 'main', ESHOP_REPOSITORY: 'rrodriguez25/eShop', ESHOP_REF: 'aaa', ESHOP_SEEDED_REF: 'bbb' };

test('Run info - A seeded run names the seeded eShop commit', () => {
  const info = runInfo({ ...base, SEEDED_FAULTS: 'true' });

  assert.equal(info.eshopCommit, 'bbb');
  assert.equal(info.seeded, true);
});

test('Run info - Any other run names ESHOP_REF', () => {
  const info = runInfo({ ...base, SEEDED_FAULTS: 'false' });

  assert.deepEqual(info, { runId: '42', eshopRepository: 'rrodriguez25/eShop', eshopCommit: 'aaa', seeded: false, suiteCommit: 'suite123', suiteBranch: 'main' });
});

test('Run info - A pull request names its head branch', () => {
  const info = runInfo({ ...base, GITHUB_HEAD_REF: 'feat/x', GITHUB_REF_NAME: '12/merge' });

  assert.equal(info.suiteBranch, 'feat/x');
});

test('Run info - Outside CI every value says so', () => {
  assert.deepEqual(runInfo({}), { runId: 'local', eshopRepository: 'dotnet/eShop', eshopCommit: 'unknown', seeded: false, suiteCommit: 'local', suiteBranch: 'local' });
});
