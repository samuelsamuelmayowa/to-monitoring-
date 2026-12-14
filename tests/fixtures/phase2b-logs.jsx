import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { LogExplorerView, LogRecordDetails } from '../../src/pages/LogExplorer.jsx'
import { InvestigationPanel } from '../../src/components/InvestigationPanel.jsx'
import '../../src/index.css'
import '../../src/components/ThemeToggle.css'
import '../../src/pages/Workspace.css'

const params = new URLSearchParams(location.search)
document.documentElement.dataset.theme = params.get('theme') === 'light' ? 'light' : 'dark'
const time = '2026-12-14T02:31:00Z'
const row = { id:'fixture-1', occurred_at:time, received_at:time, service_name:'warehouse-worker',
  service_version:'1.8.0', environment:'test', event_code:'worker.job_failed',
  error_type:'TimeoutError', message:'Job could not finish', severity:'ERROR',
  severity_number:17, trace_id:'f'.repeat(32), span_id:'e'.repeat(16) }
const rows = [row, { ...row,id:'fixture-2',occurred_at:'2026-12-14T02:29:00Z',
  event_code:'worker.slow',message:'Remote check took longer',severity:'WARN',severity_number:13,trace_id:null }]
const populated = {
  configured:true,available:2,summary:{total:2,errors:1,warnings:1,unknown:0},
  window:{start:'2026-12-14T02:15:00Z',end:'2026-12-14T02:35:00Z'},bucket:'minute',latest_received_at:time,
  services:[{service_name:'warehouse-worker',count:2}],trends:rows.map(item=>({at:item.occurred_at,count:1})).reverse(),rows,
}
export default function Fixture() {
  const [view,setView]=useState(['engineering','learning'].includes(params.get('view')) ? params.get('view') : 'simple')
  const [mode,setMode]=useState(params.get('state') || 'populated')
  const [filters,setFilters]=useState({range:'1h',environment:'test',service:''})
  const [draft,setDraft]=useState({q:'',severity:'',version:'',traceId:'',eventCode:'',errorType:''})
  const [selected,setSelected]=useState(params.has('detail') ? row : null)
  const data=mode==='populated' ? populated
    : mode==='incomplete' ? {...populated,rows:[rows[1]],trends:populated.trends.slice(0,1),summary:{total:1,errors:0,warnings:1,unknown:0}}
    : {...populated,available:0,rows:[],trends:[],summary:{total:0,errors:0,warnings:0,unknown:0}}
  const state=mode==='loading' ? {loading:true} : mode==='error' ? {error:new Error('Fixture storage is unavailable.')} : {data}
  return <div className="workspace-shell" style={{minHeight:'100vh',padding:16}}>
    <p role="status">SYNTHETIC UI FIXTURE · NO PRODUCTION DATA</p>
    <label>Fixture state <select value={mode} onChange={event=>setMode(event.target.value)}>
      {['populated','incomplete','empty','loading','error'].map(value=><option key={value}>{value}</option>)}
    </select></label>
    <LogExplorerView projectState={{projects:[{id:'fixture',name:'Warehouse fixture'}]}} project="fixture"
      filters={filters} onFilters={setFilters} draft={draft} onDraft={setDraft} onApply={()=>{}}
      view={view} onView={setView} state={state} onSelect={setSelected}/>
    {selected && <InvestigationPanel title="Log evidence" onClose={()=>setSelected(null)}><LogRecordDetails record={selected} view={view}/></InvestigationPanel>}
  </div>
}
createRoot(document.getElementById('root')).render(<MemoryRouter><Fixture/></MemoryRouter>)
