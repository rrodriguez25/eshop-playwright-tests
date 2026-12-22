import type { APIRequestContext, APIResponse } from '@playwright/test';
import { ContractValidator, type OpenApiDocument, type Operation } from './contract';
import type { components } from './generated/webhooks';
import webhooksV1 from './generated/webhooks.v1.openapi.json';
import type { TokenProvider } from './token';

export type WebhookSubscription = components['schemas']['WebhookSubscription'];
export type WebhookSubscriptionRequest = components['schemas']['WebhookSubscriptionRequest'];

const API_VERSION = '1.0';

/** Every response is validated against the Webhooks API's v1 contract. */
const contract = new ContractValidator('webhooks-v1', webhooksV1 as unknown as OpenApiDocument);

/**
 * Known bug issue-2026-12-21-11876: eShop refuses a subscription request with invalid values with a
 * 400 validation problem (`application/problem+json`, `RouteHandlerBuilderExtensions.cs:20`), but
 * its contract lists the 400 only as an `application/json` string. Only
 * `createSubscriptionInvalidFields` accepts that one response unchecked, so its tests can read which
 * fields were refused; `webhooks-contract.api.spec.ts` keeps the contract check on it. Remove this
 * once the contract lists the body eShop sends.
 */
const UNDOCUMENTED_VALIDATION_REFUSAL = { status: 400, contentType: 'application/problem+json' } as const;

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

  /** One of the user's subscriptions. */
  async getSubscription(id: number): Promise<WebhookSubscription> {
    const response = await this.getSubscriptionResponse(id);
    expectStatus(response, 200, `GET /api/webhooks/${id}`);
    return response.json() as Promise<WebhookSubscription>;
  }

  /** Status of reading one subscription. */
  async getSubscriptionStatus(id: number): Promise<number> {
    return (await this.getSubscriptionResponse(id)).status();
  }

  /**
   * Subscribes and returns the new subscription's id, read from the address eShop answers with
   * (`Location: /api/webhooks/<id>`). eShop checks the partner's grant address before it answers
   * 201; anything else throws.
   */
  async createSubscription(subscription: WebhookSubscriptionRequest): Promise<number> {
    const response = await this.createSubscriptionResponse(subscription);
    expectStatus(response, 201, 'POST /api/webhooks');
    const location = response.headers()['location'] ?? '';
    const id = /^\/api\/webhooks\/(\d+)$/.exec(location)?.[1];
    if (id === undefined) throw new Error(`POST /api/webhooks -> 201 with Location "${location}", expected /api/webhooks/<id>`);
    return Number(id);
  }

  /** Status of subscribing. */
  async createSubscriptionStatus(subscription: WebhookSubscriptionRequest): Promise<number> {
    return (await this.createSubscriptionResponse(subscription)).status();
  }

  /**
   * Status of subscribing, and the request fields eShop names as invalid, by its property names
   * (`Url`, `GrantUrl`, `Event`); none unless it refused the request's values. A validation
   * refusal's undocumented body is accepted unchecked (see `UNDOCUMENTED_VALIDATION_REFUSAL`).
   */
  async createSubscriptionInvalidFields(subscription: WebhookSubscriptionRequest): Promise<{ status: number; invalidFields: string[] }> {
    const response = await this.createSubscriptionResponse(subscription, { acceptUndocumentedValidationRefusal: true });
    if (!isValidationRefusal(response)) return { status: response.status(), invalidFields: [] };
    return { status: response.status(), invalidFields: invalidFieldsOf(await response.json()) };
  }

  /**
   * Status of subscribing, with the contract checked on every response: for the contract spec,
   * which reports issue-2026-12-21-11876 while a validation refusal's body is undocumented.
   */
  async createSubscriptionCheckedStatus(subscription: WebhookSubscriptionRequest): Promise<number> {
    return (await this.createSubscriptionResponse(subscription)).status();
  }

  /** Deletes one of the user's subscriptions; throws unless eShop accepts it (202). */
  async deleteSubscription(id: number): Promise<void> {
    expectStatus(await this.deleteSubscriptionResponse(id), 202, `DELETE /api/webhooks/${id}`);
  }

  /** Status of deleting one subscription. */
  async deleteSubscriptionStatus(id: number): Promise<number> {
    return (await this.deleteSubscriptionResponse(id)).status();
  }

  private async getSubscriptionResponse(id: number): Promise<APIResponse> {
    return this.send({ method: 'get', path: '/api/webhooks/{id}' },
      async () => this.request.get(`${this.baseUrl}/api/webhooks/${id}`, { params: { 'api-version': API_VERSION }, headers: await this.headers() }));
  }

  /** `POST /api/webhooks`; see `send` for `acceptUndocumentedValidationRefusal`. */
  private async createSubscriptionResponse(
    subscription: WebhookSubscriptionRequest,
    options: { acceptUndocumentedValidationRefusal?: boolean } = {},
  ): Promise<APIResponse> {
    return this.send({ method: 'post', path: '/api/webhooks' },
      async () => this.request.post(`${this.baseUrl}/api/webhooks`, {
        params: { 'api-version': API_VERSION },
        headers: await this.headers(),
        data: subscription,
      }), options);
  }

  private async deleteSubscriptionResponse(id: number): Promise<APIResponse> {
    return this.send({ method: 'delete', path: '/api/webhooks/{id}' },
      async () => this.request.delete(`${this.baseUrl}/api/webhooks/${id}`, { params: { 'api-version': API_VERSION }, headers: await this.headers() }));
  }

  private async getSubscriptionsResponse(): Promise<APIResponse> {
    return this.send({ method: 'get', path: '/api/webhooks' },
      async () => this.request.get(`${this.baseUrl}/api/webhooks`, { params: { 'api-version': API_VERSION }, headers: await this.headers() }));
  }

  /** The bearer token, when this service has one. */
  private async headers(): Promise<Record<string, string>> {
    return this.token ? { Authorization: `Bearer ${await this.token()}` } : {};
  }

  /**
   * Sends a request and validates the response against the contract before anything reads it.
   * `acceptUndocumentedValidationRefusal` skips the check for the one response of a known bug (see
   * `UNDOCUMENTED_VALIDATION_REFUSAL`); every other response is still checked.
   */
  private async send(
    operation: Operation,
    request: () => Promise<APIResponse>,
    { acceptUndocumentedValidationRefusal = false }: { acceptUndocumentedValidationRefusal?: boolean } = {},
  ): Promise<APIResponse> {
    const response = await request();
    if (acceptUndocumentedValidationRefusal && isValidationRefusal(response)) return response;
    await contract.validate(response, operation);
    return response;
  }
}

/** Whether a response is the validation refusal of `UNDOCUMENTED_VALIDATION_REFUSAL`. */
function isValidationRefusal(response: APIResponse): boolean {
  const mediaType = (response.headers()['content-type'] ?? '').split(';')[0]?.trim().toLowerCase();
  return response.status() === UNDOCUMENTED_VALIDATION_REFUSAL.status && mediaType === UNDOCUMENTED_VALIDATION_REFUSAL.contentType;
}

/**
 * The field names of a validation problem's `errors` map (`{ "<field>": ["<message>", …] }`).
 * Throws when the body has no such map: the body skipped the contract check, so its shape is
 * checked here.
 */
function invalidFieldsOf(problem: unknown): string[] {
  const errors: unknown = typeof problem === 'object' && problem !== null && 'errors' in problem ? problem.errors : undefined;
  if (typeof errors !== 'object' || errors === null || Array.isArray(errors)
    || !Object.values(errors).every(messages => Array.isArray(messages) && messages.every(message => typeof message === 'string'))) {
    throw new Error('POST /api/webhooks -> 400: validation problem has no errors map');
  }
  return Object.keys(errors);
}

function expectStatus(response: APIResponse, status: number, call: string): void {
  if (response.status() !== status) throw new Error(`${call} -> ${response.status()}`);
}
