// Deterministic findings for every monitoring screen. Each one is computed from
// the recorded numbers by the documented rules below. A finding states what was
// recorded; it never names a root cause, and "no finding" never means "healthy".
export const RULES = Object.freeze({
  repeatedErrors: 5, // this many or more is "Review soon"
  stableSample: 100, // timings needed before P95 is used in a finding
  comparableSample: 30, // requests needed before a proportion is described
  slowRequestMs: 1000, // P95 at or above this is called slow
  tailRatio: 4, tailMs: 500, // P95 at least 4x the median, and at least 500 ms
  rejectedShare: 0.2, // share of 4xx answers worth mentioning
})
export const RULE_TEXT = [
  `Repeated means ${RULES.repeatedErrors} or more recorded failures.`,
  `Slow means a P95 of ${RULES.slowRequestMs} ms or more from at least ${RULES.stableSample} timed operations.`,
  `Uneven means a P95 at least ${RULES.tailRatio} times the median and ${RULES.tailMs} ms or more.`,
  `Rejected requests (HTTP 4xx) are mentioned from ${RULES.rejectedShare * 100}% of at least ${RULES.comparableSample} requests, and are not counted as failures.`,
]

const ms = value => Math.round(Number(value)).toLocaleString('en-US') + ' ms'
const share = (part, whole) => (100 * part / whole).toFixed(part / whole < 0.1 ? 1 : 0) + '%'
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`
const stamp = value => new Date(value).toISOString().slice(0, 16).replace('T', ' ')
export const windowText = window => window?.start && window?.end ? `${stamp(window.start)} to ${stamp(window.end)} UTC` : 'Selected time range'
const level = count => count >= RULES.repeatedErrors ? 'Review soon' : 'Review'

export function performanceFindings(report, filters = {}) {
  const { summary, endpoints = [] } = report
  const total = Number(summary.requests)
  if (!total) return []
  const base = { scope: filters.endpoint || filters.service || 'All recorded services', window: windowText(report.window) }
  const found = []
  if (summary.server_errors > 0) {
    const worst = [...endpoints].filter(row => row.server_errors > 0).sort((a, b) => b.server_errors - a.server_errors)[0]
    found.push({ ...base, key: 'errors', title: summary.server_errors >= RULES.repeatedErrors ? 'Requests are failing repeatedly' : 'Some requests failed', priority: level(summary.server_errors),
      evidence: `${summary.server_errors} of ${total} recorded requests ended with a server error (HTTP 5xx), ${share(summary.server_errors, total)}.`,
      ...(worst && { scope: `${worst.service_name} · ${worst.http_method} ${worst.http_route || 'route unavailable'} has the most (${worst.server_errors})`, target: worst }),
      impact: 'People using these requests probably did not get what they asked for.',
      possible: 'The application code, a database or another service it calls can all produce a server error.',
      limit: 'The response code alone does not show which of these happened.',
      next: 'Open a failed request and look for the operation inside it that also failed.', action: 'See failed requests' })
  }
  const stable = total >= RULES.stableSample
  if (stable && summary.p95_ms >= RULES.slowRequestMs) {
    const slowest = [...endpoints].filter(row => row.requests >= RULES.stableSample).sort((a, b) => b.p95_ms - a.p95_ms)[0]
    found.push({ ...base, key: 'slow', title: 'Some requests are slow', priority: 'Review',
      evidence: `95% of ${total} requests finished within ${ms(summary.p95_ms)}; the rest took longer. The middle request took ${ms(summary.p50_ms)}.`,
      ...(slowest && { scope: `${slowest.service_name} · ${slowest.http_method} ${slowest.http_route || 'route unavailable'} is the slowest busy endpoint`, target: slowest }),
      impact: 'People wait longer, and slow requests can hold resources that others need.',
      possible: 'Time may be spent in the application, in a database or waiting for another service.',
      limit: 'This is time measured at the server. Network time to the person is not included.',
      next: 'Open a slow request and find its longest operation.', action: 'See the slowest requests' })
  } else if (stable && summary.p95_ms >= RULES.tailMs && summary.p95_ms >= RULES.tailRatio * summary.p50_ms) {
    found.push({ ...base, key: 'slow', title: 'Response times are uneven', priority: 'Review',
      evidence: `The middle request took ${ms(summary.p50_ms)}, but the slowest 5% of ${total} requests took ${ms(summary.p95_ms)} or more.`,
      impact: 'Most people get a quick answer while a few wait much longer.', possible: 'Different endpoints, larger results or occasional waiting can cause this.',
      limit: 'Mixing fast and slow endpoints can also produce this pattern.', next: 'Compare endpoints to see whether one of them explains the difference.', action: 'See the slowest requests' })
  }
  if (total >= RULES.comparableSample && summary.client_errors / total >= RULES.rejectedShare) {
    found.push({ ...base, key: 'rejected', title: 'Many requests were turned away', priority: 'Note',
      evidence: `${summary.client_errors} of ${total} requests received an HTTP 4xx answer, ${share(summary.client_errors, total)}.`,
      impact: 'This can be normal: sign-in prompts and missing pages also answer this way.', limit: 'The numbers do not show whether these answers were intended.',
      next: 'Check which endpoints return them and whether that is expected.', action: 'See rejected requests' })
  }
  if (!stable) found.push({ ...base, key: 'sample', title: 'Not many requests recorded yet', priority: 'Note',
    evidence: `${plural(total, 'request')} recorded. At least ${RULES.stableSample} are needed before slow-request figures are dependable.`,
    impact: 'One unusual request can move the numbers a lot.', next: 'Choose a longer time range, or return after more traffic.' })
  if (!found.some(item => ['errors', 'slow'].includes(item.key))) found.unshift({ ...base, key: 'quiet', title: 'Nothing in these requests needs review', priority: 'Note',
    evidence: `No server errors${stable ? ' and no slow pattern' : ''} in ${plural(total, 'recorded request')}.`,
    impact: 'The recorded requests give no reason to investigate.', limit: 'Requests that were not recorded, or never reached the application, would not appear here.',
    next: 'Check Error Explorer for failures outside HTTP requests.' })
  return found
}

const reportWindow = report => ({ start: report.start, end: report.end })

export function databaseFindings(report) {
  const db = report.database
  if (!db.count) return []
  const base = { scope: db.systems.map(item => item.name).join(', ') || 'Observed databases', window: windowText(reportWindow(report)) }
  const found = [], threshold = report.threshold_ms ?? 500
  if (db.recorded_error_count) found.push({ ...base, key: 'errors', title: 'Database operations failed', priority: level(db.recorded_error_count),
    evidence: `${db.recorded_error_count} of ${plural(db.count, 'recorded operation')} reported a failure.`,
    impact: 'Work that needed this data may not have finished.', possible: 'A rejected query, a timeout or a lost connection can all be recorded as a failure.',
    limit: `${plural(db.unknown_outcome_count, 'more operation')} did not report whether they succeeded.`, next: 'Open the trace of a failed operation to see which request needed it.', action: 'See recorded operations' })
  if (db.slow_count) {
    const slowest = db.slowest?.[0]
    found.push({ ...base, key: 'slow', title: 'Some database operations are slow', priority: level(db.slow_count),
      evidence: `${db.slow_count} of ${plural(db.count, 'operation')} took longer than ${ms(threshold)}. The slowest took ${ms(db.maximum_ms)}.`,
      ...(slowest && { scope: `${slowest.db_system} ${slowest.db_operation}${slowest.related_endpoint ? ' during ' + slowest.related_endpoint : ''}` }),
      impact: 'The request waits while the database works.', possible: 'A large result, a missing index, waiting for a connection or network delay are common explanations.',
      limit: 'This is time seen by the application. It does not measure the database server itself.', next: 'Open the slowest operation and check how much of the request it took.', action: 'See recorded operations' })
  }
  const unknown = db.unknown_outcome_count
  if (!found.length) found.push({ ...base, key: 'quiet', title: unknown ? 'No slow database operations, but some results are unknown' : 'No failed or slow database operations recorded', priority: 'Note',
    evidence: `${plural(db.count, 'operation')} recorded, none over ${ms(threshold)}. ${unknown ? `${unknown} did not report whether they succeeded.` : 'None reported a failure.'}`,
    impact: unknown ? 'Speed is not a concern here, but a failed operation could be missing from this page.' : 'The recorded operations give no reason to investigate.',
    limit: unknown ? 'Many database libraries only report failures, so an unknown result is usually not an error.' : 'Operations that were not recorded would not appear here.',
    next: unknown ? 'Check Error Explorer and the logs for database errors.' : 'Lower the slow limit in Advanced filters to look closer.' })
  return found
}

const REJECTED = new Set(['authentication_failure', 'authorization_failure', 'http_client_error'])
export function errorFindings(report) {
  const groups = report.errors.groups
  const base = { window: windowText(reportWindow(report)) }
  const failures = groups.filter(group => !REJECTED.has(group.category)), rejected = groups.filter(group => REJECTED.has(group.category))
  const total = list => list.reduce((sum, group) => sum + group.count, 0)
  const found = []
  if (failures.length) {
    const top = failures[0]
    found.push({ ...base, key: 'failures', title: total(failures) >= RULES.repeatedErrors ? 'Failures are repeating' : 'Failures were recorded', priority: level(total(failures)),
      evidence: `${plural(total(failures), 'failed operation')} in ${plural(failures.length, 'group')}. The largest group has ${top.count}.`,
      scope: [top.service, top.method, top.endpoint || top.database].filter(Boolean).join(' · '), impact: 'One broken step can fail the whole request, so a single problem may appear in several groups.',
      possible: 'Groups that share a trace often describe the same problem from different places.', limit: 'A recorded failure is where the problem was noticed, which may not be where it began.',
      next: 'Open a trace from the largest group and find the earliest failed step.', action: 'See error groups' })
  }
  if (rejected.length) found.push({ ...base, key: 'rejected', title: 'Some requests were turned away', priority: 'Note',
    evidence: `${plural(total(rejected), 'request')} received an HTTP 4xx answer.`, scope: rejected[0].endpoint || rejected[0].service,
    impact: 'Often expected: a sign-in prompt or a missing page is a correct answer.', limit: 'The numbers do not show whether these answers were intended.', next: 'Review them only if people report being blocked.' })
  return found
}

export function mapFindings(report) {
  const label = id => report.nodes.find(node => node.id === id)?.label || 'Unavailable'
  const base = { window: windowText(report.window) }, found = []
  const name = edge => `${label(edge.from)} → ${label(edge.to)}`
  const failing = report.edges.filter(edge => edge.recorded_error_count > 0).sort((a, b) => b.recorded_error_count - a.recorded_error_count)[0]
  if (failing) found.push({ ...base, key: 'errors', edge: failing, title: 'A connection has failed calls', priority: level(failing.recorded_error_count), scope: name(failing),
    evidence: `${failing.recorded_error_count} of ${plural(failing.count, 'recorded call')} failed, ${share(failing.recorded_error_count, failing.count)}.`,
    impact: `Work in ${label(failing.from)} that depends on this connection may not have finished.`, possible: 'The caller, the network or the component being called can each cause a failed call.',
    limit: 'The map shows where calls failed, not why.', next: 'Open the connection, then a trace of a failed call.', action: 'Open this connection' })
  const slow = report.edges.filter(edge => edge.duration_sample_size >= RULES.stableSample && edge.p95_ms >= RULES.slowRequestMs).sort((a, b) => b.p95_ms - a.p95_ms)[0]
  if (slow) found.push({ ...base, key: 'slow', edge: slow, title: 'A connection is slow', priority: 'Review', scope: name(slow),
    evidence: `95% of ${slow.duration_sample_size} timed calls finished within ${ms(slow.p95_ms)}; the rest took longer.`, impact: `${label(slow.from)} waits for these calls.`,
    limit: 'The time includes the network and any waiting before the call was handled.', next: 'Open the connection to see which operations it carries.', action: 'Open this connection' })
  return found
}

const CHANGE = {
  server_error_rate: { higher: 'A larger share of requests failed after this deployment', lower: 'A smaller share of requests failed after this deployment' },
  p95_ms: { higher: 'Slow requests took longer after this deployment', lower: 'Slow requests were quicker after this deployment' },
  average_ms: { higher: 'Requests took longer on average after this deployment', lower: 'Requests were quicker on average after this deployment' },
  volume: { higher: 'More requests arrived after this deployment', lower: 'Fewer requests arrived after this deployment' },
}
const rate = value => (100 * value).toFixed(1) + '%'
export const UNAVAILABLE_COMPARISON = {
  in_progress: ['This deployment has not finished', 'A comparison starts once a finished status is recorded. If the release is already complete, send the final event from your pipeline.'],
  too_recent: ['It is too early to compare', 'At least five minutes of activity after the deployment are needed. Return in a few minutes.'],
  outside_retention: ['The earlier requests are no longer stored', 'Request data is kept for seven days, so older deployments keep their history but cannot be compared.'],
}

export function deploymentFindings(report) {
  if (!report.comparable) return []
  const { metrics, deployment, overlapping = [], version_evidence: version } = report
  const base = { scope: `${deployment.service_name} in ${deployment.environment}`, window: `${report.windows.minutes} minutes before and after, ending ${stamp(report.windows.after.end)} UTC` }
  const others = overlapping.length ? `${plural(overlapping.length, 'other deployment')} overlapped this period, so the effects cannot be separated.` : 'Traffic and outside services can change at the same time.'
  const found = []
  for (const key of ['server_error_rate', 'p95_ms', 'average_ms', 'volume']) {
    const metric = metrics[key]
    if (!CHANGE[key][metric.result] || key === 'average_ms' && CHANGE.p95_ms[metrics.p95_ms.result]) continue
    const worse = metric.result === 'higher' && key !== 'volume'
    const show = key === 'server_error_rate' ? rate : key === 'volume' ? value => plural(value, 'request') : ms
    found.push({ ...base, key, title: CHANGE[key][metric.result], priority: worse ? 'Review soon' : 'Note',
      evidence: `${show(metric.before)} before, ${show(metric.after)} after${key === 'volume' ? '' : `, from ${metric.samples.before} and ${metric.samples.after} requests`}.`,
      impact: key === 'volume' ? 'Different traffic makes the other numbers harder to compare.' : worse ? 'People may have noticed the difference.' : 'The recorded requests improved over this period.',
      limit: 'This happened around the deployment. It does not show that the deployment caused it. ' + others,
      next: key === 'volume' ? 'Check whether people stopped using the application or whether recording changed.' : worse ? 'Look at the endpoints that changed most, then at their traces and logs.' : 'Confirm it holds over a longer comparison.',
      ...(worse && { action: 'See changed endpoints' }) })
  }
  const { before, after } = metrics.volume.samples
  if (metrics.server_error_rate.result === 'not_enough_data') found.push({ ...base, key: 'sample', title: 'Not enough requests to compare', priority: 'Note',
    evidence: `${before} before and ${after} after. At least ${metrics.server_error_rate.minimum_samples} on each side are needed for errors and averages, and ${metrics.p95_ms.minimum_samples} for slow requests.`,
    impact: 'A difference between small groups is often chance.', next: 'Choose a longer comparison, or wait for more traffic.' })
  else if (!found.length) found.push({ ...base, key: 'quiet', title: 'No notable change recorded', priority: 'Note',
    evidence: `Errors, response times and request volume stayed within the documented limits, from ${before} and ${after} requests.`, impact: 'The recorded requests give no reason to investigate.',
    limit: 'Problems outside the recorded requests would not appear here.', next: 'Check the logs for new error messages.' })
  if (version && version.sampled > 0 && !version.matching) found.push({ ...base, key: 'version', title: version.labelled ? 'Requests report a different version' : 'Requests do not report a version', priority: 'Review',
    evidence: `None of the ${version.sampled} newest requests after the deployment report version ${deployment.version}.`, impact: 'It is not confirmed that the new version handled these requests.',
    possible: 'The running service may still be the old one, or MONITORING_SERVICE_VERSION may not be set to the release.', next: 'Check the version setting of the running service.' })
  return found
}
