import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './context/useAuth'
import ProtectedRoute from './components/auth/ProtectedRoute'
import Dashboard from './pages/Dashboard'
import Outlets from './pages/Outlets'
import OutletDetails from './pages/OutletDetails'
import VisitExecution from './pages/VisitExecution'
import VisitHistory from './pages/VisitHistory'
import BeatPlanner from './pages/BeatPlanner'
import Login from './pages/Login'

function HomeRedirect() {
  const { role } = useAuth()

  return (
    <Navigate
      to={role === 'ADMIN' ? '/admin' : '/dashboard'}
      replace
    />
  )
}

function PlaceholderPage({ title }) {
  const { profile, signOut } = useAuth()

  async function handleSignOut() {
    try {
      await signOut()
    } catch (error) {
      console.error('Sign out failed:', error.message)
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6">
      <div className="mx-auto max-w-5xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">
          {title}
        </h1>

        <p className="mt-3 text-slate-600">
          Welcome, {profile?.full_name}.
        </p>

        <p className="mt-2 text-sm text-slate-500">
          Role: {profile?.role}
        </p>

        <p className="mt-6 text-sm text-slate-500">
          This section will be developed in the next implementation steps.
        </p>

        <button
          onClick={handleSignOut}
          className="mt-6 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700"
        >
          Sign out
        </button>
      </div>
    </main>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />

        <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'BDM']} />}>
          <Route path="/" element={<HomeRedirect />} />

          <Route element={<ProtectedRoute allowedRoles={['BDM']} />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/outlets" element={<Outlets />} />
            <Route path="/outlets/:outletCode" element={<OutletDetails />} />
            <Route path="/visits/new" element={<VisitExecution />} />
            <Route path="/visits/history" element={<VisitHistory />} />
            <Route path="/visits/beat" element={<BeatPlanner />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
            <Route
              path="/admin"
              element={<PlaceholderPage title="Admin Console" />}
            />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
