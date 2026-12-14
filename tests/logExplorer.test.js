import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { MemoryRouter } from 'react-router-dom'
import { logFinding, logQuery } from '../src/lib/logExplorer.js'

let server, View, Details
const projectState={projects:[{id:'fixture',name:'Test app'}]}
const filters={range:'24h',environment:'test',service:'worker'}
const row={id:'one',severity:'ERROR',severity_number:17,event_code:'worker.failed',service_name:'worker',
  occurred_at:'2026-12-14T12:00:00Z',message:'<img onerror=alert(1)>',trace_id:'a'.repeat(32)}
const report={configured:true,available:1,summary:{total:1,errors:1,warnings:0,unknown:0},
  window:{start:'2026-12-13T12:00:00Z',end:'2026-12-14T12:00:00Z'},latest_received_at:row.occurred_at,
  trends:[{at:row.occurred_at,count:1}],services:[{service_name:'worker',count:1}],rows:[row]}
before(async()=>{
  server=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'})
  const module=await server.ssrLoadModule('/src/pages/LogExplorer.jsx')
  View=module.LogExplorerView;Details=module.LogRecordDetails
})
after(async()=>{await server?.close()})
const render=(state,view='simple')=>renderToStaticMarkup(createElement(MemoryRouter,null,createElement(View,{projectState,project:'fixture',filters,state,view})))

test('Log Explorer distinguishes loading, permissions, backend failures and empty telemetry',()=>{
  assert.match(render({loading:true}),/Loading telemetry/)
  assert.match(render({error:Object.assign(new Error('Denied'),{status:403})}),/Log access denied/)
  assert.match(render({error:new Error('Storage unavailable')}),/Storage unavailable/)
  const empty={...report,rows:[],summary:{total:0}}
  assert.match(render({data:empty}),/No logs match/)
  assert.match(render({data:{...empty,available:0}}),/No retained logs/)
  assert.match(render({data:{...empty,configured:false}}),/Log collection is off/)
})
test('Log Explorer renders a compact single bucket, evidence and escaped messages',()=>{
  const html=render({data:report},'engineering')
  assert.match(html,/one recorded time bucket/)
  assert.match(html,/Coverage and timestamps/)
  assert.match(html,/&lt;img onerror=alert\(1\)&gt;/)
  assert.doesNotMatch(html,/<img onerror/)
  assert.match(renderToStaticMarkup(createElement(Details,{record:row,view:'engineering'})),/Open related trace/)
  assert.match(renderToStaticMarkup(createElement(Details,{record:{...row,trace_id:null}})),/has no trace context/)
})
test('findings describe recorded counts and log searches retain context',()=>{
  assert.match(logFinding(report,'worker').evidence,/1 of 1/)
  assert.equal(logFinding({...report,summary:{total:2,errors:0}},'worker'),null)
  const query=new URLSearchParams(logQuery(filters,{severity:'ERROR',traceId:row.trace_id},'cursor'))
  for(const [key,value] of [['range','24h'],['environment','test'],['service','worker'],['trace_id',row.trace_id]]) assert.equal(query.get(key),value)
})

test('Learning View explains a log investigation in context',()=>{
  const html=render({data:report},'learning')
  for(const term of ['Learning View','Understand the evidence','Log severity','Instrumentation','Investigate next']) assert.ok(html.includes(term),term)
})
