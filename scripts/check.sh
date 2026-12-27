#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

cargo fmt --all -- --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked --workspace

# JavaScript que no pasa por el typecheck ni por el runner de pruebas.
for file in app/scripts/*.mjs app/scripts/lib/*.mjs app/public/*.js site/*.js; do
  node --check "$file"
done
bash -n contracts/rumbo-pass/scripts/demo_testnet.sh

cd app
pnpm typecheck
pnpm test
pnpm test:pg
pnpm build
