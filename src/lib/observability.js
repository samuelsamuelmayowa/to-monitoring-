import { monitoringRequest } from './monitoringApi.js'
import { monitoringDiagnostic } from './monitoringDiagnostics.js'

export function createObservationStore({ request = monitoringRequest } = {}) {
  let state={key:null,loading:false,report:null,error:'',diagnostic:null},version=0,controller
  const listeners=new Set()
  const update=patch=>{state={...state,...patch};listeners.forEach(fn=>fn())}
  const cancel=()=>{version++;controller?.abort()}
  async function load(projectId,filters,threshold=500) {
    cancel();if(!projectId){update({key:null,loading:false,report:null,error:'',diagnostic:null});return}
    const key=JSON.stringify([projectId,filters.range,filters.environment,filters.service,threshold])
    const generation=version;controller=new AbortController();const signal=controller.signal
    update({key,loading:true,report:null,error:'',diagnostic:null})
    const params=new URLSearchParams({range:filters.range,threshold:String(threshold)})
    for(const field of ['environment','service'])if(filters[field])params.set(field,filters[field])
    try {
      const report=await request(`/projects/${encodeURIComponent(projectId)}/observability?${params}`,{signal})
      if(generation!==version || signal.aborted)return
      if(!Array.isArray(report?.database?.systems)||!Array.isArray(report?.errors?.groups))throw new Error('Invalid observability response')
      update({loading:false,report})
    }catch(error){if(generation===version&&!signal.aborted)update({loading:false,error:error.message,diagnostic:monitoringDiagnostic(error)})}
  }
  return {load,cancel,getSnapshot:()=>state,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn)}}
}
export const errorLabels={authentication_failure:'Authentication failure · HTTP 401',authorization_failure:'Authorization failure · HTTP 403',http_client_error:'HTTP client error',http_server_error:'HTTP server error',database_failure:'Database operation failure',dependency_failure:'External HTTP dependency failure',recorded_exception:'Recorded exception',recorded_failure:'Recorded operation failure'}
