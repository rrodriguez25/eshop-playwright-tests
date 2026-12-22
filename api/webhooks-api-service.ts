import type { APIRequestContext, APIResponse } from '@playwright/test';
import { ContractValidator, type OpenApiDocument, type Operation } from './contract';
import type { components } from './generated/webhooks';
import webhooksV1 from './generated/webhooks.v1.openapi.json';
import type { TokenProvider } from './ordering-api-service';

export type WebhookSubscription = components['schemas']['WebhookSubscription'];
export type WebhookSubscriptionRequest = components['schemas']['WebhookSubscriptionRequest'];

const API_VERSION = '1.0';

/** Every response is validated against the Webhooks API's v1 contract. */
const contract = new ContractValidator('webhooks-v1', webhooksV1 as unknown as OpenApiDocument);

/**
 * The Webhooks API, called as one user: every request carries that user's access token, from the
 * `TokenProvider` it was built with, or none when it has no provider. The API takes the user from
 * the token, so a service only sees its user's subscriptions. Specs get it from the `webhooksApi`
 * fixture. Methods that return data throw on an unexpected status; the `…Status` methods return it.
 */
export class WebhooksApiService {
  constructor(
    private readonly request: APIRequestContext,
    private readonly baseUrl: string,
    private readonly token?: TokenProvider,
  ) {}

  /** The same API called with another token, or with none (`undefined`). */
  withToken(token: TokenProvider | undefined): WebhooksApiService {
    return new WebhooksApiService(this.request, this.baseUrl, token);
  }

  /** The user's subscriptions, in no guaranteed order. */
  async getSubscriptions(): Promise<WebhookSubscription[]> {
    const response = await this.getSubscriptionsResponse();
    expectStatus(response, 200, 'GET /api/webhooks');
    return response.json() as Promise<WebhookSubscription[]>;
  }

  /** Status of listing the user's subscriptions. */
  async getSubscriptionsStatus(): Promise<number> {
    return (await this.getSubscriptionsResponse()).status();
  }

  /** Status of reading one subscription. */
  async getSubscriptionStatus(id: number): Promise<number> {
    const response = await this.send({ method: 'get', path: '/api/webhooks/{id}' },
      async () => this.request.get(`${this.baseUrl}/api/webhooks/${id}`, { params: { 'api-version': API_VERSION }, headers: await this.headers() }));
    return response.status();
  }

  /** Status of subscribing. eShop checks the partner's grant address before it answers 201. */
  async createSubscriptionStatus(subscription: WebhookSubscriptionRequest): Promise<number> {
    const response = await this.send({ method: 'post', path: '/api/webhooks' },
      async () => this.request.post(`${this.baseUrl}/api/webhooks`, {
        params: { 'api-version': API_VERSION },
        headers: await this.headers(),
        data: subscription,
      }));
    return response.status();
  }

  /** Status of deleting one subscription. */
  async deleteSubscriptionStatus(id: number): Promise<number> {
    const response = await this.send({ method: 'delete', path: '/api/webhooks/{id}' },
      async () => this.request.delete(`${this.baseUrl}/api/webhooks/${id}`, { params: { 'api-version': API_VERSION }, headers: await this.headers() }));
    return response.status();
  }

  private async getSubscriptionsResponse(): Promise<APIResponse> {
    return this.send({ method: 'get', path: '/api/webhooks' },
      async () => this.request.get(`${this.baseUrl}/api/webhooks`, { params: { 'api-version': API_VERSION }, headers: await this.headers() }));
  }

  /** The bearer token, when this service has one. */
  private async headers(): Promise<Record<string, string>> {
    return this.token ? { Authorization: `Bearer ${await this.token()}` } : {};
  }

  /** Sends a request and validates the response against the contract before anything reads it. */
  private async send(operation: Operation, request: () => Promise<APIResponse>): Promise<APIResponse> {
    const response = await request();
    await contract.validate(response, operation);
    return response;
  }
}

function expectStatus(response: APIResponse, status: number, call: string): void {
  if (response.status() !== status) throw new Error(`${call} -> ${response.status()}`);
}
