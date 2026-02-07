#!/bin/bash
# Guard against Supabase server imports in client code

echo "Checking for Supabase imports in client code..."

# Check for server-db imports in client code
if grep -r "from.*['\"].*server-db" --include="*.tsx" --include="*.ts" --include="*.jsx" --include="*.js" app/ 2>/dev/null | grep -v "api/" | grep -v "use server"; then
  echo "ERROR: Found server-db imports in client code!"
  exit 1
fi

echo "✓ No Supabase server imports in client code"
exit 0
