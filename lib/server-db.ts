import postgres from "postgres";

type SqlClient = ReturnType<typeof postgres>;

let sqlClient: SqlClient | null = null;

export function getSql(): SqlClient {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set");

  if (sqlClient) return sqlClient;

  sqlClient = postgres(databaseUrl, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  return sqlClient;
}

// Server-side database utilities
// Only import this file from server-side code (API routes, Server Components)
