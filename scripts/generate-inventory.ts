// Builds test-tooling/inventory/screens.json and endpoints.json from eShop's source.
// Usage: pnpm inventory:generate (needs ESHOP_SOURCE_DIR in .env; eShop need not be running).
// Run it after pnpm generate:api-types, or whenever eShop's pages change.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { env } from '../config/env';
import {
  checkServices, discoverControllers, discoverEndpoints, discoverScreens, mergeSupplement, writeInventory,
} from '../test-tooling/inventory/inventory';
import { readModules } from '../test-tooling/modules';
import {
  CONTROLLER_PROJECTS, ENDPOINTS_FILE, ESHOP_PROJECTS_DIR, MODULES_FILE, OPENAPI_DOCUMENTS, SCREENS_FILE, SERVICES_FILE,
  SUPPLEMENT_FILE, WEBAPP_PAGES_DIR, repoRelative,
} from '../test-tooling/paths';
import { printProblems } from '../test-tooling/print';

const slashes = (p: string) => p.replace(/\\/g, '/');

const { modules, problems: moduleProblems } = readModules(MODULES_FILE);
const pagesDir = path.join(env.eshopSourceDir, WEBAPP_PAGES_DIR);
if (!existsSync(pagesDir)) {
  console.error(`ERROR  ${pagesDir} does not exist. Set ESHOP_SOURCE_DIR in .env to your eShop clone.`);
  process.exit(1);
}

const serviceProblems = checkServices(path.join(env.eshopSourceDir, ESHOP_PROJECTS_DIR), SERVICES_FILE);
const { screens, problems: screenProblems } = discoverScreens(pagesDir, modules, `${slashes(WEBAPP_PAGES_DIR)}/`);
const { endpoints, problems: endpointProblems } = discoverEndpoints(OPENAPI_DOCUMENTS, modules);
const controllerProblems = [];
for (const project of CONTROLLER_PROJECTS) {
  const found = discoverControllers(path.join(env.eshopSourceDir, project.dir), project.app, modules, `${slashes(project.dir)}/`);
  screens.push(...found.screens);
  endpoints.push(...found.endpoints);
  controllerProblems.push(...found.problems);
}
const { inventory, problems: supplementProblems } = mergeSupplement({ screens, endpoints }, SUPPLEMENT_FILE, modules);

const problems = [
  ...moduleProblems, ...serviceProblems, ...screenProblems, ...endpointProblems, ...controllerProblems, ...supplementProblems,
];
printProblems(problems);
if (problems.some((p) => p.level === 'error')) {
  console.error('Inventory not written.');
  process.exit(1);
}

writeInventory(inventory, SCREENS_FILE, ENDPOINTS_FILE);
const unreachable = [...inventory.screens, ...inventory.endpoints].filter((i) => i.unreachable).length;
console.log(`${inventory.screens.length} screens -> ${repoRelative(SCREENS_FILE)}`);
console.log(`${inventory.endpoints.length} endpoints -> ${repoRelative(ENDPOINTS_FILE)}`);
console.log(`${unreachable} marked unreachable in eShop as set up (supplement.json)`);
