import { BrowserRouter, Routes, Route } from 'react-router'
import Layout from './components/Layout.jsx'
import WakingBanner from './components/WakingBanner.jsx'

export default function App() {
  return (
    <BrowserRouter>
      <Layout>
        <WakingBanner />
        <Routes>
          <Route path="/" element={<h1>SnapSell</h1>} />
        </Routes>
      </Layout>
    </BrowserRouter>
  )
}
