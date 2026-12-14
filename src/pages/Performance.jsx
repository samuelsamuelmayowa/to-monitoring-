import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Activity, ArrowRight, RefreshCw } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts'
import { createInvestigationStore, initialInvestigation, milliseconds } from '../lib/investigation.js'
import { createTraceExplorerStore } from '../lib/traceExplorer.js'
import { TracePanel } from './ObservationExplorer'
import './Performance.css'
import MonitoringError from '../components/MonitoringError.jsx'
import { telemetryEmptyState } from '../lib/monitoringDiagnostics.js'
import { performanceFindings } from '../lib/findings.js'
import { useInvestigationView } from '../lib/investigationView.js'
import { InvestigationFindings, InvestigationViewPicker } from '../components/MonitoringInvestigation.jsx'
import { InvestigationLearning, Term } from '../components/MonitoringGlossary.jsx'
import { RelatedInvestigations } from '../components/InvestigationNav.jsx'

// What to read first. Engineering View shows every metric.
const SIMPLE_METRICS = new Set(['Recorded requests', 'Average response', 'P95 response', 'HTTP server error rate'])
const METRIC_TERMS = { 'Requests / minute': 'Throughput', 'Average response': 'Latency', 'Median (P50)': 'P50', 'P95 response': 'P95', 'P99 response': 'P99', 'HTTP server error rate': 'Error rate' }
const LESSONS = {
  performance: [['Latency', 'P95', 'Throughput', 'Error rate', 'HTTP status codes'], 'Read this page in three steps: how many requests were recorded, how long most of them took, and how many failed. Then open one request that looks wrong.'],
  endpoints: [['API', 'Endpoint', 'HTTP status codes', 'P95', 'Error rate'], 'Each row is one kind of request your application handles. Sort by slowest or by most errors, then open a row to see individual requests.'],
  traces: [['Trace', 'Span', 'Telemetry', 'Latency', 'Instrumentation'], 'A trace is the story of one request. Open one and look for the longest bar, or for the first step marked as an error.'],
}

export default function Performance({ projectState, selectedProjectId, onSelectProject, filters, onFilters, mode = 'performance', onNavigate, onRelatedLogs, initialTrace }) {
  const store = useMemo(() => createInvestigationStore(), [])
  const trace = useMemo(() => createTraceExplorerStore({ historical: true }), [])
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const traceState = useSyncExternalStore(trace.subscribe, trace.getSnapshot, trace.getSnapshot)
  const [autoRefresh, setAutoRefresh] = useState(false)
  const [view, setView] = useInvestigationView()
  const currentId = !projectState.loading && !projectState.error ? (projectState.projects.find(p => p.id === selectedProjectId)?.id || projectState.projects[0]?.id) : null
  const [draft, setDraft] = useState(filters)
  useEffect(() => { if (currentId && !projectState.error) void store.load(currentId, filters); return store.cancel }, [store, currentId, filters, projectState.error])
  useEffect(() => {
    if (!autoRefresh || !currentId) return
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void store.load(currentId, filters) }, 60000)
    return () => clearInterval(timer)
  }, [autoRefresh, store, currentId, filters])
  useEffect(() => {
    trace.selectProject(currentId)
    // Arriving from a related log, connection or deployment opens its trace once.
    if (currentId && initialTrace) void trace.openTrace(initialTrace)
    return trace.cancel
  }, [trace, currentId, initialTrace])
  const visible = state.projectId === currentId && !projectState.error ? state : { spans: [], report: null }
  return <PerformanceView view={view} onView={setView} onSearch={patch => { const next = { ...filters, ...patch }; setDraft(next); onFilters(next) }} state={visible} projectState={projectState} currentId={currentId} mode={mode} draft={draft}
    onGlobal={(key,value)=>{const next={...filters,[key]:value};setDraft(next);onFilters(next)}}
    onDraft={(key, value) => setDraft(previous => ({ ...previous, [key]: value }))}
    onApply={() => onFilters({ ...draft })} onReset={() => { setDraft(initialInvestigation); onFilters({ ...initialInvestigation }) }}
    onSelect={onSelectProject} autoRefresh={autoRefresh} onAutoRefresh={setAutoRefresh}
    onRefresh={() => store.load(currentId, filters)} onMore={() => store.load(currentId, filters, true)}
    onEndpoint={row => { const next = { ...filters, endpoint: row.http_route || '', service: row.service_name, method: row.http_method }; setDraft(next); onFilters(next); if(mode === 'performance') onNavigate?.('API & Endpoint Explorer') }}
    onTrace={id => trace.openTrace(id)} detail={traceState.projectId === currentId ? traceState.detail : {}}
    onCloseTrace={trace.closeTrace} onRelatedLogs={onRelatedLogs} onExploreTraces={()=>onNavigate?.('Trace Explorer')}/>
}

export function PerformanceView({ state, projectState, currentId, mode = 'performance', draft = initialInvestigation, onDraft, onGlobal, onApply, onReset, onSelect, autoRefresh, onAutoRefresh, onRefresh, onMore, onEndpoint, onTrace, detail = {}, onCloseTrace, onRelatedLogs, onExploreTraces, view = 'simple', onView, onSearch }) {
  const [sort, setSort] = useState('requests')
  const [page, setPage] = useState(0)
  const [text, setText] = useState('')
  const summary = state.report?.summary
  const emptyState = telemetryEmptyState(projectState.statuses?.[currentId])
  const endpoints = [...(state.report?.endpoints || [])].filter(row => `${row.service_name} ${row.http_method} ${row.http_route || ''}`.toLowerCase().includes(text.toLowerCase()))
    .sort((a,b) => Number(b[sort]) - Number(a[sort]) || `${a.service_name}${a.http_route}`.localeCompare(`${b.service_name}${b.http_route}`))
  const metrics = summary ? [
    ['Recorded requests', summary.requests, 'Captured HTTP server spans; sampling may omit requests.'],
    ['Requests / minute', Number(summary.requests_per_minute).toFixed(2), 'Captured requests divided by the entire selected interval.'],
    ['Average response', milliseconds(summary.average_ms), 'Mean elapsed request time.'],
    ['Median (P50)', milliseconds(summary.p50_ms), 'Half of recorded requests completed within this time.'],
    ['P95 response', milliseconds(summary.p95_ms), 'About 95% of recorded requests completed within this time.'],
    ['P99 response', milliseconds(summary.p99_ms), 'About 99% of recorded requests completed within this time. Small samples are less reliable.'],
    ['Maximum response', milliseconds(summary.maximum_ms), 'Slowest recorded request in this interval.'],
    ['HTTP server error rate', summary.server_error_rate == null ? 'Unknown' : `${(summary.server_error_rate * 100).toFixed(2)}%`, 'Recorded HTTP 5xx responses divided by all recorded requests.'],
  ].filter(([label]) => view === 'engineering' || SIMPLE_METRICS.has(label)) : []
  const findings = summary ? performanceFindings({ ...state.report, window: state.report.window }, draft) : []
  // Findings lead to the matching requests through the filters this page already has.
  function investigate(finding) {
    onSearch?.({ status: finding.key === 'errors' ? '5xx' : finding.key === 'rejected' ? '4xx' : '', min_duration: finding.key === 'slow' ? String(Math.floor(summary.p95_ms)) : '',
      ...(finding.target?.http_route && { endpoint: finding.target.http_route, method: finding.target.http_method, service: finding.target.service_name }) })
    if (mode !== 'traces') onExploreTraces?.()
  }
  return <div className="performance-page">
    <header className="te-heading"><div><span className="ws-badge ws-purple"><Activity size={14}/>Performance intelligence</span><h1>{mode === 'endpoints' ? 'API & Endpoint Explorer' : mode === 'traces' ? 'Trace Explorer' : 'Application Performance'}</h1><p>{mode === 'performance' ? 'How quickly and reliably recorded requests were answered.' : mode === 'endpoints' ? 'Compare normalized endpoints and investigate one request path.' : 'Find a request and inspect its recorded execution timeline.'}</p></div><div className="monitor-view-tools"><InvestigationViewPicker view={view} onView={onView}/><button className="ws-secondary" disabled={state.loading || !currentId} onClick={onRefresh}><RefreshCw size={16}/>Refresh</button></div></header>
    <form className="ws-card perf-controls" onSubmit={e => { e.preventDefault(); setPage(0); onApply() }} aria-label="Historical investigation filters">
      <label>Application<select value={currentId || ''} onChange={e => onSelect(e.target.value)}>{projectState.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Time range<select value={draft.range} onChange={e => onGlobal ? onGlobal('range',e.target.value) : onDraft('range',e.target.value)}>{[['15m','Last 15 minutes'],['1h','Last hour'],['24h','Last 24 hours'],['7d','Last 7 days']].map(([v,label]) => <option key={v} value={v}>{label}</option>)}</select></label>
      <label>Environment<select value={draft.environment} onChange={e => onGlobal ? onGlobal('environment',e.target.value) : onDraft('environment',e.target.value)}><option value="">All captured environments</option>{['development','staging','production','test'].map(v => <option key={v}>{v}</option>)}</select></label>
      <details className="perf-advanced"><summary>Advanced filters</summary><div className="perf-controls">
      {[['service','Service (exact)',100],['endpoint','Normalized endpoint (exact)',180],...(mode === 'traces' ? [['trace_id','Trace ID',32],['span_id','Span ID',16]] : [])].map(([key,label,max]) => <label key={key}>{label}<input maxLength={max} value={draft[key] || ''} onChange={e => onDraft(key,e.target.value)}/></label>)}
      <label>HTTP method<select value={draft.method} onChange={e => onDraft('method',e.target.value)}><option value="">All methods</option>{['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].map(v => <option key={v}>{v}</option>)}</select></label>
      <label>HTTP status<select value={draft.status} onChange={e => onDraft('status',e.target.value)}><option value="">All statuses</option>{['2xx','3xx','4xx','5xx','error','unknown'].map(v => <option key={v}>{v}</option>)}</select></label>
      <label>Minimum duration (ms)<input type="number" min="0" max="86400000" value={draft.min_duration} onChange={e => onDraft('min_duration',e.target.value)}/></label>
      <button className="ws-secondary" type="submit" disabled={state.loading}>Search history</button><button className="ws-secondary" type="button" onClick={onReset}>Reset</button>
      <label className="perf-checkbox"><input type="checkbox" checked={autoRefresh || false} onChange={e => onAutoRefresh(e.target.checked)}/>Refresh every minute</label>
      <label className="perf-checkbox"><input type="checkbox" checked={draft.compare || false} disabled={draft.range === '7d'} onChange={e => onDraft('compare', e.target.checked)}/>Compare previous period (up to 24h)</label></div></details>
    </form>
    <p className="perf-freshness" role="status">{state.loading ? 'Querying stored telemetry…' : state.loadedAt ? `Updated ${new Date(state.loadedAt).toLocaleString()} · Refresh to include newer arrivals` : 'No results loaded'}</p>
    {projectState.error && <p className="ws-error" role="alert">{projectState.error}</p>}
    {!currentId && <section className="ws-card te-state"><h2>Register an application first</h2><p>Use Applications to connect your service.</p></section>}
    {state.error && <MonitoringError message={state.error} diagnostic={state.diagnostic} onRetry={onRefresh} retryLabel="Retry investigation"/>}
    {view === 'learning' && <InvestigationLearning topics={LESSONS[mode][0]}><p>{LESSONS[mode][1]}</p></InvestigationLearning>}
    {summary && <>
      {mode === 'endpoints' && <section className="ws-card perf-panel"><h2>{draft.endpoint ? `Endpoint: ${draft.method || ''} ${draft.endpoint}` : 'Endpoint overview'}</h2><p>{state.report.endpoint_count} observed endpoint groups · {summary.requests} captured requests. Select a normalized route below to focus its history and traces.</p><details><summary>Understand HTTP outcomes</summary><p>2xx/3xx: completed or redirected responses. 304: cached resource unchanged. 401: authentication required. 403: authorization denied. Other 4xx: request/client errors. 5xx: server errors. Status alone does not identify the underlying cause.</p></details>{draft.endpoint && <button className="ws-secondary obs-small" onClick={()=>onGlobal?.('endpoint','')}>Show all endpoints</button>}</section>}

      <details className="perf-coverage"><summary>Coverage and HTTP outcomes</summary><p>{state.report.coverage} Aggregates cover the full eligible interval, independent of displayed pages. Endpoints show the top 100 by volume ({state.report.endpoint_count} groups). Missing statuses: {summary.unknown_status}. HTTP 4xx: {summary.client_errors}; HTTP 5xx: {summary.server_errors}; HTTP 2xx/3xx: {summary.successful}.</p></details>
      {mode === 'performance' && <section className="perf-metrics" aria-label="Request performance metrics">{metrics.map(([label,value,explanation]) => <article className="ws-card" key={label}><span>{METRIC_TERMS[label] ? <Term name={METRIC_TERMS[label]}>{label}</Term> : label}</span><strong>{value}</strong><details><summary>Learn more</summary><p>{explanation}</p></details></article>)}</section>}
      {!summary.requests && <section className="ws-card perf-panel" role="status"><h2>{emptyState.title}</h2><p>{emptyState.message}</p><p>Application availability remains unknown without an independent uptime check.</p></section>}
      {!summary.requests ? mode === 'performance' && <section className="ws-card perf-panel"><h2>What needs your attention</h2><p>Insufficient data. No recorded requests match this interval. This does not establish application availability.</p></section>
        : mode !== 'traces' && <><InvestigationFindings findings={findings} onEvidence={investigate} rules={view === 'engineering'}/>{mode === 'performance' && <button className="ws-secondary obs-small" onClick={onExploreTraces}>Browse individual requests <ArrowRight size={14}/></button>}</>}
      {mode === 'performance' && state.comparison && <section className="ws-card perf-panel"><h2>Previous period comparison</h2><p>Current: {summary.requests} recorded requests, P95 {milliseconds(summary.p95_ms)}. Previous equal interval: {state.comparison.summary.requests} recorded requests, P95 {milliseconds(state.comparison.summary.p95_ms)}.</p>{summary.requests >= 100 && state.comparison.summary.requests >= 100 && state.comparison.summary.p95_ms > 0 ? <p>Confirmed observation: P95 changed by {((summary.p95_ms/state.comparison.summary.p95_ms-1)*100).toFixed(1)}%. Different request mixes or capture coverage may affect this comparison. No cause is established.</p> : <p>Insufficient comparable data: require at least 100 recorded requests in each interval and a positive baseline P95.</p>}</section>}
      {mode === 'performance' && <section className="ws-card perf-panel"><h2>Request volume and response time</h2><p>Hover for recorded counts and latency. The table below provides the same data.</p>{state.report.trends.length < 2 ? <p>Only one or no observed time bucket is available; a historical trend cannot be established.</p> : <div className="perf-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={state.report.trends}><CartesianGrid strokeDasharray="3 3" stroke="var(--theme-border,#d9d1e4)"/><XAxis stroke="var(--theme-muted,#645c70)" dataKey="at" tickFormatter={v => new Date(v).toLocaleTimeString()}/><YAxis stroke="var(--theme-muted,#645c70)" yAxisId="requests"/><YAxis stroke="var(--theme-muted,#645c70)" yAxisId="latency" orientation="right" unit=" ms"/><Tooltip contentStyle={{background:'var(--theme-surface,#fff)',color:'var(--theme-text,#272034)',borderColor:'var(--theme-border,#d9d1e4)'}}/><Legend formatter={value => <span style={{ color: 'var(--ws-text)' }}>{value}</span>}/><Area yAxisId="requests" dataKey="requests" name="Recorded requests" stroke="#aa85f4" fill="var(--theme-surface-soft,#eee4fa)"/><Area yAxisId="latency" dataKey="p95_ms" name="P95 response (ms)" stroke="#2ebfa5" fill="transparent"/></AreaChart></ResponsiveContainer></div>}<details><summary>Accessible chart data</summary><div className="te-table-wrap"><table className="te-table"><caption>Recorded time buckets; absent buckets have no stored observations</caption><thead><tr><th>Time</th><th>Requests</th><th>Average (ms)</th><th>P95 (ms)</th><th>Server errors</th></tr></thead><tbody>{state.report.trends.map(row => <tr key={row.at}><td>{new Date(row.at).toLocaleString()}</td><td>{row.requests}</td><td>{row.average_ms}</td><td>{row.p95_ms}</td><td>{row.server_errors}</td></tr>)}</tbody></table></div></details></section>}
      {mode !== 'traces' && <section className="ws-card perf-panel"><h2>Recorded endpoints</h2>{mode === 'endpoints' && <div className="perf-controls"><label>Search displayed endpoint groups<input value={text} onChange={e => { setText(e.target.value); setPage(0) }}/></label><label>Rank by<select value={sort} onChange={e => { setSort(e.target.value); setPage(0) }}>{[['requests','Most frequent'],['p95_ms','Slowest P95'],['server_errors','Most server errors']].map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label></div>}<div className="te-table-wrap"><table className="te-table"><caption>Aggregated endpoints in the selected interval</caption><thead><tr><th>Endpoint / service</th><th>Requests</th><th>Average</th><th>P95 / P99</th><th>Maximum</th><th>5xx</th><th>Investigate</th></tr></thead><tbody>{endpoints.slice(mode === 'performance' ? 0 : page*20,mode === 'performance' ? 5 : page*20+20).map((row,i) => <tr key={i}><td><strong>{row.http_method} {row.http_route || 'Route unavailable'}</strong><br/>{row.service_name}</td><td>{row.requests}</td><td>{milliseconds(row.average_ms)}</td><td>{milliseconds(row.p95_ms)} / {milliseconds(row.p99_ms)}</td><td>{milliseconds(row.maximum_ms)}</td><td>{row.server_errors}</td><td><button className="ws-secondary" disabled={!row.http_route} onClick={() => { setPage(0); onEndpoint(row) }}>{mode === 'performance' ? 'Explore endpoint' : 'Filter endpoint'}</button></td></tr>)}</tbody></table></div>{mode === 'endpoints' && <><button className="ws-secondary" disabled={!page} onClick={() => setPage(page-1)}>Previous groups</button> <button className="ws-secondary" disabled={(page+1)*20 >= endpoints.length} onClick={() => setPage(page+1)}>Next groups</button></>}</section>}
      {mode !== 'performance' && <section className="ws-card perf-panel" id="perf-requests"><h2>{mode === 'traces' ? 'Captured spans and execution evidence' : 'Requests for the selected endpoint'}</h2><p>Search spans across the selected retention window. Cursor pages retain the same time boundary.</p><div className="te-table-wrap"><table className="te-table"><caption>Historical search results</caption><thead><tr><th>Started</th><th>Service / request</th><th>Result</th><th>Duration</th><th>Trace</th></tr></thead><tbody>{state.spans.map(row => <tr key={`${row.trace_id}:${row.span_id}`}><td>{new Date(row.started_at).toLocaleString()}</td><td>{row.service_name}<br/>{row.http_method} {row.http_route || row.span_name || 'Unavailable'}</td><td>{row.http_status ?? 'Unknown'}</td><td>{milliseconds(row.duration_ms)}</td><td><button className="ws-secondary" onClick={() => onTrace(row.trace_id)}>Investigate trace</button>{onRelatedLogs && <button className="ws-secondary obs-small" onClick={() => onRelatedLogs(row.trace_id)}>Related logs</button>}</td></tr>)}</tbody></table></div>{state.nextCursor && <button className="ws-secondary" disabled={state.loading} onClick={onMore}>Load next page</button>}</section>}
    </>}
    {summary?.requests > 0 && <RelatedInvestigations links={[
      summary.server_errors > 0 && { page: 'Error Explorer', reason: 'Failures grouped by type and endpoint' },
      { page: 'Log Explorer', reason: draft.service ? `What ${draft.service} logged` : 'What your services logged', context: { logSearch: {} } },
      { page: 'Service Map', reason: 'Databases and services these requests used' },
      { page: 'Deployments', reason: 'Compare before and after a release' },
    ]}/>}
    {detail.traceId && <TracePanel key={`${currentId}:${detail.traceId}`} projectId={currentId} detail={detail} onRetry={() => onTrace(detail.traceId)} onClose={onCloseTrace}/>}
  </div>
}
