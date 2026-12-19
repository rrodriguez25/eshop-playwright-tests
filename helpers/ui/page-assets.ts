import { test, type Page, type Request } from '@playwright/test';

/** One stylesheet or script a page asked for, and how its request ended. */
export interface AssetLoad {
  url: string;
  /** The HTTP status, or the network error when no response came (`net::ERR_…`). */
  outcome: number | string;
}

/** Resource types that make up a page's look and behaviour, as Playwright names them. */
const ASSET_TYPES = new Set(['stylesheet', 'script']);

/**
 * Starts recording every stylesheet and script `page` asks for. Call it before opening the page,
 * then `read` once the page has loaded: it waits for each recorded request to end and returns
 * those on the origin of the page now open, so assets of pages it passed through are left out.
 */
export function watchAssetLoads(page: Page): { read(): Promise<AssetLoad[]> } {
  const requests: Request[] = [];
  page.on('request', request => {
    if (ASSET_TYPES.has(request.resourceType())) requests.push(request);
  });
  return {
    read: () => test.step('Read how the page\'s stylesheets and scripts loaded', async () => {
      const origin = new URL(page.url()).origin;
      const own = requests.filter(request => new URL(request.url()).origin === origin);
      return Promise.all(own.map(async request => {
        const response = await request.response();
        return { url: request.url(), outcome: response?.status() ?? request.failure()?.errorText ?? 'no response' };
      }));
    }),
  };
}
