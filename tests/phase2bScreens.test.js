import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { databaseFindings, deploymentFindings, errorFindings, mapFindings, performanceFindings } from '../src/lib/findings.js'
import { glossary } from '../src/lib/glossary.js'
import { deploymentQuery, rangeCovering, timeline } from '../src/lib/deployments.js'
import { layoutMap } from '../src/lib/serviceMap.js'

let vite, pages, Nav
before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const load = path => vite.ssrLoadModule(path)
  pages = { ...await load('/src/pages/Deployments.jsx'), ...await load('/src/pages/ServiceMap.jsx'), ...await load('/src/pages/Performance.jsx'), ...await load('/src/pages/ObservationExplorer.jsx') }
  Nav = (await load('/src/components/InvestigationNav.jsx')).InvestigationNavProvider
})
after(async () => { await vite?.close() })

const window = { start: '2026-12-14T10:00:00Z', end: '2026-12-14T11:00:00Z' }
const summary = patch => ({ requests: 200, requests_per_minute: 3, average_ms: 40, p50_ms: 30, p95_ms: 90, p99_ms: 120, maximum_ms: 140, server_errors: 0, client_errors: 0, successful: 200, unknown_status: 0, server_error_rate: 0, ...patch })
const keys = list => list.map(item => item.key)
const performance = patch => performanceFindings({ summary: summary(patch), endpoints: [], window })

test('performance findings follow the documented thresholds and never claim health', () => {
  assert.deepEqual(performance({ requests: 0 }), [])
  assert.deepEqual(keys(performance({})), ['quiet'])
  assert.deepEqual(keys(performance({ requests: 12 })), ['quiet', 'sample'])
  assert.equal(performance({ server_errors: 4 })[0].priority, 'Review')
  assert.equal(performance({ server_errors: 5 })[0].priority, 'Review soon')
  assert.deepEqual(keys(performance({ p95_ms: 1000 })), ['slow'])
  assert.deepEqual(keys(performance({ requests: 99, p95_ms: 5000 })), ['quiet', 'sample'], 'too few timings to call slow')
  assert.deepEqual(keys(performance({ p50_ms: 100, p95_ms: 500 })), ['slow'])
  const rejected = performance({ client_errors: 50 })
  assert.deepEqual([keys(rejected), rejected[1].priority], [['quiet', 'rejected'], 'Note'])
  for (const finding of [...performance({ server_errors: 9, p95_ms: 4000, client_errors: 80 }), ...performance({})]) {
    for (const field of ['title', 'evidence', 'scope', 'window', 'impact', 'next']) assert.ok(finding[field], `${finding.key} ${field}`)
    assert.doesNotMatch(JSON.stringify(finding), /healthy|root cause is|caused by/i)
  }
})

test('database, error and map findings separate failures from expected answers', () => {
  const database = patch => ({ start: window.start, end: window.end, threshold_ms: 500, database: { count: 10, systems: [{ name: 'postgresql' }], recorded_error_count: 0, slow_count: 0, unknown_outcome_count: 10, slowest: [], ...patch } })
  assert.deepEqual(databaseFindings(database({ count: 0 })), [])
  const [quiet] = databaseFindings(database({}))
  assert.match(quiet.evidence, /10 did not report whether they succeeded/)
  assert.match(quiet.title, /results are unknown/)
  assert.match(databaseFindings(database({ unknown_outcome_count: 0 }))[0].title, /No failed or slow/)
  assert.deepEqual(keys(databaseFindings(database({ recorded_error_count: 1, slow_count: 6, maximum_ms: 900 }))), ['errors', 'slow'])
  const group = (category, count) => ({ category, count, service: 'shop', endpoint: '/a' })
  const errors = errorFindings({ ...window, errors: { groups: [group('authentication_failure', 90), group('http_server_error', 2)] } })
  assert.deepEqual(errors.map(item => [item.key, item.priority]), [['failures', 'Review'], ['rejected', 'Note']])
  assert.match(errors[0].evidence, /^2 failed operations/)
  const edge = patch => ({ id: 'e', from: 'a', to: 'b', count: 200, duration_sample_size: 200, recorded_error_count: 0, client_error_count: 150, p95_ms: 10, ...patch })
  const map = patch => mapFindings({ window, nodes: [{ id: 'a', label: 'shop' }, { id: 'b', label: 'stock' }], edges: [edge(patch)] })
  assert.deepEqual(map({}), [], '4xx answers are not failed calls')
  assert.equal(map({ recorded_error_count: 2 })[0].scope, 'shop → stock')
  assert.equal(map({ p95_ms: 3000 })[0].key, 'slow')
})

const metric = (result, before, after, samples = { before: 200, after: 200 }) => ({ result, before, after, samples, minimum_samples: 30, errors: { before: 0, after: 10 } })
const comparison = patch => ({
  comparable: true, thresholds: { latency_change_percent: 20, latency_change_ms: 20, volume_change_percent: 30, error_rate_change_points: 2, minimum_errors: 5, minimum_requests: 30, minimum_requests_p95: 100 },
  note: 'This does not establish a cause.', logs: null, overlapping: [], version_evidence: { sampled: 200, labelled: 200, matching: 200 },
  deployment: { id: '1', deployment_id: 'build-1', service_name: 'shop', environment: 'production', version: '1.5.0', status: 'succeeded', source: 'ci', started_at: window.start, finished_at: window.start },
  windows: { minutes: 60, shortened: false, before: window, after: window },
  metrics: { volume: metric('similar', 200, 200), server_error_rate: metric('similar', 0, 0), average_ms: metric('similar', 10, 10), p95_ms: metric('similar', 20, 20) },
  endpoints: [{ method: 'GET', endpoint: '/checkout', presence: 'both', volume: metric('similar', 200, 200), server_error_rate: metric('higher', 0, 0.05), average_ms: metric('similar', 10, 10), p95_ms: metric('similar', 20, 20) }],
  ...patch,
})

test('deployment findings describe change without claiming causation', () => {
  const base = comparison({})
  assert.deepEqual(keys(deploymentFindings(base)), ['quiet'])
  const worse = deploymentFindings(comparison({ metrics: { ...base.metrics, server_error_rate: metric('higher', 0, 0.05), p95_ms: metric('higher', 100, 400), average_ms: metric('higher', 50, 200) }, overlapping: [{ id: '2' }] }))
  assert.deepEqual(keys(worse), ['server_error_rate', 'p95_ms'], 'one latency finding, not two')
  assert.match(worse[0].limit, /does not show that the deployment caused it. 1 other deployment overlapped/)
  const few = metric('not_enough_data', 0, 0, { before: 3, after: 4 })
  assert.deepEqual(keys(deploymentFindings(comparison({ metrics: { volume: few, server_error_rate: few, average_ms: few, p95_ms: few } }))), ['sample'])
  assert.deepEqual(keys(deploymentFindings(comparison({ version_evidence: { sampled: 5, labelled: 0, matching: 0 } }))), ['quiet', 'version'])
  assert.deepEqual(deploymentFindings({ comparable: false, reason: 'too_recent' }), [])
})

const projectState = { projects: [{ id: 'p', name: 'Demo' }] }
const filters = { range: '24h', environment: '', service: '' }
const html = (component, props) => renderToStaticMarkup(createElement(component, props))

test('Deployments explains empty, populated and incomparable states', () => {
  const render = patch => html(pages.DeploymentsView, { projectState, project: 'p', filters, state: {}, ...patch })
  const empty = render({ state: { data: { rows: [], available: false, total: 0 } } })
  for (const text of ['No deployments recorded yet', 'does not mean nothing was released', 'record-deployment.cjs', 'do not have a built-in connection yet']) assert.ok(empty.includes(text), text)
  const row = comparison({}).deployment
  const rows = [row, { ...row, id: '2', version: null, status: 'failed', started_at: '2026-12-13T10:00:00Z' }]
  const simple = render({ state: { data: { rows, available: true, total: 2 } } }), engineering = render({ view: 'engineering', state: { data: { rows, available: true, total: 2 } } })
  assert.ok(simple.includes('Timeline') && simple.includes('Not recorded') && !simple.includes('Identifier'))
  assert.ok(engineering.includes('build-1'))
  assert.ok(render({ state: { error: Object.assign(new Error('x'), { status: 404 }) } }).includes('unavailable for this application'))
  assert.ok(html(pages.DeploymentComparison, { report: { ...comparison({}), comparable: false, reason: 'outside_retention' } }).includes('kept for seven days'))
})

test('investigation links appear only for screens the workspace can open', () => {
  const render = available => renderToStaticMarkup(createElement(Nav, { value: { available: new Set(available), go() {} } }, createElement(pages.DeploymentComparison, { report: comparison({}) })))
  assert.ok(render(['Log Explorer']).includes('Errors this service logged'))
  assert.ok(!render(['Log Explorer']).includes('What this service depends on'))
  assert.ok(!html(pages.DeploymentComparison, { report: comparison({}) }).includes('Continue investigating'))
})

test('every monitoring screen offers the three views and the glossary', () => {
  const report = { summary: summary({}), endpoints: [], trends: [], endpoint_count: 0, window }
  const screens = [
    html(pages.PerformanceView, { projectState, currentId: 'p', state: { spans: [], report } }),
    html(pages.ObservationView, { mode: 'errors', projectState, currentId: 'p', filters, state: {} }),
    html(pages.DeploymentsView, { projectState, project: 'p', filters, state: {} }),
  ]
  for (const screen of screens) for (const text of ['Simple View', 'Engineering View', 'Learning View', 'Glossary']) assert.ok(screen.includes(text), text)
  const simple = screens[0], engineering = html(pages.PerformanceView, { projectState, currentId: 'p', view: 'engineering', state: { spans: [], report } })
  assert.ok(!simple.includes('P99 response') && engineering.includes('P99 response') && engineering.includes('How these findings are decided'))
})

test('the glossary covers the required vocabulary', () => {
  for (const term of ['API', 'Endpoint', 'HTTP', 'HTTP status codes', 'Latency', 'Throughput', 'P50', 'P95', 'P99', 'Trace', 'Span', 'Telemetry', 'Database operation', 'Error rate', 'Dependency', 'Deployment', 'Log severity', 'Instrumentation', 'Service', 'Environment', 'Application version']) {
    assert.equal(glossary[term]?.length, 2, term)
  }
})

test('map layout runs from caller to dependency and survives cycles', () => {
  const nodes = ['a', 'b', 'db'].map(id => ({ id })), edge = (from, to) => ({ from, to })
  const { points } = layoutMap(nodes, [edge('a', 'b'), edge('b', 'db')])
  assert.ok(points.get('a').x < points.get('b').x && points.get('b').x < points.get('db').x)
  const loop = layoutMap(nodes, [edge('a', 'b'), edge('b', 'a'), edge('b', 'b'), edge('b', 'db')])
  assert.equal(loop.points.size, 3)
  assert.ok(loop.points.get('db').x > loop.points.get('b').x)
})

test('deployment helpers build supported queries and time ranges', () => {
  assert.equal(deploymentQuery('30d', { service: 'shop', environment: '' }, 'failed'), 'range=30d&limit=50&service=shop&status=failed')
  const now = Date.parse(window.end)
  assert.deepEqual(['2026-12-14T10:50:00Z', '2026-12-14T10:10:00Z', '2026-12-13T12:00:00Z', '2026-12-10T12:00:00Z'].map(start => rangeCovering(start, now)), ['15m', '1h', '24h', '7d'])
  assert.equal(timeline([{ service_name: 'a', started_at: window.start }]).services[0][1][0].at, 50)
})

test('downloadable files match the tested backend sources when both repositories are present', async t => {
  for (const name of ['monitoring-logs.cjs', 'monitoring-preload.cjs', 'record-deployment.cjs']) {
    const source = await readFile(new URL('../../to-backendapi-v1/examples/monitoring-node/' + name, import.meta.url), 'utf8').catch(() => null)
    if (source === null) return t.skip('backend repository not present')
    assert.equal(await readFile(new URL('../public/' + name, import.meta.url), 'utf8'), source, name)
  }
})
