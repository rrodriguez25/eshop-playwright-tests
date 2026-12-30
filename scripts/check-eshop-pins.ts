// Checks the suite's eShop pins against the fork clone: ESHOP_REF is the fork's main, and
// ESHOP_SEEDED_REF is seeded-faults, sitting on ESHOP_REF. Fetches origin first; changes nothing.
// The issue fixer runs it before a fix and after moving the pins; a catch-up ends with it passing.
// Usage: pnpm eshop:pins (needs ESHOP_SOURCE_DIR in .env).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { env } from '../config/env';
import { REPO_ROOT } from '../config/paths';
import { pinReport, readPins } from '../test-tooling/eshop/pins';

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

async function main(): Promise<void> {
  const pins = readPins(readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'setup-eshop-tests.yml'), 'utf8'));
  const dir = env.eshopSourceDir;
  const git = (...args: string[]): string => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    git('rev-parse', '--git-dir');
  } catch {
    throw new Error(`ESHOP_SOURCE_DIR ${dir} is not a git clone of the fork: set it in .env to the fork's clone`);
  }
  git('fetch', '-q', 'origin', 'main', 'seeded-faults');
  const isAncestor = (() => {
    try {
      git('merge-base', '--is-ancestor', pins.eshopRef, pins.seededRef);
      return true;
    } catch {
      return false;
    }
  })();
  const report = pinReport(pins, {
    forkMain: git('rev-parse', 'origin/main'),
    seededHead: git('rev-parse', 'origin/seeded-faults'),
    mainAheadOfRef: Number(git('rev-list', '--count', `${pins.eshopRef}..origin/main`)),
    refUnderSeeded: isAncestor,
  });
  for (const line of report.lines) console.log(line);
  process.exit(report.ok ? 0 : 1);
}
