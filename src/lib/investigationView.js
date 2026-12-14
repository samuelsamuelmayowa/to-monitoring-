import { useState } from 'react'

const KEY = 'to-monitor:investigation-view'

// One remembered reading level for the whole workspace. Simple is the default.
export function useInvestigationView() {
  const [view, setView] = useState(() => {
    try {
      const saved = localStorage.getItem(KEY)
      return ['engineering', 'learning'].includes(saved) ? saved : 'simple'
    } catch { return 'simple' }
  })
  const changeView = next => {
    setView(next)
    try { localStorage.setItem(KEY, next) } catch { /* Session-only fallback. */ }
  }
  return [view, changeView]
}
