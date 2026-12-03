#!/usr/bin/env bash
# Copies ../shared/*.ts into each function folder so `supabase functions deploy` bundles them.
set -euo pipefail
cd "$(dirname "$0")"
for fn in parse-document assistant transcribe cloud-backup; do
  [ -d "functions/$fn" ] || continue
  mkdir -p "functions/$fn/shared"
  find ../shared -maxdepth 1 -name '*.ts' -exec cp {} "functions/$fn/shared/" \;
done
echo "shared files synced"
