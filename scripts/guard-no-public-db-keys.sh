#!/bin/bash
# Guard against public database keys in code

echo "Checking for public database keys..."

# Check for potential public database key exposure
if grep -r "SUPABASE_SERVICE_ROLE_KEY" --include="*.tsx" --include="*.ts" --include="*.jsx" --include="*.js" app/ lib/ 2>/dev/null | grep -v "server"; then
  echo "ERROR: Found SUPABASE_SERVICE_ROLE_KEY in client code!"
  exit 1
fi

echo "✓ No public database keys found"
exit 0
