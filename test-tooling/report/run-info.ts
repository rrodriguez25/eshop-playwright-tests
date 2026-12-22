/**
 * What a Regression run tested, written by the report job to `test-results/run.json` in the run's
 * `playwright-report` artifact. Loop B reads it to know which eShop commit and suite commit a
 * failure came from (docs/loop-system.md, Loop B). Rules: docs/reporting.md.
 */

export interface RunInfo {
  runId: string;
  eshopRepository: string;
  eshopCommit: string;
  seeded: boolean;
  suiteCommit: string;
  suiteBranch: string;
}

export function runInfo(env: Record<string, string | undefined>): RunInfo {
  const seeded = env.SEEDED_FAULTS === 'true';
  return {
    runId: env.GITHUB_RUN_ID || 'local',
    eshopRepository: env.ESHOP_REPOSITORY || 'dotnet/eShop',
    // A seeded-faults run tests the seeded branch's commit, not ESHOP_REF (docs/seeded-faults.md).
    eshopCommit: (seeded ? env.ESHOP_SEEDED_REF : env.ESHOP_REF) || 'unknown',
    seeded,
    suiteCommit: env.GITHUB_SHA || 'local',
    // On a pull request GITHUB_REF_NAME is <number>/merge; GITHUB_HEAD_REF is its branch.
    suiteBranch: env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME || 'local',
  };
}
