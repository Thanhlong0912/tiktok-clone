#!/usr/bin/env bash
# The app against a Supabase running on this computer (needs Docker). Nothing it
# does reaches staging or production, and every email it sends can be read at
# http://127.0.0.1:54324.
#
#   npm run dev:local              the app on port 3000
#   npm run dev:local -- -p 3100   any other `next dev` option
set -euo pipefail
cd "$(dirname "$0")/.."

supabase status >/dev/null 2>&1 || supabase start
supabase migration up --local

eval "$(supabase status -o env 2>/dev/null | grep -E '^(API_URL|ANON_KEY)=')"
# Real variables win over every .env file.
export NEXT_PUBLIC_SUPABASE_URL="$API_URL"
export NEXT_PUBLIC_SUPABASE_ANON_KEY="$ANON_KEY"
export NEXT_PUBLIC_SUPABASE_LEGACY_ANON_KEY="$ANON_KEY"
export NEXT_PUBLIC_SUPABASE_BUCKET=media
export NEXT_PUBLIC_SUPABASE_REGION=local
export NEXT_PUBLIC_PLACEHOLDER_DEAFULT_IMAGE_ID=placeholder-avatar.png
export NEXT_PUBLIC_MEDIA_BASE_URL= NEXT_PUBLIC_SENTRY_DSN= NEXT_PUBLIC_TURNSTILE_SITE_KEY=

exec npx next dev "$@"
