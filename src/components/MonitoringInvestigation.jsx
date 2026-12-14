import MonitoringError from './MonitoringError.jsx'
import { RULE_TEXT } from '../lib/findings.js'
import { GlossaryButton } from './MonitoringGlossary.jsx'
import './MonitoringInvestigation.css'

const TIME_RANGES = [['15m', '15 minutes'], ['1h', '1 hour'], ['24h', '24 hours'], ['7d', '7 days']]
const VIEWS = [['simple', 'Simple View'], ['engineering', 'Engineering View'], ['learning', 'Learning View']]

export function InvestigationContext({ projects, project, onProject, filters, onFilters, ranges = TIME_RANGES, children }) {
  const change = (field, value) => onFilters({ ...filters, [field]: value })
  return <div className="perf-controls">
    <label>Application<select value={project || ''} onChange={event => onProject(event.target.value)}>
      {!project && <option value="">Select an application</option>}
      {projects.map(app => <option key={app.id} value={app.id}>{app.name}</option>)}
    </select></label>
    <label>Time range<select value={filters.range} onChange={event => change('range', event.target.value)}>
      {ranges.map(([value, title]) => <option key={value} value={value}>Last {title}</option>)}
    </select></label>
    <label>Environment<select value={filters.environment || ''} onChange={event => change('environment', event.target.value)}>
      <option value="">All environments</option>
      {['production', 'staging', 'development', 'test'].map(value => <option key={value}>{value}</option>)}
    </select></label>
    {children}
  </div>
}

export function InvestigationViewPicker({ view, onView }) {
  return <div className="monitor-view-tools">
    <div role="group" aria-label="Investigation detail" className="monitor-view-picker">
      {VIEWS.map(([value, label]) => <button type="button" className="ws-secondary" key={value}
        aria-pressed={view === value} onClick={() => onView(value)}>{label}</button>)}
    </div>
    <GlossaryButton/>
  </div>
}

export function InvestigationMetrics({ metrics }) {
  return <dl className="monitor-compact-metrics">
    {metrics.map(({ label, value, help }, index) => <div className="ws-card" key={index}>
      <dt>{label}</dt><dd>{value}</dd>
      {help && <dd><details><summary>About this metric</summary>{help}</details></dd>}
    </div>)}
  </dl>
}

export function InvestigationState({ loading, error, diagnostic, title, children, onRetry }) {
  if (loading) return <p className="ws-card perf-panel" role="status">Loading telemetry…</p>
  if (error && ![401, 403, 404].includes(error.status)) return <MonitoringError message={error.message} diagnostic={diagnostic} onRetry={onRetry}/>
  return <section className="ws-card perf-panel" aria-label={title}>
    <h2>{title}</h2>{children}
  </section>
}

// Every finding answers the same six questions, in the same order.
export function InvestigationFinding({ finding, onEvidence }) {
  const rows = [
    ['Where', `${finding.scope} · ${finding.window}`], ['Why it matters', finding.impact],
    ['Possible factors', finding.possible], ['Not known', finding.limit], ['Investigate next', finding.next],
  ]
  return <article className={'ws-card monitor-finding' + (finding.priority === 'Note' ? '' : ' review')}>
    <h3>{finding.title}</h3>
    <p>{finding.evidence}</p>
    <dl>{rows.filter(([, text]) => text).map(([label, text]) => <div key={label} style={{ display: 'contents' }}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
    {onEvidence && <button type="button" className="ws-secondary" onClick={onEvidence}>{finding.action}</button>}
  </article>
}

export function InvestigationFindings({ findings, onEvidence, rules = false }) {
  if (!findings.length) return null
  return <section className="monitor-findings" aria-label="What the recorded evidence shows">
    {findings.map(finding => <InvestigationFinding key={finding.title} finding={finding}
      onEvidence={finding.action && onEvidence ? () => onEvidence(finding) : undefined}/>)}
    {rules && <details className="perf-coverage"><summary>How these findings are decided</summary>{RULE_TEXT.map(text => <p key={text}>{text}</p>)}</details>}
  </section>
}
