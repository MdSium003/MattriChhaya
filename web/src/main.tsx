import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import './index.css'
import App from './App.tsx'
import { LangProvider } from './i18n'
import { NotFound } from './components/NotFound'
import { Legal } from './components/Legal'
import { Crash, lazyPage, reloadOnce } from './components/Crash'

// the clinic app loads only when someone opens it
const ClinicApp = lazyPage(() => import('./clinic/ClinicApp'))
const PatientApp = lazyPage(() => import('./patient/PatientApp'))
const OwnerApp = lazyPage(() => import('./owner/OwnerApp'))

// a style or shared file from an older deploy failed to load: fetch the new version
window.addEventListener('vite:preloadError', (e) => {
  if (reloadOnce()) e.preventDefault()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Crash>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route
          path="/clinic/*"
          element={
            <LangProvider>
              <Suspense fallback={null}>
                <ClinicApp />
              </Suspense>
            </LangProvider>
          }
        />
        <Route
          path="/patient/*"
          element={
            <LangProvider>
              <Suspense fallback={null}>
                <PatientApp />
              </Suspense>
            </LangProvider>
          }
        />
        <Route
          path="/admin/*"
          element={
            <LangProvider>
              <Suspense fallback={null}>
                <OwnerApp />
              </Suspense>
            </LangProvider>
          }
        />
        <Route path="/privacy" element={<LangProvider><Legal doc="privacy" /></LangProvider>} />
        <Route path="/terms" element={<LangProvider><Legal doc="terms" /></LangProvider>} />
        <Route
          path="*"
          element={
            <LangProvider>
              <NotFound />
            </LangProvider>
          }
        />
      </Routes>
    </BrowserRouter>
    </Crash>
  </StrictMode>,
)
