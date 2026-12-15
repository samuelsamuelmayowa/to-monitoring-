import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {createObservationStore} from '../src/lib/observability.js'
const emptyDatabase={count:0,systems:[],operations:[],collections:[],trends:[],slowest:[],endpoints:[],unresolved_parent_operations:0}
const emptyReport={database:emptyDatabase,errors:{occurrences:0,groups:[],scope:'Recorded span evidence'},sampled_spans:0}
const filters={range:'24h',environment:'',service:''}
test('late cross-project results and cancelled reports cannot replace the current application',async()=>{
  let resolveOld;const old=new Promise(resolve=>{resolveOld=resolve})
  const store=createObservationStore({request:path=>path.includes('/old/')?old:Promise.resolve(emptyReport)})
  const pending=store.load('old',filters);await store.load('new',filters);resolveOld({...emptyReport,sampled_spans:900});await pending
  assert.equal(store.getSnapshot().report.sampled_spans,0);assert.match(store.getSnapshot().key,/new/)
  const failed=createObservationStore({request:async()=>{throw Object.assign(new Error('Schema unavailable'),{code:'monitoring_schema_mismatch'})}})
  await failed.load('a',filters);assert.equal(failed.getSnapshot().report,null);assert.equal(failed.getSnapshot().diagnostic.code,'monitoring_schema_mismatch')
})
let vite,View,Performance
before(async()=>{
  vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'})
  View=(await vite.ssrLoadModule('/src/pages/ObservationExplorer.jsx')).ObservationView
  Performance=(await vite.ssrLoadModule('/src/pages/Performance.jsx')).PerformanceView
})
after(async()=>{await vite?.close()})
const props={projectState:{projects:[{id:'a',name:'Isolated test app'}]},currentId:'a',filters,onRefresh:()=>{},onFilters:()=>{},onSelect:()=>{}}
const render=patch=>renderToStaticMarkup(createElement(View,{...props,mode:'database',state:{report:emptyReport},...patch}))
test('Database Explorer distinguishes missing physical telemetry and does not invent trends or database health',()=>{
  const html=render({})
  for(const text of ['Database Explorer','No physical database operations captured','Not enough observed time buckets','Unknown outcomes','No verified HTTP parent chain'])assert.ok(html.includes(text),text)
  assert.ok(!html.includes('Database online'));assert.ok(!html.includes('API &amp; Endpoint Explorer'))
})
test('Error Explorer groups safe evidence and keeps messages/stacks unavailable and HTTP 304 neutral',()=>{
  const html=render({mode:'errors'})
  for(const text of ['Error Explorer','HTTP 304 is not an error','Authentication failure','Authorization failure','No recorded error evidence'])assert.ok(html.includes(text),text)
  assert.ok(!html.includes('Slowest recorded operations'))
  const error=render({mode:'errors',state:{error:'Database unavailable',diagnostic:{title:'Monitoring database unavailable',action:'Retry shortly.'}}})
  assert.ok(error.includes('Retry shortly.'));assert.ok(!error.includes('Recorded failed/error spans'))
})
test('performance, endpoint and trace modes have distinct primary content and a single bucket does not imply a trend',()=>{
  const state={spans:[],report:{summary:{requests:1,requests_per_minute:1,server_errors:0,successful:1,client_errors:0,unknown_status:0},endpoints:[],endpoint_count:0,trends:[{at:new Date().toISOString(),requests:1}]}}
  const renderMode=mode=>renderToStaticMarkup(createElement(Performance,{...props,state,mode,draft:filters}))
  const performance=renderMode('performance'),endpoints=renderMode('endpoints'),traces=renderMode('traces')
  assert.ok(performance.includes('Request performance metrics'));assert.ok(performance.includes('a historical trend cannot be established'))
  assert.ok(!performance.includes('Historical search results'))
  assert.ok(endpoints.includes('Endpoint overview'));assert.ok(endpoints.includes('Understand HTTP outcomes'));assert.ok(!endpoints.includes('Request performance metrics'))
  assert.ok(traces.includes('Captured spans and execution evidence'));assert.ok(!traces.includes('Recorded endpoints'))
  assert.ok(performance.includes('Advanced filters'))
})

test('all five interfaces distinguish pending, failed, empty, partial and recorded evidence',()=>{
  const report={summary:{requests:0,requests_per_minute:0,unknown_status:0},endpoints:[],endpoint_count:0,trends:[]}
  const request={trace_id:'a'.repeat(32),span_id:'b'.repeat(16),http_method:'GET',http_route:'/controlled',http_status:500,started_at:'2026-12-13T00:00:00Z',duration_ms:35}
  const renderPerformance=(mode,state)=>renderToStaticMarkup(createElement(Performance,{...props,mode,state, draft:filters}))
  for(const mode of ['performance','endpoints','traces']){
    assert.match(renderPerformance(mode,{loading:true,spans:[]}),/Querying stored telemetry/)
    assert.match(renderPerformance(mode,{error:'Fixture storage unavailable',spans:[]}),/Retry investigation/)
    assert.match(renderPerformance(mode,{report,spans:[]}),/Application availability remains unknown/)
    assert.match(renderPerformance(mode,{report:{...report,coverage:'Partial fixture coverage'},spans:[]}),/Partial fixture coverage/)
    const populated={...report,summary:{...report.summary,requests:1,server_errors:1},endpoints:[{...request,requests:1}],endpoint_count:1}
    assert.match(renderPerformance(mode,{report:populated,spans:[request]}),/\/controlled/)
  }
  for(const mode of ['database','errors']){
    assert.match(render({mode,state:{loading:true}}),/Loading captured observability data/)
    assert.match(render({mode,state:{error:'Fixture storage unavailable'}}),/Retry observability/)
    assert.match(render({mode}),mode==='database'?/No physical database operations captured/:/No recorded error evidence/)
    assert.match(render({mode,state:{report:{...emptyReport,possibly_truncated:true}}}),/Incomplete sample/)
  }
  const database={...emptyDatabase,count:1,slowest:[{...request,db_system:'postgresql',db_operation:'SELECT'}]}
  assert.match(render({state:{report:{...emptyReport,database}}}),/postgresql SELECT/)
  const errors={occurrences:1,groups:[{category:'http_server_error',http_status:500,endpoint:'/controlled',count:1,versions:[],traces:[request.trace_id]}]}
  assert.match(render({mode:'errors',state:{report:{...emptyReport,errors}}}),/\/controlled/)
  // A request with no matched route (usually a 404) is not a missing parent.
  const unmatched=(method)=>({occurrences:1,groups:[{category:'http_client_error',http_status:404,method,endpoint:null,count:1,versions:[],traces:[request.trace_id]}]})
  const html=render({mode:'errors',state:{report:{...emptyReport,errors:unmatched('GET')}}})
  assert.match(html,/GET Route unavailable/); assert.doesNotMatch(html,/No verified HTTP parent/)
  assert.match(render({mode:'errors',state:{report:{...emptyReport,errors:unmatched(null)}}}),/No verified HTTP parent/)
})
