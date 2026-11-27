import { BrowserRouter, Routes, Route } from 'react-router'
import { SessionProvider } from './SessionContext.jsx'
import Layout from './components/Layout.jsx'
import WakingBanner from './components/WakingBanner.jsx'
import SignupPage from './pages/SignupPage.jsx'
import LoginPage from './pages/LoginPage.jsx'

export default function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Layout>
          <WakingBanner />
          <Routes>
            <Route path="/" element={<h1>SnapSell</h1>} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </SessionProvider>
  )
}
