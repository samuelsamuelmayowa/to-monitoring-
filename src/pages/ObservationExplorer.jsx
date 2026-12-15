import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Database, ShieldAlert, RefreshCw } from 'lucide-react'
import { createObservationStore, errorLabels } from '../lib/observability.js'
import { milliseconds } from '../lib/investigation.js'
import { createTraceExplorerStore } from '../lib/traceExplorer.js'
import { TraceDetail } from './TraceExplorer.jsx'
import MonitoringError from '../components/MonitoringError.jsx'
import { RelatedInvestigations } from '../components/InvestigationNav.jsx'
import { InvestigationFindings, InvestigationViewPicker } from '../components/MonitoringInvestigation.jsx'
import { InvestigationLearning, Term } from '../components/MonitoringGlossary.jsx'
import { useInvestigationView } from '../lib/investigationView.js'
import { databaseFindings, errorFindings } from '../lib/findings.js'
import './Performance.css'
import './ObservationExplorer.css'

export default function ObservationExplorer({mode='database',projectState,selectedProjectId,onSelectProject,filters,onFilters}) {
  const store=useMemo(()=>createObservationStore(),[])
  const trace=useMemo(()=>createTraceExplorerStore({historical:true}),[])
  const state=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot)
  const traceState=useSyncExternalStore(trace.subscribe,trace.getSnapshot,trace.getSnapshot)
  const [threshold,setThreshold]=useState(500)
  const [view,setView]=useInvestigationView()
  const id=!projectState.error&&!projectState.loading?(projectState.projects.find(p=>p.id===selectedProjectId)?.id||projectState.projects[0]?.id):null
  const key=JSON.stringify([id,filters.range,filters.environment,filters.service,threshold])
  useEffect(()=>{void store.load(id,filters,threshold);return store.cancel},[store,id,filters,threshold])
  useEffect(()=>{trace.selectProject(id);return trace.cancel},[trace,id])
  return <><ObservationView key={`${id}:${mode}`} view={view} onView={setView} mode={mode} state={state.key===key?state:{loading:!!id}} projectState={projectState} currentId={id}
    filters={filters} onFilters={onFilters} onSelect={onSelectProject} threshold={threshold} onThreshold={setThreshold}
    onRefresh={()=>store.load(id,filters,threshold)} onTrace={trace.openTrace}/>
    {traceState.projectId===id&&traceState.detail.traceId&&<TracePanel detail={traceState.detail} projectId={id} onClose={trace.closeTrace} onRetry={()=>trace.openTrace(traceState.detail.traceId)}/>}</>
}
export function TracePanel({detail,projectId,onClose,onRetry}) {
  const panel=useRef(null)
  useEffect(()=>{
    const opener=document.activeElement
    const previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden'
    const dialog=panel.current
    dialog?.querySelector('button')?.focus()
    function keys(event){
      if(event.key==='Escape')onClose?.()
      if(event.key==='Tab'){
        const controls=[...(dialog?.querySelectorAll('button:not(:disabled),select,input,summary,a[href]')||[])]
        const first=controls[0],last=controls.at(-1)
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
      }
    }
    document.addEventListener('keydown',keys)
    return()=>{document.body.style.overflow=previousOverflow;document.removeEventListener('keydown',keys);opener?.focus?.()}
  },[onClose])
  return <div className="obs-trace-backdrop" onClick={onClose}><aside ref={panel} className="obs-trace-panel" role="dialog" aria-modal="true" aria-label="Trace investigation" onClick={e=>e.stopPropagation()}>
    <TraceDetail detail={detail} projectId={projectId} onClose={onClose} onRetry={onRetry} focusHeading={false}/>
    <RelatedInvestigations beforeNavigate={onClose} links={[{ page: 'Log Explorer', reason: 'What the application logged during this trace',
      context: { filters: { service: '' }, logSearch: { traceId: detail.traceId } } }]}/>
  </aside></div>
}
export function ObservationView({mode,state,projectState,currentId,filters,onFilters,onSelect,threshold=500,onThreshold,onRefresh,onTrace,view='simple',onView}) {
  const evidence=useRef(null),engineering=view==='engineering'
  const [technology,setTechnology]=useState(''),[category,setCategory]=useState(''),[text,setText]=useState(''),[page,setPage]=useState(0)
  const data=state.report,db=data?.database,errors=data?.errors
  const errorRows=(errors?.groups||[]).filter(row=>(!category||row.category===category)&&`${row.endpoint||''} ${row.service} ${row.exception_type||''}`.toLowerCase().includes(text.toLowerCase()))
  const groups=(db?.systems||[]).filter(g=>!technology||g.name===technology)
  const slow=(db?.slowest||[]).filter(s=>!technology||s.db_system===technology)
  const update=(key,value)=>{setPage(0);onFilters({...filters,[key]:value})}
  const Icon=mode==='database'?Database:ShieldAlert
  return <div className="performance-page observation-page">
    <header className="te-heading"><div><span className="ws-badge ws-purple"><Icon size={14}/>Captured application evidence</span><h1>{mode==='database'?'Database Explorer':'Error Explorer'}</h1><p>{mode==='database'?'Investigate database-client operations and their recorded request context.':'Group recorded failures and open the traces behind them.'}</p></div><div className="monitor-view-tools"><InvestigationViewPicker view={view} onView={onView}/><button className="ws-secondary" onClick={onRefresh} disabled={!currentId||state.loading}><RefreshCw size={15}/>Refresh</button></div></header>
    <div className="ws-card perf-controls"><label>Application<select value={currentId||''} onChange={e=>onSelect(e.target.value)}>{projectState.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Time range<select value={filters.range} onChange={e=>update('range',e.target.value)}>{[['15m','Last 15 minutes'],['1h','Last hour'],['24h','Last 24 hours'],['7d','Last 7 days']].map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
      <label>Environment<select value={filters.environment} onChange={e=>update('environment',e.target.value)}><option value="">All captured environments</option>{['development','test','staging','production'].map(v=><option key={v}>{v}</option>)}</select></label>
      <details className="obs-advanced"><summary>Advanced filters</summary><label>Service (exact)<input maxLength={100} value={filters.service} onChange={e=>update('service',e.target.value)}/></label>{mode==='database'&&<label>Slow threshold (ms)<input type="number" min="1" max="86400000" value={threshold} onChange={e=>onThreshold(Math.max(1,Math.min(86400000,Number(e.target.value)||500)))}/></label>}</details>
    </div>
    {projectState.error&&<MonitoringError message={projectState.error}/>}
    {!currentId&&!projectState.loading&&!projectState.error&&<section className="ws-card perf-panel"><h2>Select or register an application</h2><p>Connect a service through Applications to begin.</p></section>}
    {state.loading&&<p role="status" className="perf-freshness">Loading captured observability data…</p>}
    {state.error&&<MonitoringError message={state.error} diagnostic={state.diagnostic} onRetry={onRefresh} retryLabel="Retry observability"/>}
    {view==='learning'&&<InvestigationLearning topics={mode==='database'?['Database operation','Latency','P95','Span','Instrumentation']:['Error rate','HTTP status codes','Trace','Service','Log severity']}>
      <p>{mode==='database'?'Each number is how long your application waited for the database. Start with the slowest operation, then open its trace to see which request was waiting.':'Similar problems are grouped together. Start with the largest group of failures, open one trace, and find the first step that failed.'}</p></InvestigationLearning>}
    {data&&<><InvestigationFindings findings={mode==='database'?databaseFindings(data):errorFindings(data)} onEvidence={()=>evidence.current?.focus()} rules={engineering}/>
      <details className="perf-coverage"><summary>Coverage · {data.sampled_spans} captured spans{data.possibly_truncated?' · response cap reached':''}</summary><p>{data.scope}</p><p>{data.start} – {data.end}. Latency describes client elapsed time, including waiting and network time. Database-server health and application availability are not measured.</p><p>Namespaces and collections appear only when collection is explicitly permitted. Messages and stack traces are not collected by this integration.</p></details>
      {data.possibly_truncated&&<p className="te-warning" role="status">Incomplete sample: the response cap was reached. Counts and rankings may omit older operations.</p>}
      {mode==='database'?<>
        <section className="perf-metrics">{[['Observed physical operations',db.count],['Average',milliseconds(db.average_ms)],['P95',milliseconds(db.p95_ms)],['P99',milliseconds(db.p99_ms)],['Recorded failures',db.recorded_error_count],['Slow operations',db.slow_count],['Logical ORM spans',db.logical_count],['Unknown outcomes',db.unknown_outcome_count]].filter(([label])=>engineering||['Observed physical operations','P95','Recorded failures','Slow operations','Unknown outcomes'].includes(label)).map(([label,value])=><article className="ws-card" key={label}><span>{{P95:<Term name="P95"/>,'Observed physical operations':<Term name="Database operation">Database operations</Term>}[label]||label}</span><strong>{value}</strong></article>)}</section>
        {!db.count&&<section className="ws-card perf-panel"><h2>No physical database operations captured</h2><p>Execute a database operation in the instrumented application. Check matching driver instrumentation and preload order. An HTTP request does not necessarily access a database.</p>{db.logical_count>0&&<p>Logical ORM spans were observed, but no physical driver operations were returned.</p>}</section>}
        {db.insufficient_data&&db.count>0&&<p className="te-warning">Small sample: fewer than 100 timed operations. P95/P99 may be unstable.</p>}
        <section className="ws-card perf-panel"><h2>Observed technologies</h2><label>Display technology<select value={technology} onChange={e=>setTechnology(e.target.value)}><option value="">All observed technologies</option>{db.systems.map(g=><option key={g.name}>{g.name}</option>)}</select></label><div className="te-table-wrap"><table className="te-table"><thead><tr><th>Technology</th><th>Operations</th><th>Average</th><th>P95</th><th>P99</th><th>Failures</th></tr></thead><tbody>{groups.map(g=><tr key={g.name}><td>{g.name}</td><td>{g.count}</td><td>{milliseconds(g.average_ms)}</td><td>{milliseconds(g.p95_ms)}</td><td>{milliseconds(g.p99_ms)}</td><td>{g.recorded_error_count}</td></tr>)}</tbody></table></div><p>Nested physical driver spans are deduplicated by their verified same-system ancestor chain. Logical ORM spans are reported separately; missing spans limit this deduction.</p></section>
        {engineering&&<section className="ws-card perf-panel"><h2>Operations and authorized metadata</h2><div className="te-table-wrap"><table className="te-table"><thead><tr><th>Operation</th><th>Count</th><th>P95</th></tr></thead><tbody>{db.operations.map(g=><tr key={g.name}><td>{g.name}</td><td>{g.count}</td><td>{milliseconds(g.p95_ms)}</td></tr>)}</tbody></table></div><p>Observed collection/table names: {db.collections.filter(g=>g.name!=='unknown').map(g=>g.name).join(', ')||'Not collected or unavailable'}.</p></section>}
        <section className="ws-card perf-panel"><h2>Database performance history</h2>{db.trends.length<2&&<p>Not enough observed time buckets to establish a trend.</p>}<div className="te-table-wrap"><table className="te-table"><thead><tr><th>Observed hour</th><th>Operations</th><th>Average</th><th>P95 / P99</th><th>Failures</th></tr></thead><tbody>{db.trends.map(g=><tr key={g.at}><td>{new Date(g.at).toLocaleString()}</td><td>{g.count}</td><td>{milliseconds(g.average_ms)}</td><td>{milliseconds(g.p95_ms)} / {milliseconds(g.p99_ms)}</td><td>{g.recorded_error_count}</td></tr>)}</tbody></table></div></section>
        <section className="ws-card perf-panel"><h2>Related HTTP endpoints</h2>{db.endpoints.length?db.endpoints.map(g=><p key={g.name}><strong>{g.name}</strong> · {g.count} operations · P95 {milliseconds(g.p95_ms)} <button className="ws-secondary obs-small" onClick={()=>onTrace(g.traces[0])}>Open trace</button></p>):<p>No verified HTTP parent chain returned. Shared Trace IDs alone do not prove request ancestry.</p>}<p>{db.unresolved_parent_operations} physical operations have no verified HTTP parent in this sample.</p></section>
        <section ref={evidence} tabIndex={-1} className="ws-card perf-panel"><h2>Slowest recorded operations</h2><div className="te-table-wrap"><table className="te-table"><thead><tr><th>Technology / operation</th><th>Collection</th><th>Duration</th><th>Outcome</th><th>HTTP context</th><th>Evidence</th></tr></thead><tbody>{slow.map(s=><tr key={`${s.trace_id}:${s.span_id}`}><td>{s.db_system} {s.db_operation}</td><td>{s.db_collection||'Unavailable'}</td><td>{milliseconds(s.duration_ms)}</td><td>{s.span_error||s.operation_status==='error'?'Recorded failure':s.operation_status==='ok'?'Recorded OK':'Unknown'}</td><td>{s.related_endpoint||'Parent chain unavailable'}</td><td><button className="ws-secondary obs-small" onClick={()=>onTrace(s.trace_id)}>Trace</button></td></tr>)}</tbody></table></div></section>
      </>:<>
        <section className="perf-metrics"><article className="ws-card"><span>Recorded failed/error spans</span><strong>{errors.occurrences}</strong></article><article className="ws-card"><span>Fingerprinted groups</span><strong>{errors.groups.length}</strong></article></section>
        <section ref={evidence} tabIndex={-1} className="ws-card perf-panel"><h2>Recorded error groups</h2><div className="perf-controls"><label>Category<select value={category} onChange={e=>{setCategory(e.target.value);setPage(0)}}><option value="">All error evidence</option>{Object.entries(errorLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>Search groups<input value={text} onChange={e=>{setText(e.target.value);setPage(0)}}/></label></div>
          {!errors.occurrences?<p>No recorded error evidence in this sample. HTTP 304 is not an error. Missing telemetry does not prove the application is error-free.</p>:!errorRows.length?<p>No groups match these display filters.</p>:<div className="te-table-wrap"><table className="te-table"><thead><tr><th>Category / status</th><th>Service / endpoint</th><th>Count</th><th>First / last observed</th><th>Recorded details</th><th>Trace evidence</th></tr></thead><tbody>{errorRows.slice(page*20,page*20+20).map(g=><tr key={g.fingerprint}><td>{errorLabels[g.category]||'Recorded failure'}{g.http_status&&` · ${g.http_status}`}</td><td>{g.service}<br/>{g.method} {g.endpoint||(g.method?'Route unavailable':'No verified HTTP parent')}</td><td>{g.count}</td><td>{new Date(g.first_seen_at).toLocaleString()}<br/>{new Date(g.last_seen_at).toLocaleString()}</td><td>{g.exception_type||g.operation||'No exception type captured'}<details><summary>Fingerprint and versions</summary><code>{g.fingerprint}</code><p>{g.versions.join(', ')||'Version not captured'}</p></details></td><td>{g.traces.slice(0,3).map((id,i)=><button key={id} className="ws-secondary obs-small" onClick={()=>onTrace(id)}>Trace {i+1}</button>)}</td></tr>)}</tbody></table></div>}
          <button className="ws-secondary" disabled={!page} onClick={()=>setPage(page-1)}>Previous groups</button> <button className="ws-secondary" disabled={(page+1)*20>=errorRows.length} onClick={()=>setPage(page+1)}>Next groups</button><p>{errors.scope}</p><details><summary>How to investigate</summary><p>401: check the test account/session. 403: inspect authorization rules. Other 4xx: review the request contract. 5xx: open trace evidence and correlate recorded dependencies. Recorded failures are observations, not confirmed root causes. Manual incident tracking is not available yet.</p></details>
        </section>
      </>}
      <RelatedInvestigations links={[
        { page: 'Service Map', reason: mode==='database'?'Which services use each database':'Where failures sit between services' },
        { page: 'Log Explorer', reason: 'Errors your services logged', context: { logSearch: { severity: 'ERROR' } } },
        mode==='errors' && { page: 'Deployments', reason: 'Check whether a release happened before the failures' },
        mode==='database' && { page: 'API & Endpoint Explorer', reason: 'Response times of the requests that use the database' },
      ]}/>
    </>}
  </div>
}
