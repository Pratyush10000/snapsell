import { Navigate } from 'react-router'
import { useSession } from '../SessionContext.jsx'

export default function RequireSession({ children }) {
  const { session } = useSession()
  if (!session) return <Navigate to="/login" replace />
  return children
}
