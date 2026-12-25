# Readies a copy of the code before each agent. Quick when nothing changed.
set -euo pipefail
pnpm install --frozen-lockfile --prefer-offline
