import { existsSync } from 'node:fs';
import type { DbConfig } from '../db/db-client';
import { ENV_FILE } from './paths';

if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}. Copy .env.example to .env and set it.`);
  }
  return value;
}

export const env = {
  /** The web app. Read on first use, so tooling that never contacts eShop (`pnpm eshop:pins`) runs without it. */
  get baseUrl(): string {
    return required('BASE_URL');
  },
  catalogApiUrl: process.env.API_CATALOG_URL ?? 'http://localhost:5222',
  orderingApiUrl: process.env.API_ORDERING_URL ?? 'http://localhost:5224',
  /** One address in eShop's local and CI setups: Webhooks.API has a single http endpoint. */
  webhooksApiUrl: process.env.API_WEBHOOKS_URL ?? 'http://localhost:5227',
  identityUrl: process.env.IDENTITY_URL ?? 'https://localhost:5243',
  /**
   * A Regression run against the seeded-faults eShop (docs/seeded-faults.md): no retries, since the
   * faults fail every time. Set only by the Regression workflow's seed_faults box, so not in `.env.example`.
   */
  seededFaults: process.env.SEEDED_FAULTS === 'true',
  /** Shared password of the static users in `data/users.json`. Read on first use, so API and DB runs don't need it. */
  get userPassword(): string {
    return required('USER_PASSWORD');
  },
  /** The local clone of the eShop fork. Read on first use: only `pnpm inventory:generate` and `pnpm eshop:pins` need it. */
  get eshopSourceDir(): string {
    return required('ESHOP_SOURCE_DIR');
  },
  /** Read on first use, so UI and API runs don't need database settings. */
  get db(): DbConfig {
    return {
      host: process.env.DB_HOST ?? '127.0.0.1',
      port: Number(required('DB_PORT')),
      user: process.env.DB_USER ?? 'postgres',
      password: required('DB_PASSWORD'),
    };
  },
};
