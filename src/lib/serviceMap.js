export const KIND = {
  service: { glyph: 'S', label: 'Service' }, database: { glyph: 'DB', label: 'Database' }, cache: { glyph: 'C', label: 'Cache' },
  external: { glyph: 'API', label: 'External API' }, unidentified: { glyph: '?', label: 'Unidentified destination' },
}
const COLUMN = 250, ROW = 104

// Callers sit to the left of what they call, so direction reads left to right.
// Services that call each other keep their first position; nothing is inferred.
export function layoutMap(nodes, edges) {
  const depth = new Map(nodes.map(node => [node.id, 0]))
  const links = edges.filter(edge => edge.from !== edge.to && depth.has(edge.from) && depth.has(edge.to))
  const reaches = (from, to, seen = new Set()) => from === to || !seen.has(from) && (seen.add(from), links.some(edge => edge.from === from && reaches(edge.to, to, seen)))
  const forward = links.filter(edge => !reaches(edge.to, edge.from))
  for (let pass = 0; pass < nodes.length; pass++) {
    let moved = false
    for (const edge of forward) if (depth.get(edge.to) <= depth.get(edge.from)) { depth.set(edge.to, depth.get(edge.from) + 1); moved = true }
    if (!moved) break
  }
  const columns = []
  for (const node of nodes) (columns[depth.get(node.id)] ||= []).push(node)
  const height = Math.max(200, Math.max(...columns.map(column => column?.length || 0), 1) * ROW + 20)
  const points = new Map()
  columns.forEach((column, x) => column.forEach((node, y) => points.set(node.id, { x: 95 + x * COLUMN, y: height / 2 + (y - (column.length - 1) / 2) * ROW - 8 })))
  return { points, width: Math.max(440, 190 + (columns.length - 1) * COLUMN), height }
}

export function edgePath(from, to) {
  if (from === to) return `M ${from.x - 12} ${from.y - 21} c -30 -52 54 -52 24 0`
  if (to.x > from.x) { const bend = (to.x - from.x) / 2; return `M ${from.x + 25} ${from.y} C ${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x - 28} ${to.y}` }
  // Calls that go back or sideways bow below the nodes instead of crossing them.
  const low = Math.max(from.y, to.y) + 74
  return `M ${from.x} ${from.y + 25} C ${from.x} ${low} ${to.x} ${low} ${to.x + 6} ${to.y + 28}`
}
