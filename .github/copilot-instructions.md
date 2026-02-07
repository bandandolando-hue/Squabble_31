# Copilot Instructions for Squabble

## Architecture Overview

**Squabble** is a Next.js 14 application with strict server-side security boundaries. The project uses:
- **Next.js App Router** (TypeScript) for UI and API routes
- **PostgreSQL** via `postgres` library (not Supabase SDK)
- **JWT-based authentication** (supports JWKS or HS256)
- **Path alias** `@/*` pointing to project root

**Key boundary**: Database operations are server-only. Client components access data exclusively through API routes.

## Directory Structure & Ownership

- `app/(ui)/` - UI routes and Server Components
- `app/api/` - API endpoint handlers (all server-side)
- `lib/auth.ts` - JWT verification and auth context extraction
- `lib/server-db.ts` - PostgreSQL connection pool (server-only)
- `scripts/` - Pre-commit security guards (read `SECURITY_CONTRACT.md` for enforcement)

## Critical Patterns

### 1. Server vs Client Code Enforcement
**Client components** (`app/(ui)/`) must NOT:
- Import `lib/server-db.ts`
- Directly access database
- Expose `SUPABASE_SERVICE_ROLE_KEY` or similar service secrets

**Server code** (`app/api/`) may:
- Import `lib/server-db.ts` and `lib/auth.ts`
- Execute SQL queries
- Access service role keys via environment

**Verification**: Run `npm run security:check` before commits. Guards check for:
1. `SUPABASE_SERVICE_ROLE_KEY` in app/lib code outside "server" markers
2. `server-db` imports in client code (outside `app/api/` and `'use server'` scopes)

### 2. Authentication Flow
- **Entry point**: `lib/auth.ts` exports `requireAuth(req: NextRequest)`
- **Token sources**: Cookie (name from `AUTH_COOKIE_NAME` env) or Bearer header
- **Verification**: JWKS URL (recommended) or HS256 secret from env
- **Output**: Returns `{ playerId }` (string UUID); throws `AuthError` on failure
- **Usage in API routes**: Extract `playerId` from `requireAuth()`, use to query database

Example (from `app/api/me/route.ts`):
```typescript
const { playerId } = await requireAuth(req);
const sql = getSql();
const rows = await sql`select * from players where id = ${playerId}::uuid`;
```

### 3. Database Access Pattern
- **Initialization**: `getSql()` returns singleton postgres client (connection pool: max 10, idle timeout 20s)
- **SQL style**: Uses `sql` template literals with automatic parameterization
- **Error handling**: Catch and return appropriate HTTP status codes (401 for auth, 404 for not found)

### 4. Runtime Configuration
- Set `export const runtime = "nodejs"` in API route handlers for Node.js runtime (not Edge)
- Enables `postgres` client usage (Edge requires different drivers)

## Environment Variables

**Required for auth**:
- `AUTH_JWKS_URL` or `AUTH_HS256_SECRET` (at least one)
- `AUTH_COOKIE_NAME` (optional, defaults to `squabble_auth`)
- `AUTH_ISSUER`, `AUTH_AUDIENCE` (optional JWT validation)

**Required for database**:
- `DATABASE_URL` (PostgreSQL connection string)

**Naming convention**: Secrets are unprefixed; public values use `NEXT_PUBLIC_` prefix.

## Development Workflow

| Command | Purpose |
|---------|---------|
| `npm run dev` | Start dev server (hot reload) |
| `npm run build` | Production build |
| `npm run lint` | TypeScript & ESLint checks |
| `npm run security:check` | Run pre-commit guards |

## Common Tasks

### Add a new API endpoint
1. Create `app/api/[resource]/route.ts`
2. Set `export const runtime = "nodejs"`
3. Use `requireAuth(req)` to get `playerId`
4. Call `getSql()` to execute queries
5. Return `Response.json()` or error status

### Query the database
- Use `getSql()` to get the postgres client
- Template literals: `` sql`select ... where id = ${value}` ``
- Handle errors: Auth errors return 401, missing data returns 404

### Add a client component
- Use `'use client'` directive at top of file
- Cannot directly import `lib/server-db.ts`
- Must call API routes via `fetch()` for data access

## References
- Security contract & enforcement: [SECURITY_CONTRACT.md](../SECURITY_CONTRACT.md)
- Next.js App Router: https://nextjs.org/docs/app
- JWT via jose library: https://github.com/panva/jose
- Postgres library: https://github.com/pimpathon/postgres
