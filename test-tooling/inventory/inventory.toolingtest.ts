import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  checkServices, discoverControllers, discoverEndpoints, discoverScreens, mergeSupplement, readInventory, routeToScreenRoute,
} from './inventory';
import { makeTempDir, writeTempFile } from '../test-support';
import type { ModuleEntry } from '../types';

const MODULES: ModuleEntry[] = [
  { id: 'catalog', name: 'Catalog', prefix: 'CAT', screenSources: ['Catalog', 'Item'], endpointPrefixes: ['/api/catalog'] },
  { id: 'ordering', name: 'Ordering', prefix: 'ORD', screenSources: ['User/Orders.razor'], endpointPrefixes: ['/api/orders'] },
  { id: 'identity', name: 'Identity', prefix: 'IDN', screenSources: ['User/LogIn.razor'], endpointPrefixes: ['/Account'] },
];

function openApi(paths: Record<string, Record<string, unknown>>) {
  return { openapi: '3.0.1', info: { title: 't', version: '1' }, paths };
}

test('Inventory - Blazor route template converts to a screen route', () => {
  assert.equal(routeToScreenRoute('/item/{itemId:int}'), '/item/:itemId');
  assert.equal(routeToScreenRoute('/'), '/');
  assert.equal(routeToScreenRoute('/User/Orders'), '/user/orders');
});

test('Inventory - Screen discovery finds @page routes, including in files with a BOM', () => {
  const pages = makeTempDir();
  writeTempFile('Item/ItemPage.razor', '﻿@page "/item/{itemId:int}"\n<h1>x</h1>\n', pages);

  const { screens, problems } = discoverScreens(pages, MODULES);

  assert.deepEqual(problems, []);
  assert.equal(screens.length, 1);
  assert.equal(screens[0]?.id, 'webapp:/item/:itemId');
  assert.equal(screens[0]?.module, 'catalog');
  assert.equal(screens[0]?.name, 'ItemPage');
  assert.match(screens[0]?.source ?? '', /ItemPage\.razor:1$/);
});

test('Inventory - Screen discovery matches a single-file screen source', () => {
  const pages = makeTempDir();
  writeTempFile('User/Orders.razor', '@page "/user/orders"\n', pages);
  writeTempFile('User/LogIn.razor', '@page "/user/login"\n', pages);

  const { screens } = discoverScreens(pages, MODULES);

  assert.deepEqual(
    screens.map((s) => [s.id, s.module]),
    [['webapp:/user/login', 'identity'], ['webapp:/user/orders', 'ordering']],
  );
});

test('Inventory - Screen discovery reports a page no module claims', () => {
  const pages = makeTempDir();
  writeTempFile('Cart/CartPage.razor', '@page "/cart"\n', pages);

  const { screens, problems } = discoverScreens(pages, MODULES);

  assert.equal(screens.length, 0);
  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.level, 'error');
  assert.match(problems[0]?.message ?? '', /CartPage\.razor/);
});

test('Inventory - Endpoint discovery merges an endpoint present in two versions', () => {
  const dir = makeTempDir();
  const v1 = writeTempFile('v1.json', openApi({ '/api/catalog/items': { get: { operationId: 'list' } } }), dir);
  const v2 = writeTempFile('v2.json', openApi({ '/api/catalog/items': { get: {}, post: {} } }), dir);

  const { endpoints, problems } = discoverEndpoints([{ file: v1, version: '1.0' }, { file: v2, version: '2.0' }], MODULES);

  assert.deepEqual(problems, []);
  assert.deepEqual(endpoints.map((e) => [e.id, e.versions]), [
    ['GET /api/catalog/items', ['1.0', '2.0']],
    ['POST /api/catalog/items', ['2.0']],
  ]);
  assert.equal(endpoints[0]?.operationId, 'list');
});

test('Inventory - Endpoint discovery assigns endpoints by longest prefix and reports unassigned ones', () => {
  const modules: ModuleEntry[] = [
    ...MODULES,
    { id: 'pictures', name: 'Pictures', prefix: 'PIC', screenSources: [], endpointPrefixes: ['/api/catalog/items/{id}/pic'] },
  ];
  const doc = writeTempFile('v1.json', openApi({
    '/api/catalog/items/{id}/pic': { get: {} },
    '/api/catalog/items/{id}': { get: {} },
    '/api/basket': { get: {} },
  }));

  const { endpoints, problems } = discoverEndpoints([{ file: doc, version: '1.0' }], modules);

  assert.deepEqual(endpoints.map((e) => [e.id, e.module]), [
    ['GET /api/catalog/items/{id}', 'catalog'],
    ['GET /api/catalog/items/{id}/pic', 'pictures'],
  ]);
  assert.equal(problems.length, 1);
  assert.match(problems[0]?.message ?? '', /GET \/api\/basket/);
});

test('Inventory - Screens and endpoints are sorted by id', () => {
  const pages = makeTempDir();
  writeTempFile('Item/ItemPage.razor', '@page "/item/{itemId:int}"\n', pages);
  writeTempFile('Catalog/Catalog.razor', '@page "/"\n', pages);
  const doc = writeTempFile('v1.json', openApi({ '/api/orders': { post: {}, get: {} } }));

  const { screens } = discoverScreens(pages, MODULES);
  const { endpoints } = discoverEndpoints([{ file: doc, version: '1.0' }], MODULES);

  assert.deepEqual(screens.map((s) => s.id), ['webapp:/', 'webapp:/item/:itemId']);
  assert.deepEqual(endpoints.map((e) => e.id), ['GET /api/orders', 'POST /api/orders']);
});

test('Inventory - Supplement screens and endpoints are merged, and an unknown module is reported', () => {
  const supplement = writeTempFile('supplement.json', {
    about: 'x',
    screens: [{ app: 'identity', route: '/account/login', module: 'identity', name: 'Login', source: 'A.cs:39' }],
    endpoints: [
      { method: 'POST', path: '/Account/Login', module: 'identity', source: 'A.cs:59' },
      { method: 'GET', path: '/nowhere', module: 'nope', source: 'A.cs:1' },
    ],
  });

  const { inventory, problems } = mergeSupplement({ screens: [], endpoints: [] }, supplement, MODULES);

  assert.deepEqual(inventory.screens.map((s) => s.id), ['identity:/account/login']);
  assert.deepEqual(inventory.endpoints.map((e) => e.id), ['POST /Account/Login']);
  assert.equal(problems.length, 1);
  assert.match(problems[0]?.message ?? '', /nope/);
});

test('Inventory - A supplement screen keeps its note, and a note that is not text is reported', () => {
  const supplement = writeTempFile('supplement.json', {
    about: 'x',
    screens: [
      { app: 'webapp', route: '/#widget', module: 'identity', name: 'Widget', source: 'L.razor:9', note: 'Tested with AI off only.' },
      { app: 'webapp', route: '/#other', module: 'identity', name: 'Other', source: 'L.razor:10', note: 7 },
    ],
  });

  const { inventory, problems } = mergeSupplement({ screens: [], endpoints: [] }, supplement, MODULES);

  assert.deepEqual(inventory.screens.map((s) => [s.id, s.note]), [['webapp:/#widget', 'Tested with AI off only.']]);
  assert.equal(problems.length, 1);
  assert.match(problems[0]?.message ?? '', /webapp:\/#other: note must be text/);
});

const IDENTITY_MODULES: ModuleEntry[] = [
  { id: 'identity', name: 'Identity', prefix: 'IDN', screenSources: [], endpointPrefixes: ['/', '/Account', '/Grants', '/Home'] },
];

const ACCOUNT_CONTROLLER = `namespace X;
[SecurityHeaders]
[AllowAnonymous]
public class AccountController : Controller
{
    /// <summary>Shows the login page.</summary>
    [HttpGet]
    public async Task<IActionResult> Login(string returnUrl)
    {
        return View(vm);
    }

    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Login(LoginInputModel model)
    {
        return Redirect("~/");
    }

    [HttpGet]
    public IActionResult Challenge(string scheme)
    {
        return Challenge(props, scheme);
    }

    private IActionResult Helper() => View();
}
`;

test('Inventory - Controller discovery routes actions by the default route, with a screen for each GET that renders a view', () => {
  const project = makeTempDir();
  writeTempFile('Quickstart/Account/AccountController.cs', ACCOUNT_CONTROLLER, project);
  writeTempFile('Quickstart/Home/HomeController.cs',
    'public class HomeController : Controller\n{\n    public IActionResult Index()\n    {\n        return View();\n    }\n}\n', project);
  writeTempFile('Quickstart/Grants/GrantsController.cs',
    '[Authorize]\npublic class GrantsController : Controller\n{\n    [HttpGet]\n    public async Task<IActionResult> Index()\n    {\n        return View("Index", vm);\n    }\n    [HttpPost]\n    public async Task<IActionResult> Revoke(string clientId)\n    {\n        return RedirectToAction("Index");\n    }\n}\n', project);
  writeTempFile('bin/Debug/OldController.cs', 'public class OldController : Controller\n{\n    public IActionResult Index() => View();\n}\n', project);

  const { screens, endpoints, problems } = discoverControllers(project, 'identity', IDENTITY_MODULES, 'src/Identity.API/');

  assert.deepEqual(problems, []);
  assert.deepEqual(endpoints.map((e) => e.id), [
    'GET /', 'GET /Account/Challenge', 'GET /Account/Login', 'GET /Grants', 'POST /Account/Login', 'POST /Grants/Revoke',
  ]);
  assert.deepEqual(screens.map((s) => [s.id, s.name]), [
    ['identity:/', 'Home'], ['identity:/account/login', 'Login'], ['identity:/grants', 'Grants'],
  ]);
  assert.equal(endpoints.find((e) => e.id === 'POST /Account/Login')?.source, 'src/Identity.API/Quickstart/Account/AccountController.cs:15');
});

test('Inventory - Controller discovery reports a controller no module claims, and attribute routes', () => {
  const project = makeTempDir();
  writeTempFile('DeviceController.cs', 'public class DeviceController : Controller\n{\n    [HttpGet]\n    public IActionResult Index() => View();\n}\n', project);
  writeTempFile('ApiController.cs', 'public class ApiController : Controller\n{\n    [HttpGet("items")]\n    public IActionResult Items() => Ok();\n}\n', project);

  const { problems } = discoverControllers(project, 'identity', [], '');

  assert.ok(problems.some((p) => /GET \/Device belongs to no module/.test(p.message)), JSON.stringify(problems));
  assert.ok(problems.some((p) => /attribute routes are not supported/.test(p.message)), JSON.stringify(problems));
});

test('Inventory - Supplement marks items unreachable, and reports a mark whose item is gone', () => {
  const supplement = writeTempFile('supplement.json', {
    about: 'x',
    screens: [],
    endpoints: [],
    unreachable: [
      { id: 'GET /Consent', reason: 'No client asks for consent' },
      { id: 'GET /Gone', reason: 'Removed' },
      { id: 'GET /Account/Login' },
    ],
  });
  const endpoints = [
    { id: 'GET /Consent', method: 'GET', path: '/Consent', module: 'identity', versions: [], source: 'C.cs:1' },
    { id: 'GET /Account/Login', method: 'GET', path: '/Account/Login', module: 'identity', versions: [], source: 'A.cs:1' },
  ];

  const { inventory, problems } = mergeSupplement({ screens: [], endpoints }, supplement, MODULES);

  assert.equal(inventory.endpoints.find((e) => e.id === 'GET /Consent')?.unreachable, 'No client asks for consent');
  assert.equal(inventory.endpoints.find((e) => e.id === 'GET /Account/Login')?.unreachable, undefined);
  assert.deepEqual(problems.map((p) => p.message), [
    'unreachable GET /Gone is not in the inventory; remove the mark or fix its id',
    'unreachable GET /Account/Login needs id and reason',
  ]);
});

test('Inventory - services.json: a new eShop project is a warning, a gone or malformed entry an error', () => {
  const src = makeTempDir();
  for (const project of ['Catalog.API', 'Webhooks.API', 'NewService.API']) writeTempFile(`${project}/x.cs`, '', src);
  const services = writeTempFile('services.json', {
    about: 'x',
    services: [
      { project: 'Catalog.API', status: 'inventoried', how: 'OpenAPI' },
      { project: 'Webhooks.API', status: 'module-to-add', how: 'Partner notifications' },
      { project: 'Removed.API', status: 'no-surface', how: 'Gone' },
      { project: 'Bad.API', status: 'maybe', how: 'x' },
    ],
  });

  const problems = checkServices(src, services);

  assert.equal(problems.length, 3, problems.map((p) => p.message).join('\n'));
  assert.equal(problems[0]?.level, 'error');
  assert.match(problems[0]?.message ?? '', /Bad\.API.*needs project, status/);
  assert.equal(problems[1]?.level, 'warning', 'a new project mustn\'t hold up the rest of the inventory');
  assert.match(problems[1]?.message ?? '', /project NewService\.API the inventory doesn't account for/);
  assert.equal(problems[2]?.level, 'error');
  assert.match(problems[2]?.message ?? '', /Removed\.API is no longer in eShop's src/);
});

test('Inventory - Missing inventory file is a problem, not a crash', () => {
  const dir = makeTempDir();

  const { inventory, problems } = readInventory(join(dir, 'screens.json'), join(dir, 'endpoints.json'));

  assert.deepEqual(inventory, { screens: [], endpoints: [] });
  assert.equal(problems.length, 2);
  assert.match(problems[0]?.message ?? '', /inventory:generate/);
});
