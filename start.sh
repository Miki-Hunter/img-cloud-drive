#!/bin/sh
set -eu
cd "$(dirname "$0")"
npm ci --prefix backend --no-fund --no-audit
npm ci --prefix frontend --no-fund --no-audit
npm run build --prefix frontend
exec node backend/src/index.js
