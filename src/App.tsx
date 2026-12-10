import { Content } from './pages/Content'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { I18nProvider } from './i18n/I18nProvider'
import { Auth } from './pages/Auth'
import { Cabinet } from './pages/Cabinet'
import { Chat } from './pages/Chat'
import { Landing } from './pages/Landing'
import { Cosmetics } from './pages/Cosmetics'

function Shell() {
  const location = useLocation()
  return (
    <>
      <Header />
      <AnimatePresence mode="wait">
        <motion.main key={location.pathname} className="main"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          <Routes location={location}>
            <Route path="/" element={<Landing />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/cosmetics" element={<Cosmetics />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/cabinet" element={<Cabinet />} />
            <Route path="/content" element={<Content />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </motion.main>
      </AnimatePresence>
      <Footer />
    </>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <I18nProvider>
        <AuthProvider>
          <HashRouter>
            <Shell />
          </HashRouter>
        </AuthProvider>
      </I18nProvider>
    </MotionConfig>
  )
}
