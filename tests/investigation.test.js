import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createInvestigationStore, investigationParams, initialInvestigation } from '../src/lib/investigation.js'
import { createTraceExplorerStore } from '../src/lib/traceExplorer.js'
const report = { summary: { requests: 205 }, endpoints: [], trends: [] }
test('historical search freezes the window across cursor pages and keeps aggregates separate', async () => {
  const calls = []
  const store = createInvestigationStore({ now: () => Date.parse('2026-12-06T12:00:00Z'), request: async path => {
    calls.push(path)
    return path.includes('/performance?') ? report : { spans: [{ id: calls.length }], next_cursor: path.includes('cursor=') ? null : 'opaque-token' }
  } })
  await store.load('a', initialInvestigation)
  const first = store.getSnapshot().spans
  await store.load('a', initialInvestigation, true)
  assert.equal(calls.filter(p => p.includes('/performance?')).length, 1)
  assert.equal(store.getSnapshot().report.summary.requests, 205)
  assert.notDeepEqual(store.getSnapshot().spans, first)
  const firstQuery = new URLSearchParams(calls[0].split('?')[1]), lastQuery = new URLSearchParams(calls.at(-1).split('?')[1])
  assert.equal(firstQuery.get('start'),lastQuery.get('start')); assert.equal(firstQuery.get('end'),lastQuery.get('end'))
  assert.equal(lastQuery.get('cursor'),'opaque-token')
})
test('late cross-project responses cannot overwrite the current investigation; errors stay unknown', async () => {
  let resolveOld
  const old = new Promise(resolve => { resolveOld = resolve })
  const store = createInvestigationStore({ request: path => path.includes('/a/') ? old : Promise.resolve(path.includes('/performance?') ? report : {spans:[],next_cursor:null}) })
  const before = store.load('a'); await store.load('b'); resolveOld({spans:[],...report}); await before
  assert.equal(store.getSnapshot().projectId,'b'); assert.equal(store.getSnapshot().report.summary.requests,205)
  const failed = createInvestigationStore({request:async()=>{throw new Error('Storage not ready')}})
  await failed.load('a'); assert.equal(failed.getSnapshot().report,null); assert.match(failed.getSnapshot().error,/Storage/)
})
test('comparison uses the preceding equal interval and seven-day queries do not exceed retention', async () => {
  const calls=[]
  const store=createInvestigationStore({request:async path=>{calls.push(path);return path.includes('/performance?')?report:{spans:[]}}})
  await store.load('a',{...initialInvestigation,compare:true})
  const perf=calls.filter(p=>p.includes('/performance?')).map(p=>new URLSearchParams(p.split('?')[1]))
  assert.equal(perf[0].get('start'),perf[1].get('end'))
  assert.equal(Date.parse(perf[0].get('end'))-Date.parse(perf[0].get('start')),Date.parse(perf[1].get('end'))-Date.parse(perf[1].get('start')))
  assert.equal(investigationParams({...initialInvestigation,range:'7d'},604800000).get('start'),'1970-01-01T00:00:00.000Z')
})
test('historical trace details fetch beyond 100 spans and preserve partial-trace evidence', async () => {
  const id='a'.repeat(32);let calls=0
  const store=createTraceExplorerStore({historical:true,request:async()=>{
    const base=calls++*100
    return {spans:Array.from({length:100},(_,i)=>({trace_id:id,span_id:(base+i+1).toString(16).padStart(16,'0'),service_name:'api',span_kind:'INTERNAL',span_error:false,started_at:new Date().toISOString(),duration_ms:1})),next_cursor:calls===1?'next':null}
  }})
  store.selectProject('a');await store.openTrace(id)
  assert.equal(calls,2);assert.equal(store.getSnapshot().detail.spans.length,200);assert.equal(store.getSnapshot().detail.truncated,false)
})
