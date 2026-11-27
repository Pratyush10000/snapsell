import { BrowserRouter, Routes, Route } from 'react-router'
import { SessionProvider } from './SessionContext.jsx'
import { ChatProvider } from './chat/ChatContext.jsx'
import Layout from './components/Layout.jsx'
import WakingBanner from './components/WakingBanner.jsx'
import SignupPage from './pages/SignupPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import HomePage from './pages/HomePage.jsx'
import ListingPage from './pages/ListingPage.jsx'
import SellPage from './pages/SellPage.jsx'
import MyListingsPage from './pages/MyListingsPage.jsx'
import MessagesPage from './pages/MessagesPage.jsx'
import ConversationPage from './pages/ConversationPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import RequireSession from './components/RequireSession.jsx'

export default function App() {
  return (
    <SessionProvider>
      <ChatProvider>
        <BrowserRouter>
          <Layout>
            <WakingBanner />
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/listings/:id" element={<ListingPage />} />
              <Route path="/mine" element={<RequireSession><MyListingsPage /></RequireSession>} />
              <Route path="/messages" element={<RequireSession><MessagesPage /></RequireSession>} />
              <Route path="/messages/:id" element={<RequireSession><ConversationPage /></RequireSession>} />
              <Route path="/sell" element={<RequireSession><SellPage /></RequireSession>} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Layout>
        </BrowserRouter>
      </ChatProvider>
    </SessionProvider>
  )
}
