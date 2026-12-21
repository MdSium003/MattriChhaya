import { Component, lazy, type ComponentType, type ReactNode } from 'react'

/* Two things used to leave a white page:
   - after a new deploy, a page opened earlier asks for code files that no
     longer exist (each build renames them), so the clinic, patient or admin
     section cannot load;
   - any error while drawing a page took the whole page down.
   The first now reloads once to fetch the new version; the second, and the
   first if a reload does not help, shows a page with a way back. */

const KEY = 'mattrichhaya-reloaded-at'

// reload at most once a minute, so a file that is truly missing cannot loop
export function reloadOnce() {
  const last = Number(sessionStorage.getItem(KEY) ?? 0)
  if (Date.now() - last < 60_000) return false
  sessionStorage.setItem(KEY, String(Date.now()))
  window.location.reload()
  return true
}

export function lazyPage<T extends ComponentType>(load: () => Promise<{ default: T }>) {
  return lazy(() =>
    load().catch((err) => {
      // wait for the reload instead of showing an error for a moment
      if (reloadOnce()) return new Promise<{ default: T }>(() => {})
      throw err
    }),
  )
}

const words = {
  bn: { title: 'পাতাটি খোলা যায়নি', body: 'নতুন সংস্করণ এসেছে বা কিছু একটা ঠিকমতো চলেনি। আবার লোড করলে সাধারণত ঠিক হয়ে যায়।', reload: 'আবার লোড করুন', home: 'মূল পাতায় যান' },
  en: { title: 'This page could not open', body: 'A new version is out, or something went wrong. Reloading usually fixes it.', reload: 'Reload', home: 'Go to the home page' },
}

export class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(err: unknown) {
    console.error(err)
  }

  render() {
    if (!this.state.failed) return this.props.children
    const w = localStorage.getItem('mattrichaya-lang') === 'en' ? words.en : words.bn
    return (
      <div className="nf">
        <header className="nav">
          <a className="brand" href="/">মাতৃছায়া</a>
        </header>
        <main className="nf-main" role="alert">
          <h1>{w.title}</h1>
          <p className="nf-body">{w.body}</p>
          <div className="nf-actions">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>{w.reload}</button>
            <a className="btn btn-ghost" href="/">{w.home}</a>
          </div>
        </main>
      </div>
    )
  }
}
