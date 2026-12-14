import { useState } from 'react'

export function Snippet({ title, code }) {
  const [status, setStatus] = useState('')
  async function copy() { try { await navigator.clipboard.writeText(code); setStatus('Copied') } catch { setStatus('Select the text to copy it') } }
  return <div className="monitor-snippet">
    <div><strong>{title}</strong><span role="status">{status}</span><button type="button" className="ws-secondary obs-small" onClick={copy} aria-label={'Copy ' + title}>Copy</button></div>
    <pre tabIndex={0}><code>{code}</code></pre>
  </div>
}
