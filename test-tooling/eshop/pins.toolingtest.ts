import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pinReport, readPins, type ForkState } from './pins';

const REF = 'f75cb1d7f56b6a65dbe0eb578a3e8317a542d6bd';
const SEEDED = '5736bb556deb8b8d313fc6259541bc69c8f0419b';
const OTHER = '8dbfab96caa9bf93a7d0473afa43c23c6ccc95b5';
const PINS = { eshopRef: REF, seededRef: SEEDED };
const IN_STEP: ForkState = { forkMain: REF, seededHead: SEEDED, mainAheadOfRef: 0, refUnderSeeded: true };

test('eShop pins - readPins reads both shas from the workflow', () => {
  assert.deepEqual(readPins(`env:\n  ESHOP_REPOSITORY: rrodriguez25/eShop\n  ESHOP_REF: ${REF}\n  ESHOP_SEEDED_REF: ${SEEDED}\n`), PINS);
});

test('eShop pins - readPins names the file and the variable when a sha is missing or short', () => {
  assert.throws(() => readPins(`  ESHOP_REF: ${REF}\n  ESHOP_SEEDED_REF: abc123\n`),
    /setup-eshop-tests\.yml: ESHOP_SEEDED_REF must be a 40-character commit/);
  assert.throws(() => readPins(`  ESHOP_SEEDED_REF: ${SEEDED}\n`), /setup-eshop-tests\.yml: ESHOP_REF must be a 40-character commit/);
});

test("eShop pins - On the fork's main with the seeded branch on it, every line passes", () => {
  const report = pinReport(PINS, IN_STEP);

  assert.equal(report.ok, true);
  assert.ok(report.lines.some((line) => line.includes("ESHOP_REF f75cb1d is the fork's main")), report.lines.join('\n'));
  assert.ok(report.lines.some((line) => line.includes('ESHOP_SEEDED_REF 5736bb5 is seeded-faults, on ESHOP_REF')), report.lines.join('\n'));
});

test("eShop pins - The fork's main ahead of ESHOP_REF fails and says to catch up", () => {
  const report = pinReport(PINS, { ...IN_STEP, forkMain: OTHER, mainAheadOfRef: 5 });

  assert.equal(report.ok, false);
  assert.match(report.lines.join('\n'), /the fork's main is 5 commits ahead: catch up first \(docs\/seeded-faults\.md, "When ESHOP_REF moves"\)/);
});

test('eShop pins - A seeded branch not on ESHOP_REF fails and says to rebase, even on main', () => {
  const report = pinReport(PINS, { ...IN_STEP, refUnderSeeded: false });

  assert.equal(report.ok, false);
  assert.match(report.lines.join('\n'), /rebase seeded-faults onto ESHOP_REF/);
});

test('eShop pins - ESHOP_SEEDED_REF other than the seeded-faults head fails and names both', () => {
  const report = pinReport(PINS, { ...IN_STEP, seededHead: OTHER });

  assert.equal(report.ok, false);
  assert.match(report.lines.join('\n'), /5736bb5.*8dbfab9/);
});

test('eShop pins - The script says what to set when ESHOP_SOURCE_DIR is not a git clone of the fork', () => {
  const empty = mkdtempSync(path.join(tmpdir(), 'pins-'));
  try {
    const script = path.join(__dirname, '..', '..', 'scripts', 'check-eshop-pins.ts');
    const run = spawnSync(process.execPath, ['--import', 'tsx', script], {
      encoding: 'utf8',
      env: { ...process.env, ESHOP_SOURCE_DIR: empty, BASE_URL: 'https://localhost:7298' },
    });

    assert.equal(run.status, 1);
    assert.match(run.stderr, /ESHOP_SOURCE_DIR .* is not a git clone/);
    assert.doesNotMatch(run.stderr, /\n\s+at /);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test('eShop pins - The script runs without BASE_URL, which it never uses', () => {
  const empty = mkdtempSync(path.join(tmpdir(), 'pins-'));
  try {
    const script = path.join(__dirname, '..', '..', 'scripts', 'check-eshop-pins.ts');
    const run = spawnSync(process.execPath, ['--import', 'tsx', script], {
      encoding: 'utf8',
      env: { ...process.env, ESHOP_SOURCE_DIR: empty, BASE_URL: '' },
    });

    assert.equal(run.status, 1);
    assert.match(run.stderr, /ESHOP_SOURCE_DIR .* is not a git clone/);
    assert.doesNotMatch(run.stderr, /BASE_URL/);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});
