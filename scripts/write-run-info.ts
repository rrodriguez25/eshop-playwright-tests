// Writes test-results/run.json: what this CI run tested (test-tooling/report/run-info.ts). Run by
// the report job of .github/workflows/setup-eshop-tests.yml; Loop B reads the file.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../config/paths';
import { runInfo } from '../test-tooling/report/run-info';

const dir = path.join(REPO_ROOT, 'test-results');
mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'run.json');
writeFileSync(file, `${JSON.stringify(runInfo(process.env), null, 2)}\n`);
console.log(`Wrote ${path.relative(REPO_ROOT, file)}`);
