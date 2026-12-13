import { monitoringRequest } from './monitoringApi.js'
import { monitoringDiagnostic } from './monitoringDiagnostics.js'
export const initialInvestigation = { range: '24h', service: '', environment: '', endpoint: '', method: '', status: '', min_duration: '' }
export function investigationParams(filters, now = Date.now()) {
  const hours = { '15m': .25, '1h': 1, '24h': 24, '7d': 168 }[filters.range] || 24
  const params = new URLSearchParams({ start: new Date(now - hours * 3600000).toISOString(), end: new Date(now).toISOString() })
  for (const key of ['service','environment','endpoint','method','status','min_duration','trace_id','span_id']) if (filters[key] !== '' && filters[key] != null) params.set(key, filters[key])
  return params
}
export const milliseconds = value => value == null ? 'Unknown' : `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })} ms`
export function createInvestigationStore({ request = monitoringRequest, now = Date.now } = {}) {
  let state = { projectId: null, loading: false, error: '', diagnostic: null, report: null, spans: [], nextCursor: null, loadedAt: null, comparison: null }
  let version = 0, controller, query
  const listeners = new Set()
  const update = patch => { state = { ...state, ...patch }; listeners.forEach(fn => fn()) }
  const cancel = () => { version++; controller?.abort() }
  async function load(projectId, filters = initialInvestigation, more = false) {
    if (!projectId || more && !state.nextCursor) return
    cancel(); const generation = version; controller = new AbortController()
    const signal = controller.signal
    if (!more) query = investigationParams(filters, now())
    const params = new URLSearchParams(query)
    if (more) params.set('cursor', state.nextCursor)
    update({ projectId, loading: true, error: '', diagnostic: null, ...(more ? {} : { report: null, spans: [], nextCursor: null, loadedAt: null, comparison: null }) })
    try {
      const path = `/projects/${encodeURIComponent(projectId)}`
      const [page, report, comparison] = await Promise.all([
        request(`${path}/search?${params}`, { signal }),
        more ? Promise.resolve(state.report) : request(`${path}/performance?${query}`, { signal }),
        more ? Promise.resolve(state.comparison) : filters.compare && filters.range !== '7d' ? (() => {
          const previous = new URLSearchParams(query)
          const end = Date.parse(query.get('start')), duration = Date.parse(query.get('end')) - end
          previous.set('end', new Date(end).toISOString()); previous.set('start', new Date(end-duration).toISOString())
          return request(`${path}/performance?${previous}`, { signal })
        })() : Promise.resolve(null),
      ])
      if (generation !== version || signal.aborted) return
      if (!Array.isArray(page.spans) || page.spans.length > 100 || !report?.summary || !Array.isArray(report.endpoints) || !Array.isArray(report.trends)) throw new Error('Invalid investigation response')
      update({ loading: false, report, comparison, spans: page.spans, nextCursor: page.next_cursor || null, loadedAt: now() })
    } catch (error) {
      if (generation !== version || signal.aborted) return
      update({ loading: false, error: error.message || 'Investigation unavailable', diagnostic: monitoringDiagnostic(error) })
    }
  }
  return { getSnapshot: () => state, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) }, load, cancel }
}
