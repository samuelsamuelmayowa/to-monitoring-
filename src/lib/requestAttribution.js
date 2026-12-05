// Partition observed wall-clock coverage; never add overlapping durations.
// A verified parent chain is required. Sharing a trace alone is insufficient.
export function requestAttribution(spans, request) {
  const start = Date.parse(request.started_at), duration = request.duration_ms
  if (!Number.isFinite(start) || !Number.isFinite(duration) || duration < 0) return null
  const end = start + duration
  const index = new Map(spans.filter(s => s.trace_id === request.trace_id).map(s => [s.span_id, s]))
  const intervals = []
  for (const span of spans) {
    if (span.span_id === request.span_id || span.trace_id !== request.trace_id) continue
    let parent = span.parent_span_id, linked = false
    const visited = new Set([span.span_id])
    while (parent && !visited.has(parent)) {
      if (parent === request.span_id) { linked = true; break }
      visited.add(parent); parent = index.get(parent)?.parent_span_id
    }
    if (!linked) continue
    const category = span.span_kind === 'CLIENT' && span.db_system ? 'database'
      : span.span_kind === 'CLIENT' && span.http_method ? 'external_http'
        : span.span_kind === 'INTERNAL' ? 'internal' : null
    const at = Date.parse(span.started_at), ms = span.duration_ms
    if (!category || !Number.isFinite(at) || !Number.isFinite(ms) || ms <= 0) continue
    const left = Math.max(start, at), right = Math.min(end, at + ms)
    if (left < right) intervals.push({ left, right, category })
  }
  const boundaries = [...new Set([start, end, ...intervals.flatMap(i => [i.left, i.right])])].sort((a,b) => a-b)
  const totals = { database: 0, external_http: 0, internal: 0, overlapping_categories: 0, unattributed: 0 }
  for (let i=1;i<boundaries.length;i++) {
    const left = boundaries[i-1], right = boundaries[i]
    const active = new Set(intervals.filter(s => s.left <= left && s.right >= right).map(s => s.category))
    const category = active.size > 1 ? 'overlapping_categories' : active.size ? [...active][0] : 'unattributed'
    totals[category] += right-left
  }
  return totals
}
