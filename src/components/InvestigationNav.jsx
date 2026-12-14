import { createContext, useContext } from 'react'
import { ArrowRight } from 'lucide-react'
import './MonitoringInvestigation.css'

// The workspace provides { available: Set<page>, go(page, context) }. Without a
// provider (tests, fixtures) links simply do not render, so a screen can never
// offer an investigation that the workspace cannot open.
const InvestigationNav = createContext(null)
export const InvestigationNavProvider = InvestigationNav.Provider
export const useInvestigationNav = () => useContext(InvestigationNav)

// links: [{ page, reason, context }]. `context` may carry filters, a trace or a
// log search. Project and account never travel here: the API rechecks both.
export function RelatedInvestigations({ links, heading = 'Continue investigating', beforeNavigate }) {
  const nav = useInvestigationNav()
  const usable = nav ? links.filter(link => link && nav.available.has(link.page)) : []
  if (!usable.length) return null
  return <nav className="monitor-related" aria-label={heading}>
    <strong>{heading}</strong>
    <ul>{usable.map(link => <li key={link.page + link.reason}>
      <button type="button" className="ws-secondary obs-small" onClick={() => { beforeNavigate?.(); nav.go(link.page, link.context) }}>{link.page}<ArrowRight size={13} aria-hidden="true"/></button>
      <span>{link.reason}</span>
    </li>)}</ul>
  </nav>
}
