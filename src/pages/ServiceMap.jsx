import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { monitoringRequest } from '../lib/monitoringApi.js'
import { monitoringDiagnostic } from '../lib/monitoringDiagnostics.js'
import { mapFindings, windowText } from '../lib/findings.js'
import { KIND, edgePath, layoutMap } from '../lib/serviceMap.js'
import { useInvestigationView } from '../lib/investigationView.js'
import { createTraceExplorerStore } from '../lib/traceExplorer.js'
import { InvestigationContext, InvestigationFindings, InvestigationMetrics, InvestigationState, InvestigationViewPicker } from '../components/MonitoringInvestigation.jsx'
import { InvestigationPanel } from '../components/InvestigationPanel.jsx'
import { RelatedInvestigations } from '../components/InvestigationNav.jsx'
import { InvestigationLearning, Term } from '../components/MonitoringGlossary.jsx'
import { TracePanel } from './ObservationExplorer.jsx'
import './Performance.css'
import './ServiceMap.css'

const MOVE = { ArrowLeft: [-28, 0], ArrowRight: [28, 0], ArrowUp: [0, -28], ArrowDown: [0, 28] }
const DISPLAY = 24
const INITIAL_VIEW = { x: 0, y: 0, zoom: 1 }
const duration = value => Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') + ' ms' : 'Unavailable'
const UTC = value => value ? new Date(value).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : 'Unavailable'
const percent = value => Number.isFinite(value) ? (100 * value).toFixed(1) + '%' : 'Unavailable'
const EVIDENCE = {
  paired_http: 'Both sides of each call were recorded and matched, and each call is counted once',
  named_http: 'The calling service recorded the name of the API it called. That API did not report its own side',
  unidentified_http: 'The calling service recorded these calls, but the destination is not known',
  db_client: 'Recorded by the calling service. The database technology is known; the server is not identified',
}

function Topology({ report, onChoose }) {
  const marker = useId()
  const [viewport, setViewport] = useState(INITIAL_VIEW)
  const drag = useRef(null)
  const nodes = report.nodes.slice(0, DISPLAY)
  const { points, width, height } = layoutMap(nodes, report.edges)
  const names = new Map(nodes.map(node => [node.id, node.label]))
  const move = (dx, dy) => setViewport(current => ({ ...current, x: current.x + dx, y: current.y + dy }))
  const zoom = amount => setViewport(current => ({ ...current, zoom: Math.max(.5, Math.min(2.5, current.zoom + amount)) }))
  const activate = (event, kind, item) => { if (['Enter', ' '].includes(event.key)) { event.preventDefault(); onChoose(kind, item) } }
  const kinds = Object.keys(KIND).filter(kind => nodes.some(node => node.kind === kind))
  return <section className="ws-card perf-panel">
    <h2>Observed connections</h2>
    <p>Arrows point from the caller to what it called. Select a circle or an arrow for details.</p>
    <div className="monitor-map-tools" role="group" aria-label="Map controls">
      <button type="button" className="ws-secondary" onClick={() => zoom(.25)}>Zoom in</button>
      <button type="button" className="ws-secondary" onClick={() => zoom(-.25)}>Zoom out</button>
      <button type="button" className="ws-secondary" onClick={() => setViewport(INITIAL_VIEW)}>Reset map</button>
      <span>{kinds.map(kind => <span className="monitor-map-key" key={kind}><b>{KIND[kind].glyph}</b>{KIND[kind].label}</span>)}</span>
    </div>
    {report.nodes.length > DISPLAY && <p>The diagram shows {DISPLAY} of {report.nodes.length} components. The table below lists every returned connection.</p>}
    <div className="monitor-map-scroll"><svg className="monitor-map-plot" viewBox={`0 0 ${width} ${height}`} style={{ maxWidth: width * 1.35, minWidth: Math.min(width, 640) }} role="group" aria-label="Observed service dependency diagram"
      tabIndex={0} onKeyDown={event => { if (event.target === event.currentTarget && MOVE[event.key]) { event.preventDefault(); move(...MOVE[event.key]) } }}
      onPointerDown={event => {
        // Touch keeps its normal scrolling; dragging is for a mouse or pen.
        if (event.pointerType === 'touch' || event.target.closest('[role=button]')) return
        drag.current = { x: event.clientX, y: event.clientY, ratio: width / event.currentTarget.getBoundingClientRect().width }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        const old = drag.current
        if (!old) return
        move((event.clientX - old.x) * old.ratio, (event.clientY - old.y) * old.ratio)
        drag.current = { ...old, x: event.clientX, y: event.clientY }
      }}
      onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
      <defs><marker id={marker} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M 0 0 L 8 4 L 0 8 Z" fill="context-stroke"/></marker></defs>
      <g transform={`translate(${viewport.x} ${viewport.y}) translate(${width / 2} ${height / 2}) scale(${viewport.zoom}) translate(${-width / 2} ${-height / 2})`}>
        {report.edges.map(edge => {
          const from = points.get(edge.from), to = points.get(edge.to)
          if (!from || !to) return null
          const line = edgePath(from, to)
          const label = `${names.get(edge.from)} to ${names.get(edge.to)}, ${edge.count} calls, ${edge.recorded_error_count} failed`
          const below = from !== to && to.x <= from.x
          return <g key={edge.id} role="button" tabIndex={0} aria-label={label} className={'monitor-map-edge' + (edge.recorded_error_count ? ' has-errors' : '')}
            onClick={() => onChoose('edge', edge)} onKeyDown={event => activate(event, 'edge', edge)}>
            <title>{label}</title><path d={line} className="monitor-map-edge-hit"/><path d={line} className="monitor-map-edge-line" markerEnd={`url(#${marker})`}/>
            <text textAnchor="middle" x={(from.x + to.x) / 2} y={from === to ? from.y - 64 : below ? Math.max(from.y, to.y) + 70 : (from.y + to.y) / 2 - 7}>{edge.count}{edge.recorded_error_count > 0 && ` · ${edge.recorded_error_count} failed`}</text>
          </g>
        })}
        {nodes.map(node => {
          const point = points.get(node.id), kind = KIND[node.kind] || KIND.unidentified
          return <g key={node.id} transform={`translate(${point.x} ${point.y})`} role="button" tabIndex={0} aria-label={`${kind.label}: ${node.label}`} className={'monitor-map-node ' + node.kind}
            onClick={() => onChoose('node', node)} onKeyDown={event => activate(event, 'node', node)}>
            <circle r="24"/><text textAnchor="middle" y="5" className="monitor-map-glyph">{kind.glyph}</text>
            <text textAnchor="middle" y="42">{node.label.length > 26 ? node.label.slice(0, 24) + '…' : node.label}</text><title>{node.label}</title>
          </g>
        })}
      </g>
    </svg></div>
  </section>
}

function ConnectionTable({ rows, getName, onChoose, engineering }) {
  return <div className="te-table-wrap"><table className="te-table">
    <caption>Observed connection evidence</caption>
    <thead><tr><th>From</th><th>To</th><th>Calls</th><th>Average</th><th>P95</th><th>Failed</th>{engineering && <th>Rejected (4xx)</th>}<th>Last seen</th></tr></thead>
    <tbody>{rows.map(edge => <tr key={edge.id}>
      <td>{getName(edge.from)}</td><td><button type="button" className="ws-secondary obs-small" aria-label={`${getName(edge.from)} to ${getName(edge.to)}: show details`} onClick={() => onChoose('edge', edge)}>{getName(edge.to)}</button></td>
      <td>{edge.count}</td><td>{duration(edge.average_ms)}</td><td>{duration(edge.p95_ms)}</td><td>{edge.recorded_error_count}</td>{engineering && <td>{edge.client_error_count ?? 0}</td>}<td>{UTC(edge.last_seen_at)}</td>
    </tr>)}</tbody>
  </table></div>
}

function EdgeDetails({ edge, report, view, names, onTrace, onLeave, nav }) {
  const database = edge.evidence === 'db_client'
  return <>
    <p>{EVIDENCE[edge.evidence]}.</p>
    <dl className="monitor-details">
      <dt>{database ? 'Operations' : 'Calls'}</dt><dd>{edge.count}</dd>
      <dt>Failed</dt><dd>{edge.recorded_error_count} ({percent(edge.recorded_error_rate)})</dd>
      {!!edge.client_error_count && <><dt>Rejected</dt><dd>{edge.client_error_count} answered HTTP 4xx, which can be expected</dd></>}
      <dt><Term name="Latency">Average time</Term></dt><dd>{duration(edge.average_ms)}</dd>
      <dt><Term name="P95"/></dt><dd>{duration(edge.p95_ms)}{edge.insufficient_data && `, from only ${edge.duration_sample_size} timings`}</dd>
      <dt>Last seen</dt><dd>{UTC(edge.last_seen_at)}</dd>
      {!!edge.endpoints?.length && <><dt>{database ? 'Used by' : 'Endpoints'}</dt><dd>{edge.endpoints.join(', ')}</dd></>}
      {!!edge.operations?.length && <><dt>Operation types</dt><dd>{edge.operations.join(', ')}</dd></>}
    </dl>
    {edge.unknown_outcome_count > 0 && <p>{edge.unknown_outcome_count} of these did not report whether they succeeded.</p>}
    {!!edge.traces?.length && <><h3 className="monitor-map-heading">Example requests</h3>
      <ul className="monitor-map-traces">{edge.traces.map((id, index) => <li key={id}>
        {onTrace && <button type="button" className="ws-secondary obs-small" onClick={() => { onLeave(); onTrace(id) }}>{edge.error_traces?.includes(id) ? 'Failed request' : 'Request'} {index + 1}</button>}
        {nav && <button type="button" className="ws-secondary obs-small" aria-label={`Logs for request ${index + 1}`} onClick={() => nav(id)}>Its logs</button>}
        {view === 'engineering' && <code>{id}</code>}</li>)}</ul></>}
    {view === 'engineering' && <p>Sample: {windowText(report.window)}. Failures are HTTP 5xx answers and calls that ended without an answer.</p>}
    <RelatedInvestigations beforeNavigate={onLeave} links={[
      database && { page: 'Database Explorer', reason: `Operations from ${names(edge.from)}`, context: { filters: { service: names(edge.from) } } },
      edge.evidence === 'paired_http' && { page: 'API & Endpoint Explorer', reason: `How ${names(edge.to)} answered`, context: { filters: { service: names(edge.to), endpoint: edge.endpoints?.length === 1 ? edge.endpoints[0] : '' } } },
      edge.recorded_error_count > 0 && { page: 'Error Explorer', reason: `Failures recorded by ${names(edge.from)}`, context: { filters: { service: names(edge.from) } } },
      { page: 'Log Explorer', reason: `What ${names(edge.from)} logged`, context: { filters: { service: names(edge.from) }, logSearch: {} } },
    ]}/>
  </>
}

// Side panels are narrow, so connections read as short lines instead of a table.
function ConnectionList({ rows, name, onChoose }) {
  return <ul className="monitor-map-traces">{rows.map(edge => <li key={edge.id}>
    <button type="button" className="ws-secondary obs-small" onClick={() => onChoose('edge', edge)}>{name(edge)}</button>
    <span>{edge.count} calls, {edge.recorded_error_count} failed, average {duration(edge.average_ms)}</span></li>)}</ul>
}

function NodeDetails({ node, report, names, onChoose, onLeave }) {
  const outgoing = report.edges.filter(edge => edge.from === node.id), incoming = report.edges.filter(edge => edge.to === node.id)
  const service = node.kind === 'service', requests = node.requests
  return <>
    {service && (requests ? <dl className="monitor-details">
      <dt>Requests handled</dt><dd>{requests.count}</dd><dt>Failed</dt><dd>{requests.recorded_error_count} ({percent(requests.recorded_error_rate)})</dd>
      {!!requests.client_error_count && <><dt>Rejected</dt><dd>{requests.client_error_count} answered HTTP 4xx, which can be expected</dd></>}
      <dt>Average time</dt><dd>{duration(requests.average_ms)}</dd><dt><Term name="P95"/></dt><dd>{duration(requests.p95_ms)}{requests.insufficient_data && `, from only ${requests.count} requests`}</dd>
      <dt>Last request</dt><dd>{UTC(requests.last_seen_at)}</dd></dl>
      : <p>No incoming requests were recorded for this service. It may be a background worker, or its incoming requests are not being recorded.</p>)}
    {node.kind === 'unidentified' && <p>These calls left your application, but no destination name was recorded. Several different destinations can be grouped here. To name them, set <code>MONITORING_DEPENDENCY_NAMES_ENABLED=true</code> on the service and ask your administrator to allow it.</p>}
    {node.kind === 'external' && <p>This is the name your application called. The other side is not monitored here, so its own health is unknown.</p>}
    {['database', 'cache'].includes(node.kind) && <p>All {node.label} operations are shown together. Separate servers cannot be told apart.</p>}
    {!!incoming.length && <><h3 className="monitor-map-heading">Called by</h3><ConnectionList rows={incoming} name={edge => names(edge.from)} onChoose={onChoose}/></>}
    {!!outgoing.length && <><h3 className="monitor-map-heading">Depends on</h3><ConnectionList rows={outgoing} name={edge => names(edge.to)} onChoose={onChoose}/></>}
    {service && !outgoing.length && <p>No calls from this service were recorded. It may have none, or outgoing calls are not being recorded.</p>}
    {service && <RelatedInvestigations beforeNavigate={onLeave} links={[
      { page: 'Application Performance', reason: 'Response times for this service', context: { filters: { service: node.label, endpoint: '' } } },
      { page: 'Log Explorer', reason: 'What this service logged', context: { filters: { service: node.label }, logSearch: {} } },
      { page: 'Deployments', reason: 'Recent releases of this service', context: { filters: { service: node.label } } },
      { page: 'Trace Explorer', reason: 'Individual requests', context: { filters: { service: node.label, endpoint: '' } } },
    ]}/>}
  </>
}

export function ServiceMapView({ report, view = 'simple', onTrace, onTraceLogs }) {
  const [chosen, setChosen] = useState(null)
  const close = useCallback(() => setChosen(null), [])
  const getName = id => report.nodes.find(node => node.id === id)?.label || 'Unavailable'
  const pick = (kind, item) => setChosen({ kind, item })
  const engineering = view === 'engineering'
  const edge = chosen?.kind === 'edge' ? chosen.item : null
  const requests = report.nodes.reduce((sum, node) => sum + (node.requests?.count || 0), 0)
  const gaps = [
    report.missing_parents > 0 && `${report.missing_parents} recorded operations started from something that was not recorded, so a link may be missing.`,
    report.unidentified_http > 0 && `${report.unidentified_http} calls have no known destination.`,
    report.ambiguous_http > 0 && `${report.ambiguous_http} calls matched more than one receiver and were not assigned.`,
    report.omitted_edges > 0 && 'Only the 100 busiest connections are listed.', report.omitted_nodes > 0 && 'Some services without connections are not shown.',
  ].filter(Boolean)
  return <>
    {view === 'learning' && <InvestigationLearning heading="Understand the map" topics={['Service', 'Dependency', 'Trace', 'Span', 'Latency', 'P95', 'Instrumentation']}>
      <p>Start at a service and follow an arrow to what it called. If the service at the start is slow or failing, look next at what it depends on.</p>
    </InvestigationLearning>}
    {report.possibly_truncated && <p role="status" className="te-warning">Partial sample. Only the newest {(report.span_limit || report.sampled_spans).toLocaleString('en-US')} recorded operations were used. Choose a shorter time range for a complete picture.</p>}
    {!report.edges.length ? <InvestigationState title="No dependency connections observed">
      <p>{report.nodes.length ? 'Requests were recorded, but no calls to other services or databases. They may not exist, or outgoing calls are not being recorded.' : 'No requests were recorded in this time range. Choose a longer range, or check that the application is sending traces.'}</p>
    </InvestigationState> : <>
      <InvestigationMetrics metrics={[
        { label: 'Components', value: report.nodes.length }, { label: 'Connections', value: report.edges.length },
        { label: 'Requests handled', value: requests }, { label: 'Failed calls', value: report.edges.reduce((sum, item) => sum + item.recorded_error_count, 0) },
      ]}/>
      <InvestigationFindings findings={mapFindings(report)} onEvidence={finding => pick('edge', finding.edge)}/>
    </>}
    {!!report.nodes.length && <Topology report={report} onChoose={pick}/>}
    {!!report.edges.length && <section className="ws-card perf-panel"><h2>Connection evidence</h2><ConnectionTable rows={report.edges} getName={getName} onChoose={pick} engineering={engineering}/></section>}
    {!!gaps.length && <details className="perf-coverage" open={engineering || undefined}><summary>What this map may be missing</summary><ul className="monitor-map-gaps">{gaps.map(text => <li key={text}>{text}</li>)}</ul></details>}
    {engineering && <p className="perf-coverage">{report.sampled_spans} recorded operations reviewed, {windowText(report.window)}. The map shows recorded calls. It does not show whether a component is available now.</p>}
    {chosen && <InvestigationPanel title={edge ? `${getName(edge.from)} to ${getName(edge.to)}` : chosen.item.label} onClose={close}>
      {edge ? <EdgeDetails edge={edge} report={report} view={view} names={getName} onTrace={onTrace} onLeave={close} nav={onTraceLogs}/>
        : <NodeDetails node={chosen.item} report={report} names={getName} onChoose={pick} onLeave={close}/>}
    </InvestigationPanel>}
  </>
}

export default function ServiceMap({ projectState, selectedProjectId, onSelectProject, filters, onFilters, onTraceLogs }) {
  const project = !projectState.error && !projectState.loading
    ? (projectState.projects.find(item => item.id === selectedProjectId) || projectState.projects[0])?.id : null
  const [view, setView] = useInvestigationView()
  const [state, setState] = useState({})
  const [revision, refresh] = useState(0)
  const trace = useMemo(() => createTraceExplorerStore({ historical: true }), [])
  const traceState = useSyncExternalStore(trace.subscribe, trace.getSnapshot, trace.getSnapshot)
  useEffect(() => { trace.selectProject(project); return trace.cancel }, [trace, project])
  const params = new URLSearchParams({ range: filters.range || '24h' })
  for (const name of ['environment', 'service']) if (filters[name]) params.set(name, filters[name])
  const query = params.toString()
  const key = JSON.stringify([project, query, revision])
  useEffect(() => {
    if (!project) return
    const controller = new AbortController()
    monitoringRequest('/projects/' + encodeURIComponent(project) + '/service-map?' + query, { signal: controller.signal })
      .then(data => {
        if (!Array.isArray(data?.nodes) || !Array.isArray(data?.edges)) throw new Error('Unexpected service map response.')
        if (!controller.signal.aborted) setState({ key, data })
      })
      .catch(error => { if (!controller.signal.aborted) setState({ key, error }) })
    return () => controller.abort()
  }, [project, query, key])
  const current = state.key === key ? state : {}
  return <div className="performance-page monitor-stack">
    <header className="te-heading"><div><h1>Service Map</h1><p>See which services, databases and APIs your application really used.</p></div>
      <InvestigationViewPicker view={view} onView={setView}/></header>
    <section className="ws-card perf-panel monitor-filters" aria-label="Service map filters"><InvestigationContext projects={projectState.projects} project={project} onProject={onSelectProject} filters={filters} onFilters={onFilters}>
      <button type="button" className="ws-secondary" disabled={!project} onClick={() => refresh(value => value + 1)}>Refresh</button>
      {filters.service && <button type="button" className="ws-secondary" onClick={() => onFilters({ ...filters, service: '' })}>Showing {filters.service} · Show all services</button>}
    </InvestigationContext></section>
    {projectState.error && <InvestigationState title="Application list unavailable"><p>Refresh the workspace to retrieve your applications.</p></InvestigationState>}
    {(projectState.loading || project && state.key !== key) && <InvestigationState loading/>}
    {!project && !projectState.loading && !projectState.error && <InvestigationState title="Select an application"><p>Register or select an application to see its connections.</p></InvestigationState>}
    {current.error && <InvestigationState error={current.error} diagnostic={monitoringDiagnostic(current.error)} onRetry={() => refresh(value => value + 1)}
      title={current.error.status === 404 ? 'Service Map is unavailable for this application' : 'Service Map access denied'}>
      <p>{current.error.status === 404 ? 'Check the selected application and whether Service Map is enabled.' : 'Sign in with the account that owns this application.'}</p></InvestigationState>}
    {current.data && <ServiceMapView key={key} report={current.data} view={view} onTrace={trace.openTrace} onTraceLogs={onTraceLogs}/>}
    {traceState.projectId === project && traceState.detail.traceId && <TracePanel detail={traceState.detail} projectId={project} onClose={trace.closeTrace} onRetry={() => trace.openTrace(traceState.detail.traceId)}/>}
  </div>
}
