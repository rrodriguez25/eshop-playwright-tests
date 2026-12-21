/** What the summary header and Allure's variables say about a run: where, on what, with what. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { REPO_ROOT } from '../../config/paths';
import { isRecord } from '../json';

export interface RunMetadata {
  title: string;
  /** Where the tested eShop runs: Local (started in the runner), or a named QA, Release or Production environment. */
  environment: string;
  startedAt: string;
  branch: string;
  /** The GitHub repository of the tested eShop, `owner/name`: our fork in CI. */
  eshopRepository: string;
  eshopRef: string;
  suiteCommit: string;
  runnerOs: string;
  node: string;
  playwright: string;
  chromium: string;
  shards: number;
  runUrl: string;
}

export interface ToolVersions {
  playwright: string;
  chromium: string;
}

function readJsonFile(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

function resolveFrom(base: string, request: string): string | undefined {
  try {
    return createRequire(base).resolve(request);
  } catch {
    return undefined;
  }
}

/**
 * Playwright's version and the Chromium it drives, from the installed packages; 'unknown' for
 * whatever can't be found, since a header line is never worth failing the report over.
 */
export function toolVersions(root: string = REPO_ROOT): ToolVersions {
  const testPackage = resolveFrom(path.join(root, 'package.json'), '@playwright/test/package.json');
  const playwrightPackage = testPackage === undefined ? undefined : resolveFrom(testPackage, 'playwright/package.json');
  // playwright-core sits beside playwright and doesn't export browsers.json, so it is read as a file.
  const testJson = testPackage === undefined ? undefined : readJsonFile(testPackage);
  const browsersJson = playwrightPackage === undefined
    ? undefined
    : readJsonFile(path.join(path.dirname(playwrightPackage), '..', 'playwright-core', 'browsers.json'));
  const version = isRecord(testJson) ? testJson.version : undefined;
  const browsers = isRecord(browsersJson) ? browsersJson.browsers : undefined;
  const chromium = Array.isArray(browsers) ? browsers.find((b) => isRecord(b) && b.name === 'chromium') : undefined;
  const chromiumVersion = isRecord(chromium) ? chromium.browserVersion : undefined;
  return {
    playwright: typeof version === 'string' ? version : 'unknown',
    chromium: typeof chromiumVersion === 'string' ? chromiumVersion : 'unknown',
  };
}

export function collectMetadata(env: NodeJS.ProcessEnv, startedAt: string, versions: ToolVersions = toolVersions()): RunMetadata {
  const server = env.GITHUB_SERVER_URL ?? 'https://github.com';
  const runUrl = env.GITHUB_REPOSITORY && env.GITHUB_RUN_ID
    ? `${server}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : '';
  // On a pull request GITHUB_REF_NAME is <number>/merge; GITHUB_HEAD_REF is its branch.
  const branch = env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME || 'local';
  return {
    title: `${env.SCOPED === 'true' ? 'Scoped tests' : env.SEEDED_FAULTS === 'true' ? 'Regression with seeded faults' : 'Regression'} on ${branch}`,
    startedAt,
    branch,
    eshopRepository: env.ESHOP_REPOSITORY || 'dotnet/eShop',
    // A seeded-faults run tests the seeded branch's commit, not ESHOP_REF (docs/seeded-faults.md).
    eshopRef: (env.SEEDED_FAULTS === 'true' ? env.ESHOP_SEEDED_REF : env.ESHOP_REF) ?? 'unknown',
    environment: env.TEST_ENVIRONMENT || 'Local',
    suiteCommit: env.GITHUB_SHA ?? 'local',
    runnerOs: [env.RUNNER_OS, env.ImageOS].filter(Boolean).join(' ') || process.platform,
    node: process.version,
    playwright: versions.playwright,
    chromium: versions.chromium,
    shards: Number(env.SHARDS ?? '1') || 1,
    runUrl,
  };
}
