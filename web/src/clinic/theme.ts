import { useSyncExternalStore } from 'react'

/* Light or dark for the clinic app. The choice is saved; before anyone
   picks, it follows the computer's own setting. */

export type Theme = 'light' | 'dark'
const KEY = 'mattrichaya-clinic-theme'
const listeners = new Set<() => void>()

const system = (): Theme => (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
const read = (): Theme => {
  const saved = localStorage.getItem(KEY)
  return saved === 'light' || saved === 'dark' ? saved : system()
}

let current: Theme = typeof window === 'undefined' ? 'dark' : read()
const apply = () => {
  document.documentElement.dataset.clTheme = current
}
if (typeof window !== 'undefined') {
  apply()
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (localStorage.getItem(KEY)) return
    current = system()
    apply()
    listeners.forEach((l) => l())
  })
}

export function setTheme(t: Theme) {
  current = t
  localStorage.setItem(KEY, t)
  apply()
  listeners.forEach((l) => l())
}

export function useTheme() {
  const theme = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
  return { theme, toggle: () => setTheme(theme === 'dark' ? 'light' : 'dark') }
}
