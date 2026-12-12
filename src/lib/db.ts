import "server-only";

import { Pool } from "@neondatabase/serverless";

/**
 * Neon Postgres access for this app's own data (responses, matches, settings).
 * Ported from dsc-hunt's `@dsc-hunt/db`. Auth stays on the club Supabase project.
 *
 * Always use positional `$1`, `$2` placeholders - never interpolate values into SQL.
 */

/**
 * Fail fast instead of hanging when no connection is available. Enforced by
 * the client, so it works through Neon's pooler.
 */
const CONNECTION_TIMEOUT_MS = 5_000;

/**
 * Longest any statement in a transaction may run, including waiting on a row
 * lock. Set with `SET LOCAL` per transaction, because Neon's pooler
 * (transaction mode) ignores session-level settings.
 */
const TRANSACTION_STATEMENT_TIMEOUT = "15s";

let _pool: Pool | null = null;

/** Lazy singleton, so importing this module never needs DATABASE_URL (builds, tests). */
function getPool(): Pool {
  if (_pool) return _pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  _pool = new Pool({ connectionString, connectionTimeoutMillis: CONNECTION_TIMEOUT_MS });
  return _pool;
}

export type Params = ReadonlyArray<unknown>;

export interface Queryable {
  query<T>(text: string, params?: Params): Promise<T[]>;
}

/** Run a parameterized query and return the rows. */
export async function query<T>(text: string, params?: Params): Promise<T[]> {
  const result = await getPool().query(text, params as unknown[]);
  return result.rows as T[];
}

/** Run a query and return the first row, or null if there are none. */
export async function queryOne<T>(text: string, params?: Params): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/**
 * Run work in one transaction: everything commits together or nothing does.
 * Throwing inside `callback` rolls back and rethrows.
 */
export async function withTransaction<T>(callback: (tx: Queryable) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  const tx: Queryable = {
    async query<R>(text: string, params?: Params): Promise<R[]> {
      const result = await client.query(text, params as unknown[]);
      return result.rows as R[];
    },
  };

  try {
    await client.query("BEGIN");
    await client.query(`SET LOCAL statement_timeout = '${TRANSACTION_STATEMENT_TIMEOUT}'`);
    const result = await callback(tx);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        "Transaction failed and rollback also failed"
      );
    }
    throw error;
  } finally {
    client.release();
  }
}

/** Postgres error fields we branch on (unique/check violations). */
export interface PgError extends Error {
  code?: string;
  constraint?: string;
}

export function isPgError(error: unknown, code: string): error is PgError {
  return error instanceof Error && (error as PgError).code === code;
}

export const PG_UNIQUE_VIOLATION = "23505";
export const PG_CHECK_VIOLATION = "23514";
