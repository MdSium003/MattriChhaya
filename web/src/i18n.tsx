import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { content, type Content, type Lang } from './content'

type Ctx = { lang: Lang; t: Content; toggle: () => void }

const LangContext = createContext<Ctx | null>(null)
const KEY = 'mattrichaya-lang'

function initialLang(): Lang {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
  return saved === 'en' || saved === 'bn' ? saved : 'bn'
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang)

  useEffect(() => {
    localStorage.setItem(KEY, lang)
    document.documentElement.lang = lang
    document.title = content[lang].meta.title
  }, [lang])

  const toggle = () => setLang((l) => (l === 'bn' ? 'en' : 'bn'))
  return <LangContext.Provider value={{ lang, t: content[lang], toggle }}>{children}</LangContext.Provider>
}

export function useLang() {
  const ctx = useContext(LangContext)
  if (!ctx) throw new Error('useLang must be used inside LangProvider')
  return ctx
}
