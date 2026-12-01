import type { APIRequestContext, APIResponse } from '@playwright/test';
import { ContractValidator, type OpenApiDocument, type Operation } from './contract';
import type { components } from './generated/ordering';
import orderingV1 from './generated/ordering.v1.openapi.json';

export type OrderSummary = components['schemas']['OrderSummary'];
export type Order = components['schemas']['Order'];
export type CreateOrderRequest = components['schemas']['CreateOrderRequest'];
export type OrderLine = components['schemas']['BasketItem'];

const API_VERSION = '1.0';

/** Every response is validated against the Ordering API's v1 contract. */
const contract = new ContractValidator('ordering-v1', orderingV1 as unknown as OpenApiDocument);

/**
 * The Ordering API. Every endpoint needs a user's access token: get one from the `accessTokens`
 * fixture. The API takes the user from the token for reads, so a token only sees its user's
 * orders. Methods that return data throw on an unexpected status; the `…Status` methods return it.
 */
export class OrderingApiService {
  constructor(
    private readonly request: APIRequestContext,
    private readonly baseUrl: string,
  ) {}

  /** The token's user's orders, in no guaranteed order. */
  async getOrders(token: string): Promise<OrderSummary[]> {
    const response = await this.send({ method: 'get', path: '/api/orders' },
      () => this.request.get(`${this.baseUrl}/api/orders`, { params: { 'api-version': API_VERSION }, headers: bearer(token) }));
    expectStatus(response, 200, 'GET /api/orders');
    return response.json() as Promise<OrderSummary[]>;
  }

  /**
   * Places an order. The API answers 200 with no body and no order number, also when the command
   * behind it fails, so callers find the new order in `getOrders()`. `requestId` makes the call
   * idempotent: the same id twice creates one order.
   */
  async createOrder(token: string, order: CreateOrderRequest, requestId: string): Promise<void> {
    const response = await this.send({ method: 'post', path: '/api/orders' },
      () => this.request.post(`${this.baseUrl}/api/orders`, {
        params: { 'api-version': API_VERSION },
        headers: { ...bearer(token), 'x-requestid': requestId },
        data: order,
      }));
    expectStatus(response, 200, 'POST /api/orders');
  }

  /** Status of listing orders without a token. */
  async getOrdersStatus(): Promise<number> {
    const response = await this.send({ method: 'get', path: '/api/orders' },
      () => this.request.get(`${this.baseUrl}/api/orders`, { params: { 'api-version': API_VERSION } }));
    return response.status();
  }

  /** Status of listing card types without a token. */
  async getCardTypesStatus(): Promise<number> {
    const response = await this.send({ method: 'get', path: '/api/orders/cardtypes' },
      () => this.request.get(`${this.baseUrl}/api/orders/cardtypes`, { params: { 'api-version': API_VERSION } }));
    return response.status();
  }

  /** Sends a request and validates the response against the contract before anything reads it. */
  private async send(operation: Operation, request: () => Promise<APIResponse>): Promise<APIResponse> {
    const response = await request();
    await contract.validate(response, operation);
    return response;
  }
}

function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

function expectStatus(response: APIResponse, status: number, call: string): void {
  if (response.status() !== status) throw new Error(`${call} -> ${response.status()}`);
}
