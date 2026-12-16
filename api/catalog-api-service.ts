import type { APIRequestContext, APIResponse } from '@playwright/test';
import { ContractValidator, type OpenApiDocument, type Operation } from './contract';
import type { components } from './generated/catalog';
import catalogV1 from './generated/catalog.v1.openapi.json';
import catalogV2 from './generated/catalog.v2.openapi.json';

export type CatalogItem = components['schemas']['CatalogItem'];
export type CatalogType = components['schemas']['CatalogType'];
export type CatalogBrand = components['schemas']['CatalogBrand'];
export type PaginatedCatalogItems = components['schemas']['PaginatedItemsOfCatalogItem'];
export type CatalogFacets = components['schemas']['CatalogFacets'];

/** The types and brands the filter counts are evaluated within. */
export interface FacetParams {
  type?: number[];
  brand?: number[];
}

export interface NewCatalogItem {
  name: string;
  description: string;
  price: number;
  catalogTypeId: number;
  catalogBrandId: number;
  availableStock: number;
  restockThreshold: number;
  maxStockThreshold: number;
  pictureFileName?: string;
}

export interface GetItemsParams {
  pageIndex?: number;
  pageSize?: number;
  name?: string;
  type?: number[];
  brand?: number[];
}

export interface PageParams {
  pageIndex?: number;
  pageSize?: number;
}

type ApiVersion = '1.0' | '2.0';

/** What an update was answered with, for tests that check a refusal. */
interface UpdateOutcome {
  status: number;
  detail?: string;
}

/** What a call naming an API version was answered with, for tests that check a refusal. */
interface VersionOutcome {
  status: number;
  title?: string;
}

/** What a picture request was answered with: a refusal's status, or a picture's type and bytes. */
export interface PictureOutcome {
  status: number;
  contentType?: string;
  body: Buffer;
}

/** Endpoints of version 1.0 that a test calls naming another API version, or none. */
export type VersionedEndpoint = 'item list' | 'lookup by name' | 'lookup by type and brand' | 'lookup by brand' | 'relevance search in the address';

/**
 * Each endpoint's operation in the version 1.0 document, and an address that reaches it. The values
 * in the address are any valid ones: a version refusal comes before they are read.
 */
const VERSIONED_ENDPOINTS: Record<VersionedEndpoint, { operation: string; path: string }> = {
  'item list': { operation: '/api/catalog/items', path: '/api/catalog/items' },
  'lookup by name': { operation: '/api/catalog/items/by/{name}', path: '/api/catalog/items/by/Lantern' },
  'lookup by type and brand': { operation: '/api/catalog/items/type/{typeId}/brand/{brandId}', path: '/api/catalog/items/type/1/brand/1' },
  'lookup by brand': { operation: '/api/catalog/items/type/all/brand/{brandId}', path: '/api/catalog/items/type/all/brand/1' },
  'relevance search in the address': { operation: '/api/catalog/items/withsemanticrelevance/{text}', path: '/api/catalog/items/withsemanticrelevance/Lantern' },
};

/** Every response is validated against the OpenAPI document of the API version it called. */
const contracts: Record<ApiVersion, ContractValidator> = {
  '1.0': new ContractValidator('catalog-v1', catalogV1 as unknown as OpenApiDocument),
  '2.0': new ContractValidator('catalog-v2', catalogV2 as unknown as OpenApiDocument),
};

export class CatalogApiService {
  constructor(
    private readonly request: APIRequestContext,
    private readonly baseUrl: string,
  ) {}

  async getItems(params: GetItemsParams = {}): Promise<PaginatedCatalogItems> {
    const response = await this.requestItems(params);
    expectOk(response, 'GET /api/catalog/items');
    return response.json() as Promise<PaginatedCatalogItems>;
  }

  /**
   * Version 1.0 item list, with the filters sent as query values as version 2.0 takes them.
   * Version 1.0 documents only the page parameters.
   */
  async getItemsV1(params: GetItemsParams = {}): Promise<PaginatedCatalogItems> {
    const response = await this.send('1.0', { method: 'get', path: '/api/catalog/items' },
      () => this.request.get(`${this.baseUrl}/api/catalog/items?${itemsQuery('1.0', params).toString()}`));
    expectOk(response, 'GET /api/catalog/items');
    return response.json() as Promise<PaginatedCatalogItems>;
  }

  /**
   * Status and problem title of a call to `endpoint` naming API `version`, or no version when it
   * is left out. The response is checked against the version 1.0 document: it has every one of
   * these endpoints and documents their 400, while the version asked for has no document of its own.
   */
  async callWithVersion(endpoint: VersionedEndpoint, version?: string): Promise<VersionOutcome> {
    const { operation, path } = VERSIONED_ENDPOINTS[endpoint];
    const response = await this.send('1.0', { method: 'get', path: operation },
      () => this.request.get(`${this.baseUrl}${path}`, { params: version === undefined ? {} : { 'api-version': version } }));
    const isProblem = (response.headers()['content-type'] ?? '').startsWith('application/problem+json');
    const title = isProblem ? ((await response.json()) as { title?: string }).title : undefined;
    return { status: response.status(), ...(title === undefined ? {} : { title }) };
  }

  /** Status of the version 2.0 item list, for tests that check a refusal (a negative page size). */
  async getItemsStatus(params: GetItemsParams): Promise<number> {
    const response = await this.requestItems(params);
    return response.status();
  }

  /** Version 2.0 relevance search, with the text as a query value, a page at a time. */
  async searchItems(text: string, page: PageParams = {}): Promise<PaginatedCatalogItems> {
    const response = await this.requestSearch(text, page);
    expectOk(response, 'GET /api/catalog/items/withsemanticrelevance');
    return response.json() as Promise<PaginatedCatalogItems>;
  }

  /** Status of the version 2.0 relevance search; with `text` left out, the request carries none. */
  async searchItemsStatus(text?: string): Promise<number> {
    const response = await this.requestSearch(text, {});
    return response.status();
  }

  /** Version 1.0 relevance search, with the text in the address, a page at a time. */
  async searchItemsV1(text: string, page: PageParams = {}): Promise<PaginatedCatalogItems> {
    const path = `/api/catalog/items/withsemanticrelevance/${encodeURIComponent(text)}`;
    const response = await this.send('1.0', { method: 'get', path: '/api/catalog/items/withsemanticrelevance/{text}' },
      () => this.request.get(`${this.baseUrl}${path}`, { params: v1PageParams(page) }));
    expectOk(response, `GET ${path}`);
    return response.json() as Promise<PaginatedCatalogItems>;
  }

  /**
   * Version 2.0 filter counts: per brand within the types given, per type within the brands given,
   * and each group's total. The web app's filters show them (`CatalogSearch.razor`).
   */
  async getFacets({ type, brand }: FacetParams = {}): Promise<CatalogFacets> {
    const qs = new URLSearchParams();
    qs.set('api-version', '2.0');
    type?.forEach(t => qs.append('type', String(t)));
    brand?.forEach(b => qs.append('brand', String(b)));
    const response = await this.send('2.0', { method: 'get', path: '/api/catalog/items/facets' },
      () => this.request.get(`${this.baseUrl}/api/catalog/items/facets?${qs.toString()}`));
    expectOk(response, 'GET /api/catalog/items/facets');
    return response.json() as Promise<CatalogFacets>;
  }

  async getItem(id: number): Promise<CatalogItem> {
    const response = await this.send('1.0', { method: 'get', path: '/api/catalog/items/{id}' },
      () => this.request.get(`${this.baseUrl}/api/catalog/items/${id}`, { params: { 'api-version': '1.0' } }));
    expectOk(response, `GET /api/catalog/items/${id}`);
    return response.json() as Promise<CatalogItem>;
  }

  /**
   * Version 2.0 picture of item `id`, the version eShop's apps ask for. Returns the status for
   * tests that check a refusal, and the content type and bytes of a picture that is served.
   */
  async getItemPicture(id: number): Promise<PictureOutcome> {
    const response = await this.send('2.0', { method: 'get', path: '/api/catalog/items/{id}/pic' },
      () => this.request.get(`${this.baseUrl}/api/catalog/items/${id}/pic`, { params: { 'api-version': '2.0' } }));
    const contentType = response.headers()['content-type'];
    return { status: response.status(), ...(contentType === undefined ? {} : { contentType }), body: await response.body() };
  }

  async getItemsByIds(ids: number[]): Promise<CatalogItem[]> {
    const qs = new URLSearchParams();
    qs.set('api-version', '1.0');
    ids.forEach(id => qs.append('ids', String(id)));
    const response = await this.send('1.0', { method: 'get', path: '/api/catalog/items/by' },
      () => this.request.get(`${this.baseUrl}/api/catalog/items/by?${qs.toString()}`));
    expectOk(response, 'GET /api/catalog/items/by');
    return response.json() as Promise<CatalogItem[]>;
  }

  /** v1 lookup of the items whose names start with `name`, a page at a time. */
  async getItemsByName(name: string, page: PageParams = {}): Promise<PaginatedCatalogItems> {
    const path = `/api/catalog/items/by/${encodeURIComponent(name)}`;
    const response = await this.send('1.0', { method: 'get', path: '/api/catalog/items/by/{name}' },
      () => this.request.get(`${this.baseUrl}${path}`, { params: v1PageParams(page) }));
    expectOk(response, `GET ${path}`);
    return response.json() as Promise<PaginatedCatalogItems>;
  }

  /** v1 list of the items of one type and, when `brandId` is given, one brand. */
  async getItemsByTypeAndBrand(typeId: number, brandId?: number, page: PageParams = {}): Promise<PaginatedCatalogItems> {
    const response = await this.requestItemsByTypeAndBrand(typeId, brandId, page);
    expectOk(response, `GET ${itemsByTypeAndBrandPath(typeId, brandId)}`);
    return response.json() as Promise<PaginatedCatalogItems>;
  }

  /** Status of the v1 list by type and brand, for a type given as any text (`'abc'`). */
  async getItemsByTypeAndBrandStatus(typeId: string, brandId?: number): Promise<number> {
    const response = await this.requestItemsByTypeAndBrand(typeId, brandId, {});
    return response.status();
  }

  /** v1 list of one brand's items of every type, or of the whole catalog when `brandId` is left out. */
  async getItemsByBrand(brandId?: number, page: PageParams = {}): Promise<PaginatedCatalogItems> {
    const path = `/api/catalog/items/type/all/brand${brandId === undefined ? '' : `/${brandId}`}`;
    const response = await this.send('1.0', { method: 'get', path: '/api/catalog/items/type/all/brand/{brandId}' },
      () => this.request.get(`${this.baseUrl}${path}`, { params: v1PageParams(page) }));
    expectOk(response, `GET ${path}`);
    return response.json() as Promise<PaginatedCatalogItems>;
  }

  async getTypes(): Promise<CatalogType[]> {
    const response = await this.send('1.0', { method: 'get', path: '/api/catalog/catalogtypes' },
      () => this.request.get(`${this.baseUrl}/api/catalog/catalogtypes`, { params: { 'api-version': '1.0' } }));
    expectOk(response, 'GET /api/catalog/catalogtypes');
    return response.json() as Promise<CatalogType[]>;
  }

  async getBrands(): Promise<CatalogBrand[]> {
    const response = await this.send('1.0', { method: 'get', path: '/api/catalog/catalogbrands' },
      () => this.request.get(`${this.baseUrl}/api/catalog/catalogbrands`, { params: { 'api-version': '1.0' } }));
    expectOk(response, 'GET /api/catalog/catalogbrands');
    return response.json() as Promise<CatalogBrand[]>;
  }

  async createItem(item: NewCatalogItem, maxAttempts = 3): Promise<number> {
    // The catalog DB sequence hasn't been advanced past the seeded items (1-101).
    // Sending an explicit id in the range [10000,99999] bypasses the sequence entirely.
    // The API's CreateItem sets Id = product.Id from the JSON body.
    // Retry on 500: a collision with an orphaned test row is the most likely cause. Those
    // retried 500s skip contract validation; any other response is validated.
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const id = Math.floor(Math.random() * 90000) + 10000;
      const response = await this.request.post(`${this.baseUrl}/api/catalog/items`, {
        params: { 'api-version': '1.0' },
        data: { ...item, id },
      });
      if (response.status() === 500 && attempt < maxAttempts) continue;

      await contracts['1.0'].validate(response, { method: 'post', path: '/api/catalog/items' });
      if (response.status() !== 201) {
        throw new Error(`POST /api/catalog/items -> ${response.status()} after ${attempt} attempt(s)`);
      }
      const location = response.headers()['location'] ?? '';
      const parsedId = parseInt(location.split('/').at(-1) ?? '', 10);
      if (isNaN(parsedId)) throw new Error(`createItem: could not parse id from Location header: ${location}`);
      return parsedId;
    }
    throw new Error('createItem: unreachable');
  }

  /**
   * Changes the fields `patch` gives and keeps the rest: version 1.0 sends the item to
   * `/api/catalog/items`, version 2.0 to the item's own address.
   */
  async updateItem(id: number, patch: Partial<NewCatalogItem>, version: ApiVersion = '1.0'): Promise<void> {
    const current = await this.getItem(id);
    const cleanPatch = Object.fromEntries(
      Object.entries(patch).filter(([, v]) => v !== undefined),
    );
    const merged: CatalogItem = { ...current, ...cleanPatch, id };
    const response = version === '1.0' ? await this.sendUpdateV1(merged) : await this.sendUpdateV2(id, merged);
    if (response.status() !== 201) throw new Error(`PUT ${updatePath(version, id)} -> ${response.status()}`);
  }

  /** Status and problem detail of a version 1.0 update whose body is sent as given. */
  async updateItemV1Status(body: object): Promise<UpdateOutcome> {
    return outcome(await this.sendUpdateV1(body));
  }

  /** Status and problem detail of a version 2.0 update of item `id`, with the body as given or none. */
  async updateItemV2Status(id: number, body?: object): Promise<UpdateOutcome> {
    return outcome(await this.sendUpdateV2(id, body));
  }

  async deleteItem(id: number): Promise<void> {
    const response = await this.send('1.0', { method: 'delete', path: '/api/catalog/items/{id}' },
      () => this.request.delete(`${this.baseUrl}/api/catalog/items/${id}`, { params: { 'api-version': '1.0' } }));
    expectOk(response, `DELETE /api/catalog/items/${id}`);
  }

  /**
   * Status of the service's health check. Not contract-checked: `/health` is the endpoint .NET
   * Aspire adds to every service (`src/eShop.ServiceDefaults/Extensions.cs:118`), outside the Catalog API's document.
   */
  async getHealthStatus(): Promise<number> {
    const response = await this.request.get(`${this.baseUrl}/health`);
    return response.status();
  }

  private requestItems(params: GetItemsParams): Promise<APIResponse> {
    return this.send('2.0', { method: 'get', path: '/api/catalog/items' },
      () => this.request.get(`${this.baseUrl}/api/catalog/items?${itemsQuery('2.0', params).toString()}`));
  }

  private requestSearch(text: string | undefined, { pageIndex, pageSize }: PageParams): Promise<APIResponse> {
    const params: Record<string, string | number> = {
      'api-version': '2.0',
      ...(text === undefined ? {} : { text }),
      ...(pageIndex === undefined ? {} : { PageIndex: pageIndex }),
      ...(pageSize === undefined ? {} : { PageSize: pageSize }),
    };
    return this.send('2.0', { method: 'get', path: '/api/catalog/items/withsemanticrelevance' },
      () => this.request.get(`${this.baseUrl}/api/catalog/items/withsemanticrelevance`, { params }));
  }

  private requestItemsByTypeAndBrand(typeId: number | string, brandId: number | undefined, page: PageParams): Promise<APIResponse> {
    const path = itemsByTypeAndBrandPath(typeId, brandId);
    return this.send('1.0', { method: 'get', path: '/api/catalog/items/type/{typeId}/brand/{brandId}' },
      () => this.request.get(`${this.baseUrl}${path}`, { params: v1PageParams(page) }));
  }

  private sendUpdateV1(body: object): Promise<APIResponse> {
    return this.send('1.0', { method: 'put', path: '/api/catalog/items' },
      () => this.request.put(`${this.baseUrl}${updatePath('1.0')}`, { params: { 'api-version': '1.0' }, data: body }));
  }

  private sendUpdateV2(id: number, body: object | undefined): Promise<APIResponse> {
    return this.send('2.0', { method: 'put', path: '/api/catalog/items/{id}' },
      () => this.request.put(`${this.baseUrl}${updatePath('2.0', id)}`, {
        params: { 'api-version': '2.0' },
        ...(body === undefined ? {} : { data: body }),
      }));
  }

  /** Sends a request and validates the response against the contract before anything reads it. */
  private async send(version: ApiVersion, operation: Operation, request: () => Promise<APIResponse>): Promise<APIResponse> {
    const response = await request();
    await contracts[version].validate(response, operation);
    return response;
  }
}

/** The item list's query: page, name, and types and brands repeated once per id. */
function itemsQuery(version: ApiVersion, { pageIndex, pageSize, name, type, brand }: GetItemsParams): URLSearchParams {
  const qs = new URLSearchParams();
  qs.set('api-version', version);
  if (pageIndex !== undefined) qs.set('PageIndex', String(pageIndex));
  if (pageSize !== undefined) qs.set('PageSize', String(pageSize));
  if (name !== undefined) qs.set('name', name);
  type?.forEach(t => qs.append('type', String(t)));
  brand?.forEach(b => qs.append('brand', String(b)));
  return qs;
}

/** The brand is an optional last path segment: left out, the path ends at `/brand`. */
function itemsByTypeAndBrandPath(typeId: number | string, brandId: number | undefined): string {
  return `/api/catalog/items/type/${encodeURIComponent(String(typeId))}/brand${brandId === undefined ? '' : `/${brandId}`}`;
}

/** Version 1.0 takes the item's id from the body; version 2.0 from the path. */
function updatePath(version: ApiVersion, id?: number): string {
  return version === '1.0' ? '/api/catalog/items' : `/api/catalog/items/${id}`;
}

/** The status, and the problem detail when the response carries one (refusals do; a 201 has no body). */
async function outcome(response: APIResponse): Promise<UpdateOutcome> {
  const isProblem = (response.headers()['content-type'] ?? '').startsWith('application/problem+json');
  const detail = isProblem ? ((await response.json()) as { detail?: string }).detail : undefined;
  return { status: response.status(), ...(detail === undefined ? {} : { detail }) };
}

function v1PageParams({ pageIndex, pageSize }: PageParams): Record<string, string | number> {
  return {
    'api-version': '1.0',
    ...(pageIndex === undefined ? {} : { PageIndex: pageIndex }),
    ...(pageSize === undefined ? {} : { PageSize: pageSize }),
  };
}

function expectOk(response: APIResponse, call: string): void {
  if (!response.ok()) throw new Error(`${call} -> ${response.status()}`);
}
