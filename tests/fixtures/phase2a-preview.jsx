import React, { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ObservationView, TracePanel } from '../../src/pages/ObservationExplorer.jsx'
import { PerformanceView } from '../../src/pages/Performance.jsx'
import '../../src/index.css'
import '../../src/pages/Workspace.css'

const modes = ['performance', 'endpoints', 'traces', 'database', 'errors']
const statuses = ['loading', 'empty', 'error', 'incomplete', 'populated']
const timestamp = Date.now()
const now = new Date(timestamp).toISOString()
const request = {
  span_id: '1'.repeat(16), trace_id: 'a'.repeat(32), span_kind: 'SERVER',
  started_at: now, service_name: 'local-test-api', http_method: 'GET',
  http_route: '/fixture', http_status: 500, duration_ms: 124, span_error: true,
}
const databaseSpan = {
  ...request, span_kind: 'CLIENT', span_id: '2'.repeat(16), parent_span_id: request.span_id,
  db_system: 'postgresql', db_operation: 'SELECT', http_method: null, http_route: null,
  http_status: null, span_error: false, duration_ms: 25,
}
const noAction = () => {}

export default function Preview() {
  const query = new URLSearchParams(window.location.search)
  const [mode, setMode] = useState(modes.includes(query.get('mode')) ? query.get('mode') : 'database')
  const [status, setStatus] = useState(statuses.includes(query.get('state')) ? query.get('state') : 'empty')
  const [dark, setDark] = useState(query.get('theme') !== 'light')
  const [trace, setTrace] = useState('')
  const closeTrace = useCallback(() => setTrace(''), [])
  const [filters, setFilters] = useState({range:'24h', environment:'', service:''})
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light' }, [dark])
  const populated = status === 'populated'
  const incomplete = status === 'incomplete'
  const state = { loading: status === 'loading', error: status === 'error' ? 'Fixture storage unavailable' : '' }
  const ready = !state.loading && !state.error
  const projectState = {projects:[{id:'fixture', name:'Isolated UI fixture'}]}
  const common = {projectState, currentId:'fixture', onSelect:noAction, onRefresh:noAction, onTrace:setTrace}
  const detail = trace ? {traceId:trace, spans:[request, databaseSpan], loaded:true, truncated:incomplete} : {}
  const db = {
    count: Number(populated), logical_count: Number(incomplete),
    systems: populated ? [{name:'postgresql', count:1, average_ms:25}] : [],
    operations: populated ? [{name:'SELECT', count:1, p95_ms:25}] : [],
    slowest: populated ? [databaseSpan] : [], collections:[], trends:[], endpoints:[],
    unresolved_parent_operations:Number(incomplete),
  }
  const error = {
    fingerprint:'fixture-500', category:'http_server_error', http_status:500, service:request.service_name, method:request.http_method, endpoint:request.http_route,
    count:1, versions:[], traces:[request.trace_id], first_seen_at:now, last_seen_at:now,
  }
  const observed = {...state, report:ready ? {
    database:db, errors:{occurrences:Number(populated), groups:populated ? [error] : [], scope:'Isolated test fixture'},
    sampled_spans:populated ? 2 : Number(incomplete), possibly_truncated:incomplete,
  } : null}
  const recorded = populated || incomplete
  const investigation = {
    ...state, spans:recorded ? [request] : [],
    report:ready ? {
      summary:{requests:Number(recorded), requests_per_minute:0, server_errors:Number(recorded), successful:0, client_errors:0, unknown_status:0},
      endpoints:recorded ? [{...request, requests:1, average_ms:124, p95_ms:124}] : [],
      endpoint_count:Number(recorded), trends:populated ? [
        {at:new Date(timestamp-3600000).toISOString(), requests:1, average_ms:90, p95_ms:90, server_errors:0},
        {at:now, requests:1, average_ms:124, p95_ms:124, server_errors:1},
      ] : [],
      coverage:incomplete ? 'Partial fixture telemetry' : 'Isolated test fixture',
    } : null,
  }
  return <div className="workspace-shell" style={{minHeight:'100vh', padding:16}}>
    <p role="status">SYNTHETIC TEST FIXTURE — NO PRODUCTION TELEMETRY</p>
    <nav aria-label="Fixture controls">
      <label>Interface <select value={mode} onChange={event => {setMode(event.target.value);setTrace('')}}>
        {modes.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label>State <select value={status} onChange={event => {setStatus(event.target.value);setTrace('')}}>
        {statuses.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <button onClick={() => setDark(!dark)}>Toggle theme</button>
    </nav>
    {mode === 'database' || mode === 'errors' ?
      <><ObservationView key={mode} {...common} mode={mode} state={observed} filters={filters} onFilters={setFilters} onThreshold={noAction}/>
        {trace && <TracePanel detail={detail} projectId="fixture" onClose={closeTrace}/>}</> :
      <PerformanceView key={mode} {...common} mode={mode} state={investigation} detail={detail} onCloseTrace={closeTrace}
        onDraft={noAction} onGlobal={noAction} onApply={noAction} onReset={noAction} onEndpoint={noAction}/>}
  </div>
}
createRoot(document.getElementById('root')).render(<Preview/>)
