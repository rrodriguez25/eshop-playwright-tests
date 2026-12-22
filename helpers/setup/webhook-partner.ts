import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { WebhookSubscriptionRequest } from '../../api/webhooks-api-service';

/**
 * The header eShop puts a subscription's token in, on the check of the grant address and on every
 * notification (`src/Webhooks.API/Services/GrantUrlTesterService.cs:15-16`,
 * `src/Webhooks.API/Services/WebhooksSender.cs`). Node gives header names in lower case.
 */
const TOKEN_HEADER = 'x-eshop-whtoken';

/** Paths on the partner: where notifications go, and the address eShop checks before subscribing. */
const HOOK_PATH = '/hook';
const GRANT_PATH = '/grant';

/**
 * How the grant address answers eShop's check: the status, and the token it echoes in the
 * `X-eshop-whtoken` header (the one the check carried, none, or another).
 */
export interface GrantAnswer {
  status: number;
  echo: 'sent' | 'none' | { token: string };
}

/** The answer that passes eShop's check (`src/Webhooks.API/Services/GrantUrlTesterService.cs:22-27`). */
const PASSING_GRANT_ANSWER: GrantAnswer = { status: 200, echo: 'sent' };

/**
 * Another name for this machine, so an address can be on the partner's port but another host.
 * eShop compares hosts as written (`src/Webhooks.API/Services/GrantUrlTesterService.cs:37-45`).
 */
const OTHER_HOST = '127.0.0.1';

/** The parts of an address eShop compares when it checks the hook and grant share an origin. */
export type OriginPart = 'scheme' | 'host' | 'port';

/** A request the partner received from eShop. */
export interface ReceivedRequest {
  method: string;
  path: string;
  /** The `X-eshop-whtoken` header, or `undefined` when the request had none or it was empty. */
  token: string | undefined;
  body: string;
}

/**
 * A notification eShop posted to the partner's hook address, read from its body
 * `{ When, Type, Payload }` (`src/Webhooks.API/Model/WebhookData.cs:5-16`, serialized by
 * `src/Webhooks.API/Services/WebhooksSender.cs:8`). `Payload` is the integration event, itself
 * serialized to a JSON string, so it is parsed too.
 */
export interface WebhookNotification {
  /** The event, as `WebhookType` names it: `OrderPaid`, `OrderShipped`, `CatalogItemPriceChange`. */
  type: string;
  /** The `X-eshop-whtoken` header: the subscription's token, or `undefined` when it had none. */
  token: string | undefined;
  /** The event's own fields, as eShop names them (`OrderId`, `OrderStockItems`, …). */
  payload: Record<string, unknown>;
}

/**
 * Stands in for a partner of eShop's webhooks: an HTTP listener on a free port of this machine,
 * which records every request it receives. Its grant address answers eShop's check with 200 and
 * echoes the token it was sent, so eShop accepts a subscription to its hook address
 * (`src/Webhooks.API/Services/GrantUrlTesterService.cs:24-28`); when the check carries no token, it
 * echoes none. `answerGrantChecks()` makes it answer otherwise, for tests of a failed check. Every
 * other request is answered 200.
 *
 * eShop's Webhooks API calls it from the same machine, so it listens on every interface and is
 * addressed as `localhost`. Start it with `WebhookPartner.start()`, and `close()` it after.
 */
export class WebhookPartner {
  private readonly requests: ReceivedRequest[] = [];
  private server: Server | undefined;
  private origin = '';
  private port = 0;
  private grantAnswer: GrantAnswer = PASSING_GRANT_ANSWER;

  /** Starts a partner on a free port. */
  static async start(): Promise<WebhookPartner> {
    const partner = new WebhookPartner();
    await partner.listen();
    return partner;
  }

  /** The address notifications go to: a subscription's `url`. */
  get hookUrl(): string {
    return `${this.origin}${HOOK_PATH}`;
  }

  /** The address eShop checks before subscribing: a subscription's `grantUrl`, on the hook's origin. */
  get grantUrl(): string {
    return `${this.origin}${GRANT_PATH}`;
  }

  /** The checks eShop made of the grant address so far, oldest first. */
  grantChecks(): ReceivedRequest[] {
    return this.requests.filter(request => request.path === GRANT_PATH);
  }

  /**
   * The notifications eShop posted to the hook address about the order `orderNumber`, oldest first.
   * Every partner subscribed to an event gets every notification of it, whoever's order it is, so a
   * test reads only those about its own order.
   */
  notificationsAboutOrder(orderNumber: number): WebhookNotification[] {
    return this.notifications().filter(notification => notification.payload['OrderId'] === orderNumber);
  }

  /**
   * The notifications eShop posted to the hook address about the catalog item `itemId`, oldest
   * first: price changes name the item as `ProductId`
   * (`src/Webhooks.API/IntegrationEvents/ProductPriceChangedIntegrationEvent.cs`).
   */
  notificationsAboutCatalogItem(itemId: number): WebhookNotification[] {
    return this.notifications().filter(notification => notification.payload['ProductId'] === itemId);
  }

  /** A request subscribing this partner to `event`, with `token` when given. */
  subscriptionRequest(event: string, token?: string): WebhookSubscriptionRequest {
    return { url: this.hookUrl, grantUrl: this.grantUrl, event, ...(token === undefined ? {} : { token }) };
  }

  /**
   * Like `subscriptionRequest`, but the hook address differs from the grant address in one part of
   * its origin: `https` instead of `http`, the host `127.0.0.1` instead of `localhost`, or the next
   * port. The grant address is still this partner's and would pass the check, so only the origins
   * differ. eShop never calls the hook while subscribing, so it needn't be reachable.
   */
  subscriptionRequestWithHookOnOtherOrigin(part: OriginPart, event: string, token?: string): WebhookSubscriptionRequest {
    const scheme = part === 'scheme' ? 'https' : 'http';
    const host = part === 'host' ? OTHER_HOST : 'localhost';
    const port = part === 'port' ? (this.port === 65_535 ? this.port - 1 : this.port + 1) : this.port;
    return { ...this.subscriptionRequest(event, token), url: `${scheme}://${host}:${port}${HOOK_PATH}` };
  }

  /** From now on, the grant address answers eShop's checks this way instead of passing them. */
  answerGrantChecks(answer: GrantAnswer): void {
    this.grantAnswer = answer;
  }

  async close(): Promise<void> {
    const server = this.server;
    if (!server) return;
    this.server = undefined;
    await new Promise<void>((resolve, reject) => {
      server.close(error => (error ? reject(error) : resolve()));
      server.closeAllConnections();
    });
  }

  /** Every notification eShop posted to the hook address, oldest first. */
  private notifications(): WebhookNotification[] {
    return this.requests
      .filter(request => request.method === 'POST' && request.path === HOOK_PATH)
      .map(parseNotification);
  }

  private async listen(): Promise<void> {
    const server = createServer((request, response) => void this.handle(request, response));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '0.0.0.0', () => resolve());
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error(`WebhookPartner: expected a TCP address, got ${String(address)}`);
    }
    this.server = server;
    this.port = (address satisfies AddressInfo).port;
    this.origin = `http://localhost:${this.port}`;
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk as Uint8Array));
    const header = request.headers[TOKEN_HEADER];
    const token = (Array.isArray(header) ? header[0] : header) || undefined;
    const path = new URL(request.url ?? '/', this.origin).pathname;
    this.requests.push({ method: request.method ?? '', path, token, body: Buffer.concat(chunks).toString('utf8') });
    if (path !== GRANT_PATH) {
      response.writeHead(200).end();
      return;
    }
    const { status, echo } = this.grantAnswer;
    const echoed = echo === 'sent' ? token : echo === 'none' ? undefined : echo.token;
    if (echoed !== undefined) response.setHeader(TOKEN_HEADER, echoed);
    response.writeHead(status).end();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads a notification's body; throws naming what is missing when it isn't eShop's shape. */
function parseNotification(request: ReceivedRequest): WebhookNotification {
  const body: unknown = JSON.parse(request.body);
  if (!isRecord(body) || typeof body['Type'] !== 'string' || typeof body['Payload'] !== 'string') {
    throw new Error(`WebhookPartner: a notification without a string Type and Payload: ${request.body}`);
  }
  const payload: unknown = JSON.parse(body['Payload']);
  if (!isRecord(payload)) {
    throw new Error(`WebhookPartner: a notification whose Payload is not an object: ${request.body}`);
  }
  return { type: body['Type'], token: request.token, payload };
}
