import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createServer } from 'vite'
let server, View
before(async()=>{
  server=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'})
  View=(await server.ssrLoadModule('/src/pages/ServiceMap.jsx')).ServiceMapView
})
after(async()=>{await server?.close()})
const empty={nodes:[],edges:[],missing_parents:0,unidentified_http:0,omitted_edges:0,omitted_nodes:0,sampled_spans:0,window:{start:'2026-12-14T00:00:00Z',end:'2026-12-14T01:00:00Z'}}
const render=(report,view='simple')=>renderToStaticMarkup(createElement(MemoryRouter,null,createElement(View,{report,view})))
test('Service Map supplies a readable empty state and a contextual learning view',()=>{
  assert.match(render(empty),/No dependency connections observed/)
  assert.match(render(empty,'learning'),/Understand the map/)
  assert.match(render(empty,'learning'),/Instrumentation/)
})
test('Service Map graph and table show observed edges, unknown destinations and partial samples',()=>{
  const report={...empty,nodes:[{id:'s',kind:'service',label:'Gateway'},{id:'u',kind:'unidentified',label:'Unidentified HTTP destination'}],
    edges:[{id:'edge',from:'s',to:'u',count:1,recorded_error_count:0,average_ms:12,p95_ms:12}],
    missing_parents:2,unidentified_http:1,sampled_spans:1000,possibly_truncated:true}
  const html=render(report)
  assert.match(html,/Observed service dependency diagram/)
  assert.match(html,/Unidentified HTTP destination/)
  assert.match(html,/Partial sample/)
  assert.match(html,/Observed connection evidence/)
})
