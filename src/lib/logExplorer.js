import { windowText } from './findings.js'

export const EMPTY_LOG_SEARCH = Object.freeze({ q: '', severity: '', service: '', version: '', traceId: '', eventCode: '', errorType: '' })

export function logFinding(report, service) {
  const { errors, total } = report.summary
  if (!errors || !total) return null
  return {
    title: errors >= 5 ? 'Repeated error logs recorded' : 'Error logs recorded',
    priority: errors >= 5 ? 'Review soon' : 'Review',
    evidence: errors + ' of ' + total + ' matching logs have error or fatal severity.',
    scope: service || 'Selected application and filters',
    window: windowText(report.window),
    impact: 'An error can mean a request or background task did not finish as expected.',
    limit: 'Severity comes from the application. This evidence does not establish an outage or a root cause.',
    next: 'Open an error log, then its related trace when one is available.',
    action: 'Inspect the matching logs',
  }
}

// Relative age of the newest stored log, so "quiet" is easy to notice.
export function logFreshness(report) {
  const at = Date.parse(report.latest_received_at)
  if (!Number.isFinite(at)) return 'Never'
  const minutes = Math.max(0, Math.round((Date.parse(report.window.end) - at) / 60000))
  if (minutes < 1) return 'Under a minute ago'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 2880) return `${Math.round(minutes / 60)} h ago`
  return `${Math.round(minutes / 1440)} days ago`
}

export function logQuery(filters, search, cursor) {
  const params = new URLSearchParams({ range: filters.range, limit: '50' })
  for (const [key, value] of Object.entries({
    environment: filters.environment, service: filters.service,
    version: search.version, severity: search.severity, trace_id: search.traceId, event_code: search.eventCode,
    error_type: search.errorType, q: search.q, cursor,
  })) if (value) params.set(key, value)
  return params.toString()
}
