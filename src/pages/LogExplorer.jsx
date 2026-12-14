import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { monitoringRequest } from '../lib/monitoringApi.js'
import { monitoringDiagnostic } from '../lib/monitoringDiagnostics.js'
import { createTraceExplorerStore } from '../lib/traceExplorer.js'
import { EMPTY_LOG_SEARCH, logFinding, logFreshness, logQuery } from '../lib/logExplorer.js'
import { useInvestigationView } from '../lib/investigationView.js'
import { TracePanel } from './ObservationExplorer.jsx'
import {
  InvestigationContext, InvestigationFindings, InvestigationMetrics, InvestigationState, InvestigationViewPicker,
} from '../components/MonitoringInvestigation.jsx'
import { InvestigationPanel } from '../components/InvestigationPanel.jsx'
import { RelatedInvestigations } from '../components/InvestigationNav.jsx'
import { InvestigationLearning, GlossaryTerm, Term } from '../components/MonitoringGlossary.jsx'
import LogCollection from './LogCollection.jsx'
import './Performance.css'
import './LogExplorer.css'

const SEVERITIES = ['TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL', 'UNKNOWN']
const date = value => value ? new Date(value).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : 'Unavailable'
const bucket = value => value ? new Date(value).toISOString().slice(5, 16).replace('T', ' ') : ''

export default function LogExplorer({ projectState, selectedProjectId, onSelectProject, filters, onFilters, initialSearch = {} }) {
  const project = !projectState.error && !projectState.loading
    ? (projectState.projects.find(item => item.id === selectedProjectId) || projectState.projects[0])?.id : null
  const [draft, setDraft] = useState({ ...EMPTY_LOG_SEARCH, ...initialSearch, service: filters.service || '' })
  const [search, setSearch] = useState(draft)
  const [paused, setPaused] = useState(true)
  const [state, setState] = useState({})
  const [view, setView] = useInvestigationView()
  const [selected, setSelected] = useState(null)
  const request = useRef(null)
  const trace = useMemo(() => createTraceExplorerStore({ historical: true }), [])
  const traceState = useSyncExternalStore(trace.subscribe, trace.getSnapshot, trace.getSnapshot)
  const query = logQuery(filters, search)
  const key = JSON.stringify([project, query])
  const closeLog = useCallback(() => setSelected(null), [])

  const load = useCallback(async cursor => {
    if (!project) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState(previous => ({ key, loading: true, data: previous.key === key ? previous.data : null }))
    try {
      const params = new URLSearchParams(query)
      if (cursor) params.set('cursor', cursor)
      const response = await monitoringRequest('/projects/' + encodeURIComponent(project) + '/logs?' + params, { signal: controller.signal })
      if (!Array.isArray(response?.rows) || !response.summary) throw new Error('Unexpected log response.')
      if (controller.signal.aborted) return
      setState(previous => ({
        key, data: cursor && previous.data ? { ...response, rows: [...previous.data.rows, ...response.rows] } : response,
      }))
    } catch (error) {
      if (!controller.signal.aborted) setState({ key, error })
    }
  }, [project, key, query])

  useEffect(() => {
    void load()
    return () => request.current?.abort()
  }, [load])
  useEffect(() => {
    if (paused || !project) return
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && state.key === key && !state.loading && !selected && !traceState.detail.traceId) {
        void load()
      }
    }, 30000)
    return () => clearInterval(timer)
  }, [paused, project, load, key, state.key, state.loading, selected, traceState.detail.traceId])
  useEffect(() => {
    trace.selectProject(project)
    return trace.cancel
  }, [trace, project])

  // Service belongs to the shared workspace context, so it follows the user to
  // other screens; the remaining fields describe this log search only.
  function apply(next) {
    closeLog(); setDraft(next); setSearch(next)
    if (next.service !== (filters.service || '')) onFilters({ ...filters, service: next.service })
  }
  return <>
    <LogExplorerView projectState={projectState} project={project} onProject={onSelectProject}
      filters={filters} onFilters={onFilters} draft={draft} onDraft={setDraft} search={search}
      onApply={apply} view={view} onView={setView} paused={paused} onPause={() => setPaused(!paused)}
      state={state.key === key ? state : { loading: !!project }} onRefresh={() => load()}
      onMore={cursor => { setPaused(true); void load(cursor) }}
      onSelect={record => setSelected({ project, key, record })}/>
    {selected?.project === project && selected?.key === key && <InvestigationPanel title="Log evidence" onClose={closeLog}>
      <LogRecordDetails record={selected.record} view={view} onTrace={id => { closeLog(); void trace.openTrace(id) }}
        onTraceLogs={id => apply({ ...EMPTY_LOG_SEARCH, traceId: id, service: '' })} onLeave={closeLog}/>
    </InvestigationPanel>}
    {traceState.projectId === project && traceState.detail.traceId && <TracePanel
      detail={traceState.detail} projectId={project} onClose={trace.closeTrace} onRetry={() => trace.openTrace(traceState.detail.traceId)}/>}
  </>
}

export function LogExplorerView({ projectState, project, onProject, filters, onFilters, draft = EMPTY_LOG_SEARCH, onDraft, search = draft, onApply,
  view = 'simple', onView, paused = true, onPause, state, onRefresh, onMore, onSelect }) {
  const data = state.data
  const error = state.error || (projectState.error ? new Error(projectState.error) : null)
  const table = useRef(null)
  const engineering = view === 'engineering'
  const finding = data && logFinding(data, filters.service)
  const errorTitle = error?.status === 404 ? 'Log Explorer is unavailable for this application'
    : [401, 403].includes(error?.status) ? 'Log access denied' : 'Log storage unavailable'
  return <div className="performance-page monitor-log-explorer">
    <header className="te-heading">
      <div><h1>Log Explorer</h1><p>Read what your application recorded, then open the request behind it.</p></div>
      <InvestigationViewPicker view={view} onView={onView}/>
    </header>
    <section className="ws-card perf-panel" aria-label="Log search">
      <InvestigationContext projects={projectState.projects} project={project} onProject={onProject} filters={filters} onFilters={onFilters}/>
      <form className="perf-controls" onSubmit={event => { event.preventDefault(); onApply(draft) }}>
        <label>Search logs<input type="search" value={draft.q} maxLength={120} placeholder={'Keywords or "exact phrase"'}
          onChange={event => onDraft({ ...draft, q: event.target.value })}/></label>
        <label>Severity<select value={draft.severity} onChange={event => onDraft({ ...draft, severity: event.target.value })}>
          <option value="">All severities</option>{SEVERITIES.map(level => <option key={level}>{level}</option>)}
        </select></label>
        <button type="submit" className="ws-primary" disabled={!project}>Search</button>
        <button type="button" className="ws-secondary" onClick={() => onApply(EMPTY_LOG_SEARCH)}>Reset search</button>
        {project && <button type="button" className="ws-secondary" disabled={state.loading} onClick={onRefresh}>Refresh</button>}
        {project && <button type="button" className="ws-secondary" aria-pressed={!paused} onClick={onPause}>{paused ? 'Refresh every 30s' : 'Stop auto-refresh'}</button>}
        <details className="obs-advanced" open={['service', 'version', 'traceId', 'eventCode', 'errorType'].some(name => search[name]) || undefined}><summary>Advanced filters</summary>
          <div className="perf-controls">
            {[['service', 'Service (exact)', 100], ['version', 'Application version', 17], ['traceId', 'Trace ID', 32], ['eventCode', 'Event code', 64], ['errorType', 'Error type', 24]].map(([name, label, length]) =>
              <label key={name}>{label}<input maxLength={length} value={draft[name] || ''} onChange={event => onDraft({ ...draft, [name]: event.target.value.trim() })}/></label>)}
          </div>
        </details>
      </form>
    </section>
    {(state.loading || projectState.loading) && !data && <InvestigationState loading/>}
    {error && <InvestigationState error={error} title={errorTitle} diagnostic={monitoringDiagnostic(error)} onRetry={onRefresh}>
      <p>{error.status === 404 ? 'Check the selected application and whether Log Explorer is enabled.' : 'Sign in with the account that owns this application.'}</p>
    </InvestigationState>}
    {!project && !projectState.loading && !error && <InvestigationState title="Select an application"><p>Register or select an application to view its logs.</p></InvestigationState>}
    {view === 'learning' && <InvestigationLearning topics={['Log', 'Log severity', 'Trace', 'Service', 'Telemetry', 'Instrumentation']} resource="logs">
      <p>Read a log in three steps: what happened (the event), where (the service) and when. If the log belongs to a trace, open it to see everything else that happened during the same request.</p>
    </InvestigationLearning>}
    {data && <>
      {!data.configured && <InvestigationState title="Log collection is off for this application">
        <p>Your application can keep running and sending traces. Logs are a separate switch, so nothing is recorded here until you turn them on.</p>
      </InvestigationState>}
      {data.configured && !data.summary.total && <InvestigationState title={data.available ? 'No logs match these filters' : 'No retained logs in this time range'}>
        {data.available ? <><p>Logs exist in this time range, but none match. Clear the filters or choose a longer time range.</p>
          <button type="button" className="ws-secondary" onClick={() => onApply(EMPTY_LOG_SEARCH)}>Clear search filters</button></>
          : <p>Collection is on, but no events arrived in this period. That can mean nothing was logged, or that the application is not set up to send logs yet. It does not show whether the application is running.</p>}
      </InvestigationState>}
      {data.summary.total > 0 && <>
        <InvestigationMetrics metrics={[
          { label: 'Matching logs', value: data.summary.total },
          { label: <Term name="Log severity">Errors and fatal logs</Term>, value: data.summary.errors },
          { label: 'Warnings', value: data.summary.warnings },
          { label: 'Last received', value: logFreshness(data) },
        ]}/>
        {finding && <InvestigationFindings findings={[finding]} onEvidence={() => table.current?.focus()}/>}
        <section className="ws-card perf-panel">
          <h2>When logs were recorded</h2>
          {data.trends.length > 1 ? <>
            <div className="monitor-log-chart"><ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.trends} accessibilityLayer><CartesianGrid stroke="var(--theme-border,#d9d1e4)" strokeDasharray="3 3"/>
                <XAxis dataKey="at" tickFormatter={bucket} stroke="var(--theme-muted,#645c70)" fontSize={11}/><YAxis allowDecimals={false} stroke="var(--theme-muted,#645c70)" fontSize={11} width={36}/>
                <Tooltip labelFormatter={date} contentStyle={{ background: 'var(--theme-surface,#fff)', color: 'var(--theme-text,#272034)', borderColor: 'var(--theme-border,#d9d1e4)' }}/>
                <Area dataKey="count" name="Logs" stroke="#aa85f4" fill="#aa85f4" fillOpacity={0.16}/>
              </AreaChart></ResponsiveContainer></div>
            <details><summary>View chart data (logs per {data.bucket}, UTC)</summary><table className="te-table"><thead><tr><th>UTC {data.bucket}</th><th>Logs</th></tr></thead>
              <tbody>{data.trends.map(point => <tr key={point.at}><td>{date(point.at)}</td><td>{point.count}</td></tr>)}</tbody></table></details>
          </> : <p>{data.trends[0]?.count ?? data.summary.total} logs in one recorded time bucket. More buckets are needed to show a trend.</p>}
          <p className="monitor-log-services">Services: {data.services.map(item => <button type="button" key={item.service_name} className="ws-secondary obs-small"
            aria-pressed={filters.service === item.service_name} title={`Show only ${item.service_name}`}
            onClick={() => onApply({ ...search, service: filters.service === item.service_name ? '' : item.service_name })}>{item.service_name} ({item.count})</button>)}</p>
        </section>
      </>}
      {!!data.rows.length && <section className="ws-card perf-panel" ref={table} tabIndex={-1} aria-label="Recorded log evidence">
        <h2>Recorded events</h2>
        <div className="te-table-wrap"><table className="te-table">
          <thead><tr><th>Time (UTC)</th><th>Severity</th><th>Service</th><th>Event</th>
            {engineering ? <><th>Version</th><th>Fields</th><th>Trace ID</th></> : <th>Trace</th>}</tr></thead>
          <tbody>{data.rows.map(record => <tr key={record.id}>
            <td>{date(record.occurred_at)}</td><td><span className={'monitor-severity ' + record.severity.toLowerCase()}>{record.severity}</span></td><td>{record.service_name}</td>
            <td><button type="button" className="ws-secondary obs-small" onClick={() => onSelect(record)}>{record.message || record.event_code}</button></td>
            {engineering ? <><td>{record.service_version || '—'}</td><td><code>{fieldSummary(record.attributes) || '—'}</code></td><td><code>{record.trace_id ? record.trace_id.slice(0, 12) + '…' : 'No trace context'}</code></td></>
              : <td>{record.trace_id ? 'Linked to a request' : 'No trace context'}</td>}
          </tr>)}</tbody>
        </table></div>
        {data.next_cursor && <button type="button" className="ws-secondary" disabled={state.loading} onClick={() => onMore(data.next_cursor)}>Load more events</button>}
      </section>}
      {engineering && <details className="perf-coverage"><summary>Coverage and timestamps</summary>
        <p>{date(data.window.start)} to {date(data.window.end)}. Results cover retained records that match these filters. Retention, producer delivery and instrumentation can affect coverage. Background logs can have no trace IDs.</p>
        <p>{data.summary.unknown ?? 0} matching records have unknown severity. {data.storage && `${data.storage.retained_rows} of ${data.storage.row_limit} stored records used.`} Missing telemetry doesn’t establish zero application activity.</p>
      </details>}
      <LogCollection key={project} project={project} configured={data.configured} onChanged={onRefresh}/>
    </>}
  </div>
}

const fieldSummary = attributes => Object.entries(attributes || {}).map(([name, value]) => `${name}=${value}`).join(' ')

export function LogRecordDetails({ record, view, onTrace, onTraceLogs, onLeave }) {
  const route = record.attributes?.route
  return <>
    <p>{record.message || 'No message was collected for this event. The event name below is what the application recorded.'}</p>
    <dl className="monitor-details">
      <dt>Event</dt><dd>{record.event_code}</dd><dt>Severity</dt><dd>{record.severity}</dd>
      <dt>Service</dt><dd>{record.service_name}</dd><dt>Environment</dt><dd>{record.environment || 'Unavailable'}</dd>
      <dt>Recorded at</dt><dd>{date(record.occurred_at)}</dd>
    </dl>
    {record.trace_id ? <p><button type="button" className="ws-secondary" onClick={() => onTrace(record.trace_id)}>Open related trace</button>{' '}
      {onTraceLogs && <button type="button" className="ws-secondary" onClick={() => onTraceLogs(record.trace_id)}>Other logs from this request</button>}</p>
      : <p>This log has no trace context. Background logs can still be searched.</p>}
    {view === 'learning' && <><GlossaryTerm name="Log severity"/><GlossaryTerm name="Trace"/><GlossaryTerm name="Application version"/></>}
    <details open={view === 'engineering' || undefined}><summary>Technical information</summary>
      <dl className="monitor-details">
        {Object.entries(record.attributes || {}).map(([name, value]) => <div key={name} style={{ display: 'contents' }}><dt>{name}</dt><dd><code>{String(value)}</code></dd></div>)}
        <dt>Error type</dt><dd>{record.error_type || 'Unavailable'}</dd>
        <dt>Version</dt><dd>{record.service_version || 'Unavailable'}</dd>
        <dt>Severity number</dt><dd>{record.severity_number}</dd>
        <dt>Trace ID</dt><dd><code>{record.trace_id || 'Unavailable'}</code></dd>
        <dt>Span ID</dt><dd><code>{record.span_id || 'Unavailable'}</code></dd>
        <dt>Observed time</dt><dd>{date(record.observed_at)}</dd><dt>Received time</dt><dd>{date(record.received_at)}</dd>
      </dl>
    </details>
    <RelatedInvestigations beforeNavigate={onLeave} links={[
      route && { page: 'API & Endpoint Explorer', reason: `Response times for ${route}`, context: { filters: { service: record.service_name, endpoint: route } } },
      { page: 'Application Performance', reason: `How ${record.service_name} performed`, context: { filters: { service: record.service_name } } },
      record.severity_number >= 17 && { page: 'Error Explorer', reason: 'Recorded failures in the same service', context: { filters: { service: record.service_name } } },
    ]}/>
  </>
}
