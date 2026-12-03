import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import './index.css'
import App from './App.tsx'
import { LangProvider } from './i18n'

// the clinic app loads only when someone opens it
const ClinicApp = lazy(() => import('./clinic/ClinicApp'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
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
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
