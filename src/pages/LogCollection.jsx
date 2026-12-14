import { useState } from 'react'
import { monitoringRequest } from '../lib/monitoringApi.js'
import { Snippet } from '../components/Snippet.jsx'
import { LOG_INSTALL, LOG_PINO, LOG_WINSTON, logEnv } from '../lib/logSetup.js'

// The owner's switch plus the integration steps. Settings load when the section
// opens, so a normal log search makes no extra request.
export default function LogCollection({ project, configured, onChanged }) {
  const [settings, setSettings] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [library, setLibrary] = useState('pino')
  const path = '/projects/' + encodeURIComponent(project) + '/log-settings'

  async function request(body) {
    setBusy(true); setError('')
    try {
      setSettings(await monitoringRequest(path, body ? { method: 'PUT', body } : {}))
      if (body) onChanged?.()
    } catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  const enabled = settings?.ingestion_enabled ?? configured
  return <section className="ws-card perf-panel monitor-log-collection" aria-label="Log collection">
    {!configured && <button type="button" className="ws-primary" disabled={busy} onClick={() => request({ ingestion_enabled: true })}>{busy ? 'Saving…' : 'Turn on log collection'}</button>}
    <details onToggle={event => { if (event.currentTarget.open && !settings && !busy) void request() }}>
      <summary>Log collection settings and setup</summary>
      {settings && <>
        {!settings.receiver_enabled && <p role="status" className="te-warning">The server is not accepting logs yet. An administrator must enable log ingestion on the backend.</p>}
        <div className="perf-controls">
          <label>Keep logs for<select value={settings.retention_days} disabled={busy} onChange={event => request({ retention_days: Number(event.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 7].map(days => <option key={days} value={days}>{days} {days === 1 ? 'day' : 'days'}</option>)}
          </select></label>
          <button type="button" className="ws-secondary" disabled={busy} onClick={() => request({ ingestion_enabled: !enabled })}>{busy ? 'Saving…' : enabled ? 'Turn off log collection' : 'Turn on log collection'}</button>
        </div>
        <p>Choosing a shorter period also removes older stored logs. Turning collection off keeps the logs you already have until they expire.</p>
        <p>{settings.messages_allowed ? 'Message text is stored only when it exactly matches a phrase your administrator approved.' : 'Message text is not stored. You will see event names such as order.created.'}</p>
      </>}
      <h3>Send logs from a Node.js backend</h3>
      <p>Only events you label with an <code>eventCode</code> are sent. The file never captures console output, and it ignores every field except route, method, status, durationMs, attempt, job and errorType. Never put names, emails or secrets in an event code.</p>
      <p>1. <a href="/monitoring-logs.cjs" download>Download monitoring-logs.cjs</a> into your backend folder and install its packages.</p>
      <Snippet title="Packages" code={LOG_INSTALL}/>
      <p>2. Add these to your private server settings, using the same ingestion key as your traces.</p>
      <Snippet title="Backend .env" code={logEnv()}/>
      <p>3. Connect the logger you already use.</p>
      <div className="perf-controls"><label>Logger<select value={library} onChange={event => setLibrary(event.target.value)}><option value="pino">Pino 9</option><option value="winston">Winston 3</option></select></label></div>
      <Snippet title={library === 'pino' ? 'Pino setup' : 'Winston setup'} code={library === 'pino' ? LOG_PINO : LOG_WINSTON}/>
      <p>If tracing is also installed, logs written during a request are linked to its trace automatically. Pino 9.14.0 and Winston 3 were tested end to end; other loggers have not been verified.</p>
    </details>
    {error && <p role="alert" className="ws-error">{error}</p>}
  </section>
}
