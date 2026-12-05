// Isolated browser fixture only. Not imported by the application or production build.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../../src/index.css'
import '../../src/pages/Workspace.css'
import { PerformanceView } from '../../src/pages/Performance'
import { initialInvestigation } from '../../src/lib/investigation'
const trace='a'.repeat(32), now='2026-12-06T01:00:00Z'
const spans=[{trace_id:trace,span_id:'1'.repeat(16),span_kind:'SERVER',service_name:'fixture-api',started_at:now,received_at:now,duration_ms:100,http_method:'GET',http_route:'/orders/:id',http_status:500,span_error:true},{trace_id:trace,span_id:'2'.repeat(16),parent_span_id:'1'.repeat(16),span_kind:'CLIENT',db_system:'postgresql',db_operation:'SELECT',span_name:'postgresql SELECT',service_name:'fixture-api',started_at:now,received_at:now,duration_ms:40,span_error:false}]
export function Fixture(){
 const[draft,setDraft]=useState(initialInvestigation),[detail,setDetail]=useState({}),[notice,setNotice]=useState('')
 return <main className="workspace-shell" style={{padding:24}}><p role="status">ISOLATED TEST FIXTURE — SYNTHETIC DATA — no customer telemetry</p><p>{notice}</p><PerformanceView currentId="fixture" projectState={{projects:[{id:'fixture',name:'Synthetic test application'}]}} draft={draft} onDraft={(key,value)=>setDraft({...draft,[key]:value})} onApply={()=>setNotice('Test filters applied')} onReset={()=>setDraft(initialInvestigation)} onSelect={()=>{}} onRefresh={()=>setNotice('Test refresh completed')} onAutoRefresh={()=>{}} onEndpoint={row=>{setDraft({...draft,endpoint:row.http_route});setNotice('Test endpoint selected')}} onTrace={()=>setDetail({traceId:trace,spans,loaded:true,historical:true})} onCloseTrace={()=>setDetail({})} detail={detail} state={{loadedAt:Date.parse(now),spans:[spans[0]],report:{summary:{requests:205,requests_per_minute:3.4,average_ms:103,p50_ms:103,p95_ms:194.8,p99_ms:202.96,maximum_ms:205,successful:185,client_errors:0,server_errors:20,unknown_status:0,server_error_rate:20/205},coverage:'Synthetic fixture data only.',endpoint_count:1,endpoints:[{service_name:'fixture-api',http_method:'GET',http_route:'/orders/:id',requests:205,average_ms:103,p95_ms:194.8,p99_ms:202.96,maximum_ms:205,server_errors:20}],trends:[{at:now,requests:205,average_ms:103,p95_ms:194.8,server_errors:20}]}}}/></main>
}
createRoot(document.getElementById('root')).render(<Fixture/> )
