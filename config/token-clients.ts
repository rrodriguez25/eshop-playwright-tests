import type { TokenClient } from '../auth/identity-client';
import { env } from './env';

/**
 * Clients Identity issues API access tokens to without a secret. eShop registers one per protected
 * API for its Swagger UI (`src/Identity.API/Configuration/Config.cs:146-186`), with the API's own
 * address as the redirect target (`src/eShop.AppHost/AppHost.cs:98-100`). If eShop removes a client
 * or the API's address changes, getting a token fails naming the client.
 *
 * Basket (`basketswaggerui`, scope `basket`) has the same kind of client; it is added here with
 * the first tests that call that API.
 */
export const TOKEN_CLIENTS = {
  ordering: {
    authority: env.identityUrl,
    clientId: 'orderingswaggerui',
    scope: 'orders',
    redirectUri: `${env.orderingApiUrl}/swagger/oauth2-redirect.html`,
  },
  webhooks: {
    authority: env.identityUrl,
    clientId: 'webhooksswaggerui',
    scope: 'webhooks',
    redirectUri: `${env.webhooksApiUrl}/swagger/oauth2-redirect.html`,
  },
} as const satisfies Record<string, TokenClient>;

export type TokenApi = keyof typeof TOKEN_CLIENTS;
