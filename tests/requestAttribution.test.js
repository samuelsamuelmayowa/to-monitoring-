import { test } from 'node:test'
import assert from 'node:assert/strict'
import { requestAttribution } from '../src/lib/requestAttribution.js'
const start=Date.parse('2026-12-06T00:00:00Z')
const root={trace_id:'trace',span_id:'root',started_at:new Date(start).toISOString(),duration_ms:100}
const child=(id,at,ms,extra={})=>({...root,span_id:id,parent_span_id:'root',started_at:new Date(start+at).toISOString(),duration_ms:ms,span_kind:'CLIENT',db_system:'mysql',...extra})
test('nested and overlapping operations partition wall-clock time without double counting',()=>{
  const result=requestAttribution([root,child('a',10,60),child('b',20,20,{parent_span_id:'a'}),child('c',50,40,{db_system:null,http_method:'GET'})],root)
  assert.deepEqual(result,{database:40,external_http:20,internal:0,overlapping_categories:20,unattributed:20})
  assert.equal(Object.values(result).reduce((a,b)=>a+b),100)
})
test('missing parents, cycles and unrelated traces do not establish request attribution',()=>{
  const result=requestAttribution([root,child('a',0,200,{parent_span_id:'missing'}),child('b',0,100,{trace_id:'other'}),child('c',0,100,{parent_span_id:'c'})],root)
  assert.equal(result.unattributed,100)
  assert.equal(requestAttribution([],{...root,duration_ms:null}),null)
})
