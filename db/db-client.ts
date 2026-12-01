import pg from 'pg';
import { Database } from './database';

export interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
}

/** eShop's databases, keyed by the short name tests use. */
/** How long a statement waits for a lock held by another transaction. */
const LOCK_TIMEOUT_MS = 5_000;

/** How long a transaction may sit open without running a statement. */
const IDLE_IN_TRANSACTION_TIMEOUT_MS = 30_000;

export const DATABASES = {
  catalog: 'catalogdb',
  identity: 'identitydb',
  ordering: 'orderingdb',
  webhooks: 'webhooksdb',
} as const;

export type DatabaseKey = keyof typeof DATABASES;

/**
 * Entry point to eShop's PostgreSQL databases. Opens a small connection pool per database the
 * first time that database is used, so a test that only touches `catalog` never connects to the
 * others. Call `close()` when done; the `db` fixture does this at the end of each worker.
 */
export class DbClient {
  private readonly databases = new Map<DatabaseKey, Database>();
  private readonly pools: pg.Pool[] = [];

  /**
   * `config` may be a function, called when the first database is opened, so settings only some
   * runs have are read only by the runs that connect.
   */
  constructor(private readonly config: DbConfig | (() => DbConfig)) {}

  get catalog(): Database {
    return this.database('catalog');
  }

  get identity(): Database {
    return this.database('identity');
  }

  get ordering(): Database {
    return this.database('ordering');
  }

  get webhooks(): Database {
    return this.database('webhooks');
  }

  database(key: DatabaseKey): Database {
    let database = this.databases.get(key);
    if (!database) {
      const config = typeof this.config === 'function' ? this.config() : this.config;
      const pool = new pg.Pool({
        host: config.host,
        port: config.port,
        user: config.user,
        password: config.password,
        database: DATABASES[key],
        ssl: false,
        max: 4,
        connectionTimeoutMillis: 10_000,
        // A statement waiting on another transaction's lock fails after this, instead of hanging
        // the test until it times out. Longer than Postgres's deadlock check (1 s), so a deadlock
        // is still reported as one.
        lock_timeout: LOCK_TIMEOUT_MS,
        // A transaction left open without running anything is ended, so its locks don't block
        // eShop or other tests.
        idle_in_transaction_session_timeout: IDLE_IN_TRANSACTION_TIMEOUT_MS,
      });
      this.pools.push(pool);
      database = new Database(DATABASES[key], pool);
      this.databases.set(key, database);
    }
    return database;
  }

  async close(): Promise<void> {
    await Promise.all(this.pools.map(pool => pool.end()));
    this.pools.length = 0;
    this.databases.clear();
  }
}
