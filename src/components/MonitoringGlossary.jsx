import { useEffect, useId, useRef, useState } from 'react'
import { BookOpen } from 'lucide-react'
import { glossary, learningResources } from '../lib/glossary.js'
import { InvestigationPanel } from './InvestigationPanel.jsx'
import { useInvestigationNav } from './InvestigationNav.jsx'
import './MonitoringInvestigation.css'

const entryFor = name => Object.hasOwn(glossary, name) ? glossary[name] : null

export function GlossaryTerm({ name }) {
  const entry = entryFor(name)
  if (!entry) return null
  return <details className="monitor-glossary-term">
    <summary>{name}</summary>
    <p>{entry[0]}</p><p><strong>Example</strong> {entry[1]}</p>
  </details>
}

// An inline word that explains itself. Opens by click, tap or keyboard rather
// than hover, so it also works on touch screens. Escape or leaving closes it.
export function Term({ name, children = name }) {
  const entry = entryFor(name)
  const [open, setOpen] = useState(false)
  const area = useRef(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    const dismiss = event => {
      if (event.type === 'keydown' ? event.key === 'Escape' : !area.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', dismiss)
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', dismiss) }
  }, [open])
  if (!entry) return children
  return <span className="monitor-term" ref={area} onBlur={event => { if (!area.current?.contains(event.relatedTarget)) setOpen(false) }}>
    <button type="button" aria-expanded={open} aria-controls={id} aria-label={`${name}: explain this term`} onClick={() => setOpen(!open)}>{children}</button>
    <span id={id} role="note" hidden={!open} className="monitor-term-card"><strong>{name}</strong> {entry[0]} <em>{entry[1]}</em></span>
  </span>
}

export function GlossaryButton() {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const matches = Object.keys(glossary).sort((a, b) => a.localeCompare(b))
    .filter(name => (name + ' ' + glossary[name].join(' ')).toLowerCase().includes(search.trim().toLowerCase()))
  return <>
    <button type="button" className="ws-secondary" onClick={() => setOpen(true)}><BookOpen size={15} aria-hidden="true"/>Glossary</button>
    {open && <InvestigationPanel title="Glossary" onClose={() => setOpen(false)}>
      <div className="perf-controls"><label>Find a term<input type="search" value={search} onChange={event => setSearch(event.target.value)}/></label></div>
      {matches.map(name => <GlossaryTerm key={name} name={name}/>)}
      {!matches.length && <p role="status">No term matches “{search}”.</p>}
    </InvestigationPanel>}
  </>
}

export function InvestigationLearning({ topics, heading = 'Understand the evidence', resource, children }) {
  const nav = useInvestigationNav()
  const course = learningResources[resource]
  return <section className="ws-card perf-panel monitor-learning" aria-label={heading}>
    <h2>{heading}</h2>
    {children}
    <div className="monitor-learning-topics">{topics.map(name => <GlossaryTerm key={name} name={name}/>)}</div>
    {(nav || course) && <p className="monitor-learning-links">
      {nav && <button type="button" className="ws-secondary" onClick={() => nav.go('Learn Monitoring')}>Open Learn Monitoring</button>}
      {course && <a href={course.href} target="_blank" rel="noreferrer">{course.label}</a>}
    </p>}
  </section>
}
