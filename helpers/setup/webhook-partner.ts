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

/** A request the partner received from eShop. */
export interface ReceivedRequest {
  method: string;
  path: string;
  /** The `X-eshop-whtoken` header, or `undefined` when the request had none or it was empty. */
  token: string | undefined;
  body: string;
}

/**
 * Stands in for a partner of eShop's webhooks: an HTTP listener on a free port of this machine,
 * which records every request it receives. Its grant address answers eShop's check with 200 and
 * echoes the token it was sent, so eShop accepts a subscription to its hook address
 * (`src/Webhooks.API/Services/GrantUrlTesterService.cs:24-28`); when the check carries no token, it
 * echoes none. Every other request is answered 200.
 *
 * eShop's Webhooks API calls it from the same machine, so it listens on every interface and is
 * addressed as `localhost`. Start it with `WebhookPartner.start()`, and `close()` it after.
 */
export class WebhookPartner {
  private readonly requests: ReceivedRequest[] = [];
  private server: Server | undefined;
  private origin = '';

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

  /** A request subscribing this partner to `event`, with `token` when given. */
  subscriptionRequest(event: string, token?: string): WebhookSubscriptionRequest {
    return { url: this.hookUrl, grantUrl: this.grantUrl, event, ...(token === undefined ? {} : { token }) };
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
    this.origin = `http://localhost:${(address satisfies AddressInfo).port}`;
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk as Uint8Array));
    const header = request.headers[TOKEN_HEADER];
    const token = (Array.isArray(header) ? header[0] : header) || undefined;
    const path = new URL(request.url ?? '/', this.origin).pathname;
    this.requests.push({ method: request.method ?? '', path, token, body: Buffer.concat(chunks).toString('utf8') });
    if (path === GRANT_PATH && token !== undefined) response.setHeader(TOKEN_HEADER, token);
    response.writeHead(200).end();
  }
}
