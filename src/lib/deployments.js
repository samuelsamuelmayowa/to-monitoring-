import { OTLP_URL } from './otelSetup.js'

export const DEPLOYMENT_RANGES = [['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days']]
export const COMPARISON_WINDOWS = [['15m', '15 minutes'], ['1h', '1 hour'], ['6h', '6 hours'], ['24h', '24 hours']]
export const STATUS = {
  started: { label: 'In progress', tone: 'pending' }, succeeded: { label: 'Succeeded', tone: 'good' },
  failed: { label: 'Failed', tone: 'bad' }, rolled_back: { label: 'Rolled back', tone: 'bad' },
}
export const deploymentsUrl = (traces = OTLP_URL) => traces.replace(/\/v1\/traces$/, '/v1/deployments')

export function deploymentQuery(range, filters, status, cursor) {
  const params = new URLSearchParams({ range, limit: '50' })
  for (const [key, value] of Object.entries({ environment: filters.environment, service: filters.service, status, cursor })) if (value) params.set(key, value)
  return params.toString()
}

export function rollout(row) {
  if (!row.finished_at) return 'Not finished'
  const seconds = Math.round((Date.parse(row.finished_at) - Date.parse(row.started_at)) / 1000)
  return seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`
}

// Other screens search back from now, so pick the shortest range that still
// includes the start of the comparison.
export function rangeCovering(start, now = Date.now()) {
  const age = now - Date.parse(start)
  return [['15m', 900000], ['1h', 3600000], ['24h', 86400000]].find(([, length]) => age <= length)?.[0] ?? '7d'
}

// One row per service, positioned by time, so releases that overlap are visible.
export function timeline(rows) {
  const times = rows.map(row => Date.parse(row.started_at))
  const first = Math.min(...times), span = Math.max(...times) - first
  const services = new Map()
  for (const row of rows) {
    if (!services.has(row.service_name)) services.set(row.service_name, [])
    services.get(row.service_name).push({ row, at: span ? (Date.parse(row.started_at) - first) / span * 100 : 50 })
  }
  return { first: new Date(first).toISOString(), last: new Date(first + span).toISOString(), services: [...services].sort(([a], [b]) => a.localeCompare(b)) }
}

export const DEPLOY_ENV = `MONITORING_DEPLOYMENTS_ENDPOINT=${deploymentsUrl()}
MONITORING_DEPLOYMENTS_KEY=YOUR_PROJECT_SECRET
OTEL_SERVICE_NAME=shopping-api
OTEL_DEPLOYMENT_ENVIRONMENT=production`
export const DEPLOY_COMMANDS = `node record-deployment.cjs --id "$BUILD_ID" --status started --version 1.4.0 --commit "$COMMIT_SHA"
# ... your existing release steps ...
node record-deployment.cjs --id "$BUILD_ID" --status succeeded --version 1.4.0 --commit "$COMMIT_SHA"`
export const DEPLOY_JSON = `POST ${deploymentsUrl()}
x-to-project-key: YOUR_PROJECT_SECRET
content-type: application/json

{
  "deployment_id": "build-1042",
  "service": "shopping-api",
  "environment": "production",
  "status": "succeeded",
  "version": "1.4.0",
  "commit": "0123abc"
}`
