import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL is not set. Add it to web/.env.local before starting the app."
  );
}

function parseConnectionSslOptions(url: string): {
  isLocalDb: boolean;
  sslDisabled: boolean;
} {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const isLocalDb =
      host === "" ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1";
    const sslDisabled =
      parsed.searchParams.get("sslmode")?.toLowerCase() === "disable";
    return { isLocalDb, sslDisabled };
  } catch {
    return {
      isLocalDb: false,
      sslDisabled: /(?:[?&])sslmode=disable(?:&|$)/i.test(url),
    };
  }
}

const { isLocalDb, sslDisabled } = parseConnectionSslOptions(connectionString);

const globalForDb = globalThis as unknown as {
  pgClient: ReturnType<typeof postgres> | undefined;
};

export const pgClient =
  globalForDb.pgClient ??
  postgres(connectionString, {
    prepare: false,
    max: process.env.NODE_ENV === "production" ? 5 : 10,
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: isLocalDb || sslDisabled ? false : "require",
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.pgClient = pgClient;
}

export const db = drizzle(pgClient, { schema });
