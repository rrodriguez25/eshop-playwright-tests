import { randomUUID } from 'node:crypto';
import type { APIRequestContext, APIResponse } from '@playwright/test';
import { ContractValidator, type OpenApiDocument, type Operation } from './contract';
import type { components } from './generated/ordering';
import orderingV1 from './generated/ordering.v1.openapi.json';

export type OrderSummary = components['schemas']['OrderSummary'];
export type Order = components['schemas']['Order'];
export type CreateOrderRequest = components['schemas']['CreateOrderRequest'];
export type OrderLine = components['schemas']['BasketItem'];
export type CardType = components['schemas']['CardType'];
export type OrderDraftRequest = components['schemas']['CreateOrderDraftCommand'];
export type OrderDraft = components['schemas']['OrderDraftDTO'];

/** An order's status as the API reports it: eShop's `OrderStatus` name. */
export const ORDER_STATUS = {
  submitted: 'Submitted',
  awaitingValidation: 'AwaitingValidation',
  stockConfirmed: 'StockConfirmed',
  paid: 'Paid',
  shipped: 'Shipped',
  cancelled: 'Cancelled',
} as const;

/** Returns the access token to send, fetching it on first use. */
export type TokenProvider = () => Promise<string>;

const API_VERSION = '1.0';

/** Every response is validated against the Ordering API's v1 contract. */
const contract = new ContractValidator('ordering-v1', orderingV1 as unknown as OpenApiDocument);

/**
 * Known bug issue-2026-12-02-49503: eShop refuses a cancel or ship (an unknown order, one past
 * cancelling, one not yet paid) with a 500 its contract doesn't list (`OrdersApi.cs:43-46, 72-75`).
 * Only `cancelOrderStatus` and `shipOrderStatus` accept it unchecked, so their tests can check what
 * the refusal leaves behind; `ordering-contract.api.spec.ts` keeps the contract check on it.
 * Remove this once eShop answers with a documented status.
 */
const UNDOCUMENTED_REFUSAL_STATUS = 500;

/**
 * The Ordering API, called as one user: every request carries that user's access token, from the
 * `TokenProvider` it was built with, or none when it has no provider. The API takes the user from
 * the token, so a service only sees its user's orders. Specs get it from the `orderingApi` fixture.
 * Methods that return data throw on an unexpected status; the `…Status` methods return it.
 */
export class OrderingApiService {
  constructor(
    private readonly request: APIRequestContext,
    private readonly baseUrl: string,
    private readonly token?: TokenProvider,
  ) {}

  /** The same API called with another token, or with none (`undefined`). */
  withToken(token: TokenProvider | undefined): OrderingApiService {
    return new OrderingApiService(this.request, this.baseUrl, token);
  }

  /** The user's orders, in no guaranteed order. */
  async getOrders(): Promise<OrderSummary[]> {
    const response = await this.send({ method: 'get', path: '/api/orders' },
      async () => this.request.get(`${this.baseUrl}/api/orders`, { params: { 'api-version': API_VERSION }, headers: await this.headers() }));
    expectStatus(response, 200, 'GET /api/orders');
    return response.json() as Promise<OrderSummary[]>;
  }

  /** One of the user's orders, with its address and lines. */
  async getOrder(orderId: number): Promise<Order> {
    const response = await this.send({ method: 'get', path: '/api/orders/{orderId}' },
      async () => this.request.get(`${this.baseUrl}/api/orders/${orderId}`, { params: { 'api-version': API_VERSION }, headers: await this.headers() }));
    expectStatus(response, 200, `GET /api/orders/${orderId}`);
    return response.json() as Promise<Order>;
  }

  /**
   * Places an order. The API answers 200 with no body and no order number, also when the command
   * behind it fails, so callers find the new order in `getOrders()`. `requestId` makes the call
   * idempotent: the same id twice creates one order.
   */
  async createOrder(order: CreateOrderRequest, requestId: string): Promise<void> {
    const response = await this.send({ method: 'post', path: '/api/orders' },
      async () => this.request.post(`${this.baseUrl}/api/orders`, {
        params: { 'api-version': API_VERSION },
        headers: await this.headers({ 'x-requestid': requestId }),
        data: order,
      }));
    expectStatus(response, 200, 'POST /api/orders');
  }

  /**
   * Cancels an order. `requestId` makes the call idempotent: the same id twice cancels once. The
   * API answers 500 when the command behind it fails (an unknown order, or one past cancelling).
   */
  async cancelOrder(orderNumber: number, requestId: string = randomUUID()): Promise<void> {
    const response = await this.send({ method: 'put', path: '/api/orders/cancel' },
      async () => this.request.put(`${this.baseUrl}/api/orders/cancel`, {
        params: { 'api-version': API_VERSION },
        headers: await this.headers({ 'x-requestid': requestId }),
        data: { orderNumber },
      }));
    expectStatus(response, 200, `PUT /api/orders/cancel (order ${orderNumber})`);
  }

  /** Ships an order. `requestId` makes the call idempotent: the same id twice ships once. */
  async shipOrder(orderNumber: number, requestId: string = randomUUID()): Promise<void> {
    const response = await this.send({ method: 'put', path: '/api/orders/ship' },
      async () => this.request.put(`${this.baseUrl}/api/orders/ship`, {
        params: { 'api-version': API_VERSION },
        headers: await this.headers({ 'x-requestid': requestId }),
        data: { orderNumber },
      }));
    expectStatus(response, 200, `PUT /api/orders/ship (order ${orderNumber})`);
  }

  /** The card types an order can be paid with. */
  async getCardTypes(): Promise<CardType[]> {
    const response = await this.getCardTypesResponse();
    expectStatus(response, 200, 'GET /api/orders/cardtypes');
    return response.json() as Promise<CardType[]>;
  }

  /** Prices an order without placing it: its lines and total. */
  async createDraft(draft: OrderDraftRequest): Promise<OrderDraft> {
    const response = await this.createDraftResponse(draft);
    expectStatus(response, 200, 'POST /api/orders/draft');
    return response.json() as Promise<OrderDraft>;
  }

  /** Status of listing the user's orders. */
  async getOrdersStatus(): Promise<number> {
    const response = await this.send({ method: 'get', path: '/api/orders' },
      async () => this.request.get(`${this.baseUrl}/api/orders`, { params: { 'api-version': API_VERSION }, headers: await this.headers() }));
    return response.status();
  }

  /** Status of reading one order. */
  async getOrderStatus(orderId: number): Promise<number> {
    const response = await this.send({ method: 'get', path: '/api/orders/{orderId}' },
      async () => this.request.get(`${this.baseUrl}/api/orders/${orderId}`, { params: { 'api-version': API_VERSION }, headers: await this.headers() }));
    return response.status();
  }

  /** Status of listing card types. */
  async getCardTypesStatus(): Promise<number> {
    return (await this.getCardTypesResponse()).status();
  }

  /** Status of placing an order. `requestId` is sent as given, so a test can send an empty one. */
  async createOrderStatus(order: CreateOrderRequest, requestId: string): Promise<number> {
    const response = await this.send({ method: 'post', path: '/api/orders' },
      async () => this.request.post(`${this.baseUrl}/api/orders`, {
        params: { 'api-version': API_VERSION },
        headers: await this.headers({ 'x-requestid': requestId }),
        data: order,
      }));
    return response.status();
  }

  /** Status of pricing a draft order. */
  async createDraftStatus(draft: OrderDraftRequest): Promise<number> {
    return (await this.createDraftResponse(draft)).status();
  }

  /**
   * Status of cancelling an order. `requestId` is sent as given, so a test can send an empty one.
   * A refusal's undocumented 500 is returned, not thrown (see `UNDOCUMENTED_REFUSAL_STATUS`).
   */
  async cancelOrderStatus(orderNumber: number, requestId: string = randomUUID()): Promise<number> {
    const response = await this.send({ method: 'put', path: '/api/orders/cancel' },
      async () => this.request.put(`${this.baseUrl}/api/orders/cancel`, {
        params: { 'api-version': API_VERSION },
        headers: await this.headers({ 'x-requestid': requestId }),
        data: { orderNumber },
      }), { acceptUndocumentedRefusal: true });
    return response.status();
  }

  /**
   * Status of shipping an order. `requestId` is sent as given, so a test can send an empty one.
   * A refusal's undocumented 500 is returned, not thrown (see `UNDOCUMENTED_REFUSAL_STATUS`).
   */
  async shipOrderStatus(orderNumber: number, requestId: string = randomUUID()): Promise<number> {
    const response = await this.send({ method: 'put', path: '/api/orders/ship' },
      async () => this.request.put(`${this.baseUrl}/api/orders/ship`, {
        params: { 'api-version': API_VERSION },
        headers: await this.headers({ 'x-requestid': requestId }),
        data: { orderNumber },
      }), { acceptUndocumentedRefusal: true });
    return response.status();
  }

  /**
   * Status of cancelling an order, with the contract checked on every status: for the contract
   * spec, which reports issue-2026-12-02-49503 while eShop answers refusals with a 500.
   */
  async cancelOrderCheckedStatus(orderNumber: number): Promise<number> {
    const response = await this.send({ method: 'put', path: '/api/orders/cancel' },
      async () => this.request.put(`${this.baseUrl}/api/orders/cancel`, {
        params: { 'api-version': API_VERSION },
        headers: await this.headers({ 'x-requestid': randomUUID() }),
        data: { orderNumber },
      }));
    return response.status();
  }

  /** Same as `cancelOrderCheckedStatus`, for shipping. */
  async shipOrderCheckedStatus(orderNumber: number): Promise<number> {
    const response = await this.send({ method: 'put', path: '/api/orders/ship' },
      async () => this.request.put(`${this.baseUrl}/api/orders/ship`, {
        params: { 'api-version': API_VERSION },
        headers: await this.headers({ 'x-requestid': randomUUID() }),
        data: { orderNumber },
      }));
    return response.status();
  }

  private async getCardTypesResponse(): Promise<APIResponse> {
    return this.send({ method: 'get', path: '/api/orders/cardtypes' },
      async () => this.request.get(`${this.baseUrl}/api/orders/cardtypes`, { params: { 'api-version': API_VERSION }, headers: await this.headers() }));
  }

  private async createDraftResponse(draft: OrderDraftRequest): Promise<APIResponse> {
    return this.send({ method: 'post', path: '/api/orders/draft' },
      async () => this.request.post(`${this.baseUrl}/api/orders/draft`, {
        params: { 'api-version': API_VERSION },
        headers: await this.headers(),
        data: draft,
      }));
  }

  /** The bearer token, when this service has one, plus `extra`. */
  private async headers(extra: Record<string, string> = {}): Promise<Record<string, string>> {
    return this.token ? { Authorization: `Bearer ${await this.token()}`, ...extra } : extra;
  }

  /**
   * Sends a request and validates the response against the contract before anything reads it.
   * `acceptUndocumentedRefusal` skips the check for the one status of a known bug (see
   * `UNDOCUMENTED_REFUSAL_STATUS`); every other status is still checked.
   */
  private async send(
    operation: Operation,
    request: () => Promise<APIResponse>,
    { acceptUndocumentedRefusal = false }: { acceptUndocumentedRefusal?: boolean } = {},
  ): Promise<APIResponse> {
    const response = await request();
    if (acceptUndocumentedRefusal && response.status() === UNDOCUMENTED_REFUSAL_STATUS) return response;
    await contract.validate(response, operation);
    return response;
  }
}

function expectStatus(response: APIResponse, status: number, call: string): void {
  if (response.status() !== status) throw new Error(`${call} -> ${response.status()}`);
}
