/** What the summary header and Allure's variables say about a run: where, on what, with what. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { REPO_ROOT } from '../../config/paths';

export interface RunMetadata {
  title: string;
  startedAt: string;
  branch: string;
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

/** Playwright's version and the Chromium it drives, from the installed packages. */
export function toolVersions(): ToolVersions {
  const require = createRequire(path.join(REPO_ROOT, 'package.json'));
  const testPackage = require.resolve('@playwright/test/package.json');
  const playwrightPackage = createRequire(testPackage).resolve('playwright/package.json');
  // playwright-core sits beside playwright and doesn't export browsers.json, so it is read as a file.
  const browsersFile = path.join(path.dirname(playwrightPackage), '..', 'playwright-core', 'browsers.json');
  const version: unknown = JSON.parse(readFileSync(testPackage, 'utf8')).version;
  const browsers: unknown = JSON.parse(readFileSync(browsersFile, 'utf8')).browsers;
  const chromium = Array.isArray(browsers)
    ? browsers.find((b: unknown) => typeof b === 'object' && b !== null && 'name' in b && b.name === 'chromium')
    : undefined;
  const chromiumVersion = typeof chromium === 'object' && chromium !== null && 'browserVersion' in chromium ? chromium.browserVersion : undefined;
  return {
    playwright: typeof version === 'string' ? version : 'unknown',
    chromium: typeof chromiumVersion === 'string' ? chromiumVersion : 'unknown',
  };
}

export function collectMetadata(env: NodeJS.ProcessEnv, startedAt: string, versions: ToolVersions = toolVersions()): RunMetadata {
  const server = env.GITHUB_SERVER_URL ?? 'https://github.com';
  const runUrl = env.GITHUB_REPOSITORY && env.GITHUB_RUN_ID
    ? `${server}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : '';
  const branch = env.GITHUB_REF_NAME ?? 'local';
  return {
    title: `Regression on ${branch}`,
    startedAt,
    branch,
    eshopRef: env.ESHOP_REF ?? 'unknown',
    suiteCommit: env.GITHUB_SHA ?? 'local',
    runnerOs: [env.RUNNER_OS, env.ImageOS].filter(Boolean).join(' ') || process.platform,
    node: process.version,
    playwright: versions.playwright,
    chromium: versions.chromium,
    shards: Number(env.SHARDS ?? '1') || 1,
    runUrl,
  };
}
