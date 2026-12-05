import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
let vite, View
before(async()=>{vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'});View=(await vite.ssrLoadModule('/src/pages/Performance.jsx')).PerformanceView})
after(async()=>{await vite?.close()})
const props={projectState:{projects:[{id:'a',name:'Private API'}]},currentId:'a',state:{spans:[],report:null}}
const render=patch=>renderToStaticMarkup(createElement(View,{...props,...patch}))
test('performance UI exposes server filters and migration recovery without invented metrics',()=>{
  const html=render({state:{spans:[],error:'Storage not ready'}})
  for(const text of ['Search history','Normalized endpoint (exact)','Minimum duration','Retry investigation','migration needs review'])assert.ok(html.includes(text),text)
  assert.ok(!html.includes('Confirmed observation'))
})
test('performance UI discloses coverage, unknown latency, complete aggregates and planned availability',()=>{
  const html=render({state:{spans:[],report:{summary:{requests:0,requests_per_minute:0,p95_ms:null,server_error_rate:null,unknown_status:0,client_errors:0,server_errors:0,successful:0},endpoints:[],trends:[],endpoint_count:0,coverage:'Stored telemetry only'}}})
  for(const text of ['Unknown','Insufficient data','independent of displayed pages','Accessible chart data','Recorded endpoints'])assert.ok(html.includes(text),text)
  assert.ok(!html.includes('Available now'))
})
