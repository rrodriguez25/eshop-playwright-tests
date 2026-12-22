// Allure 3 configuration, used by `allure generate` in Regression's report job (through
// `pnpm report:site`, scripts/build-report-site.ts). Paths and metadata come from the environment
// so one file serves every run. Rules: docs/reporting.md.
import { defineConfig } from 'allure';

const VARIABLE_PREFIX = 'ALLURE_VAR_';

/** Every ALLURE_VAR_<Name> variable becomes an Allure variable `<Name>`, `_` read as a space. */
const variables = Object.fromEntries(
  Object.entries(process.env)
    .filter(([key, value]) => key.startsWith(VARIABLE_PREFIX) && value)
    .map(([key, value]) => [key.slice(VARIABLE_PREFIX.length).replaceAll('_', ' '), value]),
);

export default defineConfig({
  name: process.env.ALLURE_REPORT_NAME ?? 'eShop regression',
  output: process.env.ALLURE_OUTPUT ?? './allure-report',
  ...(process.env.ALLURE_HISTORY_PATH ? { historyPath: process.env.ALLURE_HISTORY_PATH } : {}),
  plugins: {
    awesome: { options: { singleFile: false, reportLanguage: 'en', groupBy: ['module'] } },
  },
  variables,
  // Flaky is Allure's own flag, from a test's history of passing and failing, not a retry that
  // passed (a retry that passes is a regular pass). status-changes: flaky when the test's result
  // flipped more than once in its recent runs; a test with no history, or one that always passed
  // and fails now, isn't. Not retry-failure-rate: it calls a test flaky when over 10% of its
  // recent attempts failed, so every new failure counted as flaky and none as Not yet triaged
  // (seen in the seeded-faults run 50908395776: all 13 failures Flaky, with or without history).
  flakyDetection: { algorithm: 'status-changes' },
  // The same three categories as the summary page, first match wins. Known bug and module labels
  // are added to the results before generating (test-tooling/report/allure-results.ts).
  categories: [
    { name: 'Known bug', matchers: { labels: { knownBug: /.*/ } } },
    { name: 'Flaky', matchers: { flaky: true, statuses: ['failed', 'broken'] } },
    { name: 'Not yet triaged', matchers: { statuses: ['failed', 'broken'] } },
  ],
  // No qualityGate: merge readiness and regression health are computed by
  // test-tooling/report/verdict.ts. Allure's gate would fail the report job, and it can't see
  // known bugs.
});
