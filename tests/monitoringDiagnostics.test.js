import { test } from 'node:test'
import assert from 'node:assert/strict'
import { authRequest } from '../src/lib/authApi.js'
import { createInvestigationStore } from '../src/lib/investigation.js'
import { createTraceExplorerStore } from '../src/lib/traceExplorer.js'
import { monitoringDiagnostic, telemetryEmptyState } from '../src/lib/monitoringDiagnostics.js'

test('transport retains safe structured diagnostics and HTTP status', async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async()=>new Response(JSON.stringify({error:'Schema unavailable',code:'monitoring_schema_mismatch',action:'Compare schema and cache.',retryable:false}),{status:503})
  try {
    await assert.rejects(authRequest('/projects',{baseUrl:'/api/monitoring'}),error=>{
      assert.equal(error.status,503);assert.equal(error.code,'monitoring_schema_mismatch')
      assert.equal(error.action,'Compare schema and cache.');assert.equal(error.retryable,false);return true
    })
  } finally {globalThis.fetch=original}
})
test('investigation failures preserve diagnosis without inventing empty telemetry',async()=>{
  const failure=Object.assign(new Error('Permission denied'),{code:'monitoring_storage_permission_denied',action:'Review backend grants.',retryable:false})
  const store=createInvestigationStore({request:async()=>{throw failure}})
  await store.load('a')
  const state=store.getSnapshot();assert.equal(state.report,null)
  assert.equal(state.diagnostic.title,'Monitoring storage permissions need review')
  assert.equal(state.diagnostic.action,'Review backend grants.')
  const trace=createTraceExplorerStore({request:async()=>{throw failure}})
  trace.selectProject('a');await trace.refresh()
  assert.equal(trace.getSnapshot().list.loaded,false)
  assert.equal(trace.getSnapshot().list.diagnostic.code,failure.code)
})
test('user permissions, authentication, routing and rate limits stay distinct from database errors',()=>{
  for(const [status,title] of [[401,'Sign in required'],[403,'Insufficient permissions'],[404,'Application or monitoring route unavailable'],[429,'Monitoring request limit reached']]) {
    assert.equal(monitoringDiagnostic({status}).title,title)
  }
  assert.ok(!monitoringDiagnostic(new Error('Failed to fetch')).action.includes('apply'))
})

test('no received telemetry, no recent activity, empty search and failed status remain distinct',()=>{
  assert.equal(telemetryEmptyState({data:{has_received:false,connected:false}}).title,'Application connection not verified')
  assert.match(telemetryEmptyState({data:{has_received:true,connected:false}}).message,/previously/)
  assert.match(telemetryEmptyState({data:{has_received:true,connected:true}}).message,/filters and time range/)
  assert.match(telemetryEmptyState({error:'Unavailable'}).title,/unknown/)
  assert.match(telemetryEmptyState(undefined).title,/unknown/)
})
