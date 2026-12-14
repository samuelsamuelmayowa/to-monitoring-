// Local Phase 2B frontend. Pair with the backend's disposable stack:
//   node tools/monitoring-db-tests/local-stack.cjs   (API on 127.0.0.1:8000)
//   node scripts/dev-phase2b.mjs                     (UI on localhost:5173)
// Flags are set for this process only; no .env file or hosted setting changes.
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

Object.assign(process.env, {
  LOCAL_API_URL: 'http://127.0.0.1:8000',
  VITE_MONITORING_API_BASE_URL: '/api/monitoring',
  VITE_MONITORING_OBSERVABILITY_ENABLED: 'true',
  VITE_MONITORING_LOG_EXPLORER_ENABLED: 'true',
  VITE_MONITORING_SERVICE_MAP_ENABLED: 'true',
  VITE_MONITORING_DEPLOYMENTS_ENABLED: 'true',
})
const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
await server.listen()
server.printUrls()
