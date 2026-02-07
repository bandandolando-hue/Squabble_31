# Security Contract

## Database Access Rules

### Server-Only Database Access
- All database operations MUST use server-side code only
- `lib/server-db.ts` contains server-side database utilities
- NEVER import `server-db.ts` in client components

### Environment Variables
- `SUPABASE_SERVICE_ROLE_KEY` is server-only
- Public keys should use `NEXT_PUBLIC_` prefix
- Never expose service role keys in client code

## Pre-commit Checks
Run these scripts before committing:
```bash
./scripts/guard-no-public-db-keys.sh
./scripts/guard-no-supabase-imports-in-client.sh
```

## Client vs Server Code
- API routes (`app/api/`) - Server-side only
- Server Components - Can access server-db
- Client Components - Must use API routes for data access
