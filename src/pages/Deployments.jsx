import { useCallback, useEffect, useRef, useState } from 'react'
import { monitoringRequest } from '../lib/monitoringApi.js'
import { monitoringDiagnostic } from '../lib/monitoringDiagnostics.js'
import { useInvestigationView } from '../lib/investigationView.js'
import { deploymentFindings, UNAVAILABLE_COMPARISON, windowText } from '../lib/findings.js'
import { COMPARISON_WINDOWS, DEPLOY_COMMANDS, DEPLOY_ENV, DEPLOY_JSON, DEPLOYMENT_RANGES, STATUS, deploymentQuery, rangeCovering, rollout, timeline } from '../lib/deployments.js'
import { InvestigationContext, InvestigationFindings, InvestigationState, InvestigationViewPicker } from '../components/MonitoringInvestigation.jsx'
import { InvestigationPanel } from '../components/InvestigationPanel.jsx'
import { RelatedInvestigations } from '../components/InvestigationNav.jsx'
import { InvestigationLearning, Term } from '../components/MonitoringGlossary.jsx'
import { Snippet } from '../components/Snippet.jsx'
import './Performance.css'
import './Deployments.css'

const date = value => value ? new Date(value).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'Unavailable'
const ms = value => value == null ? 'No data' : `${Math.round(value).toLocaleString('en-US')} ms`
const rate = value => value == null ? 'No data' : `${(100 * value).toFixed(1)}%`
const RESULT = { higher: 'Higher', lower: 'Lower', similar: 'About the same', not_enough_data: 'Not enough data' }

const StatusLabel = ({ status }) => <span className={'monitor-deploy-status ' + (STATUS[status]?.tone || '')}>{STATUS[status]?.label || status}</span>

export default function Deployments({ projectState, selectedProjectId, onSelectProject, filters, onFilters }) {
  const project = !projectState.error && !projectState.loading
    ? (projectState.projects.find(item => item.id === selectedProjectId) || projectState.projects[0])?.id : null
  const [view, setView] = useInvestigationView()
  const [range, setRange] = useState('30d')
  const [status, setStatus] = useState('')
  const [state, setState] = useState({})
  const [selected, setSelected] = useState(null)
  const request = useRef(null)
  const query = deploymentQuery(range, filters, status)
  const key = JSON.stringify([project, query])
  const load = useCallback(async cursor => {
    if (!project) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState(previous => ({ key, loading: true, data: previous.key === key ? previous.data : null }))
    try {
      const data = await monitoringRequest(`/projects/${encodeURIComponent(project)}/deployments?${query}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`, { signal: controller.signal })
      if (!Array.isArray(data?.rows)) throw new Error('Unexpected deployment response.')
      if (!controller.signal.aborted) setState(previous => ({ key, data: cursor && previous.data ? { ...data, rows: [...previous.data.rows, ...data.rows] } : data }))
    } catch (error) { if (!controller.signal.aborted) setState({ key, error }) }
  }, [project, query, key])
  useEffect(() => { void load(); return () => request.current?.abort() }, [load])
  const close = useCallback(() => setSelected(null), [])
  return <>
    <DeploymentsView projectState={projectState} project={project} onProject={onSelectProject} filters={filters} onFilters={onFilters}
      range={range} onRange={setRange} status={status} onStatus={setStatus} view={view} onView={setView}
      state={state.key === key ? state : { loading: !!project }} onRefresh={() => load()} onMore={load} onSelect={row => setSelected({ key, row })}/>
    {selected?.key === key && <DeploymentPanel key={selected.row.id} project={project} row={selected.row} view={view} onClose={close}/>}
  </>
}

export function DeploymentsView({ projectState, project, onProject, filters, onFilters, range = '30d', onRange, status = '', onStatus, view = 'simple', onView, state, onRefresh, onMore, onSelect }) {
  const data = state.data
  const error = state.error || (projectState.error ? new Error(projectState.error) : null)
  return <div className="performance-page monitor-stack">
    <header className="te-heading"><div><h1>Deployments</h1><p>See what was released, and how the application behaved before and after.</p></div>
      <InvestigationViewPicker view={view} onView={onView}/></header>
    <section className="ws-card perf-panel monitor-filters" aria-label="Deployment filters">
      <InvestigationContext projects={projectState.projects} project={project} onProject={onProject} ranges={DEPLOYMENT_RANGES} filters={{ ...filters, range }}
        onFilters={next => { onRange(next.range); if (next.environment !== filters.environment) onFilters({ ...filters, environment: next.environment }) }}>
        <label>Result<select value={status} onChange={event => onStatus(event.target.value)}><option value="">All results</option>
          {Object.entries(STATUS).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {project && <button type="button" className="ws-secondary" disabled={state.loading} onClick={onRefresh}>Refresh</button>}
        {filters.service && <button type="button" className="ws-secondary" onClick={() => onFilters({ ...filters, service: '' })}>Showing {filters.service} · Show all services</button>}
      </InvestigationContext>
    </section>
    {(state.loading || projectState.loading) && !data && <InvestigationState loading/>}
    {error && <InvestigationState error={error} title={error.status === 404 ? 'Deployments are unavailable for this application' : 'Deployment access denied'} diagnostic={monitoringDiagnostic(error)} onRetry={onRefresh}>
      <p>{error.status === 404 ? 'Check the selected application and whether Deployments is enabled.' : 'Sign in with the account that owns this application.'}</p></InvestigationState>}
    {!project && !projectState.loading && !error && <InvestigationState title="Select an application"><p>Register or select an application to see its deployments.</p></InvestigationState>}
    {view === 'learning' && <InvestigationLearning topics={['Deployment', 'Application version', 'Environment', 'Error rate', 'P95', 'Latency']} resource="servers">
      <p>After a release, compare the same length of time before and after it. If something changed, that is a reason to look closer. It is not proof that the release caused it.</p>
    </InvestigationLearning>}
    {data && <>
      {!data.rows.length && <InvestigationState title={data.available ? 'No deployments match these filters' : 'No deployments recorded yet'}>
        <p>{data.available ? 'Choose a longer time range or clear the filters.' : 'T.O. Monitor only lists releases your pipeline reports. Set it up below. An empty list does not mean nothing was released.'}</p></InvestigationState>}
      {data.rows.length > 1 && <Timeline rows={data.rows} onSelect={onSelect}/>}
      {!!data.rows.length && <section className="ws-card perf-panel"><h2>Deployment history</h2>
        <div className="te-table-wrap"><table className="te-table"><caption>{data.total} recorded {data.total === 1 ? 'deployment' : 'deployments'}, newest first</caption>
          <thead><tr><th>Started</th><th>Service</th><th>Version</th><th>Environment</th><th>Result</th>{view === 'engineering' && <><th>Rollout</th><th>Commit</th><th>Identifier</th><th>Source</th></>}<th>Compare</th></tr></thead>
          <tbody>{data.rows.map(row => <tr key={row.id}>
            <td>{date(row.started_at)}</td><td>{row.service_name}</td><td>{row.version || 'Not recorded'}</td><td>{row.environment}</td><td><StatusLabel status={row.status}/></td>
            {view === 'engineering' && <><td>{rollout(row)}</td><td><code>{row.commit_sha?.slice(0, 10) || '—'}</code></td><td><code>{row.deployment_id}</code></td><td>{row.source}</td></>}
            <td><button type="button" className="ws-secondary obs-small" aria-label={`Before and after ${row.service_name} ${row.version || row.deployment_id}`} onClick={() => onSelect(row)}>Before and after</button></td>
          </tr>)}</tbody></table></div>
        {data.next_cursor && <button type="button" className="ws-secondary" disabled={state.loading} onClick={() => onMore(data.next_cursor)}>Load more deployments</button>}
      </section>}
      <section className="ws-card perf-panel monitor-log-collection"><details open={!data.available || undefined}><summary>Record deployments from your pipeline</summary>
        <p>Works with any CI system that can run Node.js 18 or send an HTTPS request. Sending the same event twice is safe, and a monitoring problem never stops your release.</p>
        <p>1. <a href="/record-deployment.cjs" download>Download record-deployment.cjs</a> into your repository. It needs no packages.</p>
        <p>2. Add these to your pipeline. Keep the key in its secret store. The service name must match the one your traces use.</p>
        <Snippet title="Pipeline settings" code={DEPLOY_ENV}/>
        <p>3. Report the start and the end of each release.</p>
        <Snippet title="Pipeline commands" code={DEPLOY_COMMANDS}/>
        <p>To confirm which version handled each request, also set <code>MONITORING_SERVICE_VERSION</code> on the running service.</p>
        <details><summary>Use the HTTP API instead</summary><Snippet title="Deployment event" code={DEPLOY_JSON}/></details>
        <p>GitHub Actions, Render and Vercel do not have a built-in connection yet. T.O. Monitor cannot start, stop or roll back a release.</p>
      </details></section>
    </>}
  </div>
}

function Timeline({ rows, onSelect }) {
  const { first, last, services } = timeline(rows)
  return <section className="ws-card perf-panel" aria-label="Deployment timeline"><h2>Timeline</h2>
    <div className="monitor-timeline">{services.map(([service, points]) => <div key={service} className="monitor-timeline-row"><span>{service}</span>
      <div className="monitor-timeline-track">{points.map(({ row, at }) => <button type="button" key={row.id} style={{ left: at + '%' }} className={'monitor-timeline-mark ' + STATUS[row.status]?.tone}
        title={`${row.version || row.deployment_id} · ${date(row.started_at)}`} aria-label={`${service} ${row.version || row.deployment_id}, ${STATUS[row.status]?.label}, ${date(row.started_at)}`} onClick={() => onSelect(row)}/>)}</div></div>)}
      <div className="monitor-timeline-scale"><span>{date(first)}</span><span>{date(last)}</span></div></div>
  </section>
}

function DeploymentPanel({ project, row, view, onClose }) {
  const [window, setWindow] = useState('1h')
  const [state, setState] = useState({})
  const [attempt, retry] = useState(0)
  const key = window + attempt
  useEffect(() => {
    const controller = new AbortController()
    monitoringRequest(`/projects/${encodeURIComponent(project)}/deployments/${encodeURIComponent(row.id)}/comparison?window=${window}`, { signal: controller.signal })
      .then(report => { if (!controller.signal.aborted) setState({ key, report }) })
      .catch(error => { if (!controller.signal.aborted) setState({ key, error }) })
    return () => controller.abort()
  }, [project, row.id, window, key])
  return <InvestigationPanel title={`${row.service_name} ${row.version || row.deployment_id}`} onClose={onClose}>
    <div className="perf-controls"><label>Compare<select value={window} onChange={event => setWindow(event.target.value)}>{COMPARISON_WINDOWS.map(([value, label]) => <option key={value} value={value}>{label} before and after</option>)}</select></label></div>
    {state.key !== key ? <p role="status">Comparing recorded requests…</p>
      : state.error ? <InvestigationState error={state.error} title="Comparison unavailable" diagnostic={monitoringDiagnostic(state.error)} onRetry={() => retry(value => value + 1)}><p>This deployment may have expired or belong to another application.</p></InvestigationState>
        : <DeploymentComparison report={state.report} view={view} onLeave={onClose}/>}
  </InvestigationPanel>
}

export function DeploymentComparison({ report, view = 'simple', onLeave }) {
  const { deployment, metrics } = report
  const endpoints = useRef(null)
  const details = <details open={view === 'engineering' || undefined}><summary>Deployment details</summary><dl className="monitor-details">
    <dt>Result</dt><dd><StatusLabel status={deployment.status}/></dd><dt>Environment</dt><dd>{deployment.environment}</dd>
    <dt>Started</dt><dd>{date(deployment.started_at)}</dd><dt>Finished</dt><dd>{deployment.finished_at ? `${date(deployment.finished_at)} (${rollout(deployment)})` : 'Not finished'}</dd>
    <dt>Commit</dt><dd><code>{deployment.commit_sha || 'Not recorded'}</code></dd><dt>Identifier</dt><dd><code>{deployment.deployment_id}</code></dd><dt>Reported by</dt><dd>{deployment.source}</dd>
  </dl></details>
  if (!report.comparable) {
    const [title, text] = UNAVAILABLE_COMPARISON[report.reason] || ['Comparison unavailable', 'The recorded data does not support a comparison.']
    return <><h3 className="monitor-panel-heading">{title}</h3><p>{text}</p>{details}</>
  }
  const rows = [
    ['Requests', 'Throughput', metrics.volume, value => value.toLocaleString('en-US')],
    ['Failed requests', 'Error rate', metrics.server_error_rate, rate],
    ['Average time', 'Latency', metrics.average_ms, ms], ['Slow requests (P95)', 'P95', metrics.p95_ms, ms],
  ]
  const shared = { service: deployment.service_name, environment: deployment.environment, range: rangeCovering(report.windows.before.start) }
  const changed = report.endpoints.find(row => [row.server_error_rate.result, row.p95_ms.result, row.average_ms.result].includes('higher'))
  return <>
    {report.windows.shortened && <p role="status">Only {report.windows.minutes} minutes have passed since this deployment, so both sides use {report.windows.minutes} minutes.</p>}
    {!!report.overlapping.length && <p className="te-warning" role="status">{report.overlapping.length === 1 ? 'Another deployment' : `${report.overlapping.length} other deployments`} happened in the same period: {report.overlapping.map(row => `${row.service_name} ${row.version || row.deployment_id}`).join(', ')}.</p>}
    {!deployment.version && <p>No version was recorded, so requests cannot be matched to this release. Add a version to your deployment event.</p>}
    <InvestigationFindings findings={deploymentFindings(report)} onEvidence={() => endpoints.current?.focus()}/>
    <div className="te-table-wrap"><table className="te-table monitor-compare"><caption>Recorded requests before and after</caption>
      <thead><tr><th>Measure</th><th>Before</th><th>After</th><th>Change</th></tr></thead>
      <tbody>{rows.map(([label, term, metric, format]) => <tr key={label}><td><Term name={term}>{label}</Term></td><td>{metric.before == null ? 'No data' : format(metric.before)}</td><td>{metric.after == null ? 'No data' : format(metric.after)}</td><td>{RESULT[metric.result]}</td></tr>)}
        {report.logs && <tr><td><Term name="Log severity">Error logs</Term></td><td>{report.logs.before.errors}</td><td>{report.logs.after.errors}</td><td>{report.logs.after.errors === report.logs.before.errors ? 'Same count' : report.logs.after.errors > report.logs.before.errors ? 'More' : 'Fewer'}</td></tr>}</tbody></table></div>
    {!!report.endpoints.length && <section ref={endpoints} tabIndex={-1} aria-label="Endpoint changes"><h3 className="monitor-panel-heading">Endpoints</h3>
      <div className="te-table-wrap"><table className="te-table monitor-compare"><thead><tr><th>Endpoint</th><th>Requests</th><th>Average</th><th>Failed</th></tr></thead>
        <tbody>{report.endpoints.slice(0, view === 'engineering' ? 25 : 5).map(row => <tr key={row.method + row.endpoint}><td>{row.method} {row.endpoint || 'Route unavailable'}{row.presence !== 'both' && <small> {row.presence === 'only_after' ? 'seen only after' : 'seen only before'}</small>}</td>
          <td>{row.volume.before} → {row.volume.after}</td><td>{ms(row.average_ms.before)} → {ms(row.average_ms.after)}</td><td>{row.server_error_rate.errors.before} → {row.server_error_rate.errors.after}</td></tr>)}</tbody></table></div></section>}
    {view === 'engineering' && <details open><summary>How this comparison works</summary>
      <p>Before: {windowText(report.windows.before)}. After: {windowText(report.windows.after)}. The rollout itself is excluded.</p>
      <p>A change is named when response time differs by at least {report.thresholds.latency_change_percent}% and {report.thresholds.latency_change_ms} ms, volume by {report.thresholds.volume_change_percent}%, or the failure rate by {report.thresholds.error_rate_change_points} percentage points with {report.thresholds.minimum_errors} or more failures. Averages need {report.thresholds.minimum_requests} requests on each side and P95 needs {report.thresholds.minimum_requests_p95}.</p>
      {report.version_evidence && <p>{report.version_evidence.matching} of the {report.version_evidence.sampled} newest requests afterwards report version {deployment.version}.</p>}
      <p>{report.note}</p></details>}
    {details}
    <RelatedInvestigations beforeNavigate={onLeave} links={[
      changed?.endpoint && { page: 'API & Endpoint Explorer', reason: `Requests to ${changed.endpoint}`, context: { filters: { ...shared, endpoint: changed.endpoint, method: changed.method || '' } } },
      { page: 'Log Explorer', reason: 'Errors this service logged', context: { filters: shared, logSearch: { severity: 'ERROR' } } },
      { page: 'Application Performance', reason: 'All requests in this period', context: { filters: { ...shared, endpoint: '' } } },
      { page: 'Service Map', reason: 'What this service depends on', context: { filters: shared } },
    ]}/>
  </>
}
