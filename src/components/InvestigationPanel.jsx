import { useEffect, useRef } from 'react'
import './MonitoringInvestigation.css'

// Native modal side panel: traps focus, closes with Escape or a click on the
// backdrop, and returns focus to whatever opened it.
export function InvestigationPanel({ title, onClose, children }) {
  const dialog = useRef(null)
  useEffect(() => {
    const node = dialog.current
    const opener = document.activeElement
    const overflow = document.body.style.overflow
    if (node && !node.open) node.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      if (node?.open) node.close()
      document.body.style.overflow = overflow
      opener?.focus?.()
    }
  }, [])
  return <dialog ref={dialog} className="monitor-investigation-panel ws-card" aria-label={title}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="monitor-panel-body">
      <header className="te-heading">
        <h2>{title}</h2><button type="button" className="ws-secondary" onClick={onClose}>Close</button>
      </header>
      {children}
    </div>
  </dialog>
}
