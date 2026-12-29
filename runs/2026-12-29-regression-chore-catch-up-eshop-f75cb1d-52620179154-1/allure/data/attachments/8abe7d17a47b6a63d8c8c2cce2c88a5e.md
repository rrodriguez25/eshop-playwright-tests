# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: db/database.db.spec.ts >> Database locking >> Database - A write waiting on a locked row fails with a lock timeout
- Location: tests/db/database.db.spec.ts:13:3

# Error details

```
error: column "CardHolderName" of relation "AspNetUsers" does not exist
```

# Test source

```ts
  1   | import type { Pool, PoolClient, QueryResultRow } from 'pg';
  2   | 
  3   | /** Anything that can run SQL: a database handle or an open transaction. */
  4   | export interface Queryable {
  5   |   /** Runs a query and returns every row. */
  6   |   query<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<T[]>;
  7   |   /** Runs a query expected to return at most one row. Throws if it returns more. */
  8   |   queryOne<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<T | undefined>;
  9   |   /** Runs an insert, update or delete and returns the number of affected rows. */
  10  |   execute(sql: string, params?: unknown[]): Promise<number>;
  11  | }
  12  | 
  13  | type Runner = Pool | PoolClient;
  14  | 
  15  | async function runQuery<T extends QueryResultRow>(runner: Runner, sql: string, params: unknown[]): Promise<T[]> {
  16  |   const result = await runner.query<T>(sql, params);
  17  |   return result.rows;
  18  | }
  19  | 
  20  | async function runQueryOne<T extends QueryResultRow>(
  21  |   runner: Runner,
  22  |   sql: string,
  23  |   params: unknown[],
  24  | ): Promise<T | undefined> {
  25  |   const rows = await runQuery<T>(runner, sql, params);
  26  |   if (rows.length > 1) {
  27  |     throw new Error(`queryOne expected at most one row but got ${rows.length}: ${sql}`);
  28  |   }
  29  |   return rows[0];
  30  | }
  31  | 
  32  | async function runExecute(runner: Runner, sql: string, params: unknown[]): Promise<number> {
> 33  |   const result = await runner.query(sql, params);
      |                  ^ error: column "CardHolderName" of relation "AspNetUsers" does not exist
  34  |   return result.rowCount ?? 0;
  35  | }
  36  | 
  37  | class Transaction implements Queryable {
  38  |   constructor(private readonly client: PoolClient) {}
  39  | 
  40  |   query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  41  |     return runQuery<T>(this.client, sql, params);
  42  |   }
  43  | 
  44  |   queryOne<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  45  |     return runQueryOne<T>(this.client, sql, params);
  46  |   }
  47  | 
  48  |   execute(sql: string, params: unknown[] = []): Promise<number> {
  49  |     return runExecute(this.client, sql, params);
  50  |   }
  51  | }
  52  | 
  53  | /**
  54  |  * One eShop database. Always pass values as `params` ($1, $2, ...), never by string
  55  |  * concatenation. eShop's table names are capitalized, so quote them: `select * from "Catalog"`.
  56  |  */
  57  | export class Database implements Queryable {
  58  |   constructor(
  59  |     readonly name: string,
  60  |     private readonly pool: Pool,
  61  |   ) {}
  62  | 
  63  |   query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  64  |     return runQuery<T>(this.pool, sql, params);
  65  |   }
  66  | 
  67  |   queryOne<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  68  |     return runQueryOne<T>(this.pool, sql, params);
  69  |   }
  70  | 
  71  |   execute(sql: string, params: unknown[] = []): Promise<number> {
  72  |     return runExecute(this.pool, sql, params);
  73  |   }
  74  | 
  75  |   /**
  76  |    * Runs `work` in a transaction: commits if it resolves, rolls back if it throws. When Postgres
  77  |    * aborts it to end a deadlock or a serialization conflict, it is rolled back and run again, up
  78  |    * to `TRANSACTION_ATTEMPTS` times in all. So `work` may run more than once: keep it to SQL, with
  79  |    * no API calls, browser steps or other effects outside the transaction.
  80  |    */
  81  |   async transaction<R>(work: (tx: Queryable) => Promise<R>): Promise<R> {
  82  |     for (let attempt = 1; ; attempt++) {
  83  |       try {
  84  |         return await this.runTransaction(work);
  85  |       } catch (error) {
  86  |         if (attempt >= TRANSACTION_ATTEMPTS || !isRetryable(error)) throw error;
  87  |       }
  88  |     }
  89  |   }
  90  | 
  91  |   private async runTransaction<R>(work: (tx: Queryable) => Promise<R>): Promise<R> {
  92  |     const client = await this.pool.connect();
  93  |     try {
  94  |       await client.query('BEGIN');
  95  |       const result = await work(new Transaction(client));
  96  |       await client.query('COMMIT');
  97  |       return result;
  98  |     } catch (error) {
  99  |       await client.query('ROLLBACK');
  100 |       throw error;
  101 |     } finally {
  102 |       client.release();
  103 |     }
  104 |   }
  105 | }
  106 | 
  107 | /** How many times a transaction runs before a deadlock or serialization failure is thrown. */
  108 | const TRANSACTION_ATTEMPTS = 3;
  109 | 
  110 | /** Postgres error codes for a transaction aborted only because of another one: safe to run again. */
  111 | const RETRYABLE_CODES = new Set([
  112 |   '40P01', // deadlock_detected
  113 |   '40001', // serialization_failure
  114 | ]);
  115 | 
  116 | function isRetryable(error: unknown): boolean {
  117 |   return typeof error === 'object' && error !== null && 'code' in error && RETRYABLE_CODES.has(String(error.code));
  118 | }
  119 | 
```