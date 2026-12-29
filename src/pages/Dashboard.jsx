import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  CalendarClock,
  IndianRupee,
  LogOut,
  MapPin,
  RefreshCw,
  Store,
  TrendingUp,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/useAuth'
import { getOutletPriorities } from '../services/priorityService'

const initialMetrics = {
  outletCount: 0,
  visitsToday: 0,
  pendingFollowUps: 0,
  billingValue: 0,
  billingUnits: 0,
  billingMonth: null,
}

function getLocalDate() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function formatCurrency(value) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value)
}

function formatMonth(value) {
  if (!value) return 'No billing data'

  return new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  })
}

function MetricCard({ title, value, description, icon: Icon }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{title}</p>
        <div className="rounded-lg bg-blue-50 p-2 text-blue-700">
          <Icon size={20} />
        </div>
      </div>

      <p className="mt-4 text-2xl font-bold text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{description}</p>
    </div>
  )
}

export default function Dashboard() {
  const { profile, bdmCode, signOut } = useAuth()
  const navigate = useNavigate()

  const [metrics, setMetrics] = useState(initialMetrics)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [priorities, setPriorities] = useState([])
  const [priorityLoading, setPriorityLoading] = useState(true)
  const [priorityError, setPriorityError] = useState('')

  useEffect(() => {
    let active = true

    async function loadDashboard() {
      if (!bdmCode) {
        setError('Your account is not linked to a BDM record.')
        setLoading(false)
        setPriorityError('Your account is not linked to a BDM record.')
        setPriorityLoading(false)
        return
      }

      setLoading(true)
      setError('')

      try {
        const today = getLocalDate()
        const priorityPromise = getOutletPriorities(bdmCode)
          .then((results) => {
            if (active) {
              setPriorities(results)
              setPriorityError('')
            }
          })
          .catch((err) => {
            if (active) {
              setPriorityError(
                err.message || 'Unable to load priority recommendations.',
              )
            }
          })
          .finally(() => {
            if (active) setPriorityLoading(false)
          })

        const [outletResult, visitResult, followUpResult] = await Promise.all([
          supabase
            .from('outlet_assignments')
            .select('assignment_id', { count: 'exact', head: true })
            .eq('bdm_code', bdmCode)
            .eq('is_active', true),

          supabase
            .from('visits')
            .select('visit_id', { count: 'exact', head: true })
            .eq('bdm_code', bdmCode)
            .eq('visit_date', today),

          supabase
            .from('follow_ups')
            .select('follow_up_id', { count: 'exact', head: true })
            .eq('bdm_code', bdmCode)
            .in('status', ['PENDING', 'IN_PROGRESS']),
        ])

        if (outletResult.error) throw outletResult.error
        if (visitResult.error) throw visitResult.error
        if (followUpResult.error) throw followUpResult.error

        let billingValue = 0
        let billingUnits = 0
        let billingMonth = null

        const latestBillingResult = await supabase
          .from('billing_monthly')
          .select('billing_month')
          .order('billing_month', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (latestBillingResult.error) throw latestBillingResult.error

        if (latestBillingResult.data?.billing_month) {
          billingMonth = latestBillingResult.data.billing_month

          const billingRowsResult = await supabase
            .from('billing_monthly')
            .select('billing_value, units')
            .eq('billing_month', billingMonth)

          if (billingRowsResult.error) throw billingRowsResult.error

          billingValue = (billingRowsResult.data || []).reduce(
            (total, row) => total + Number(row.billing_value || 0),
            0,
          )

          billingUnits = (billingRowsResult.data || []).reduce(
            (total, row) => total + Number(row.units || 0),
            0,
          )
        }

        if (active) {
          setMetrics({
            outletCount: outletResult.count ?? 0,
            visitsToday: visitResult.count ?? 0,
            pendingFollowUps: followUpResult.count ?? 0,
            billingValue,
            billingUnits,
            billingMonth,
          })
        }

        await priorityPromise
      } catch (err) {
        if (active) setError(err.message || 'Unable to load dashboard data.')
      } finally {
        if (active) setLoading(false)
      }
    }

    loadDashboard()

    return () => {
      active = false
    }
  }, [bdmCode])

  async function handleSignOut() {
    try {
      await signOut()
    } catch (err) {
      setError(err.message || 'Unable to sign out.')
    }
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              INTERSECT
            </h1>
            <p className="text-xs text-slate-500">Field Companion</p>
          </div>

          <button
            onClick={handleSignOut}
            className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut size={16} />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <section className="mb-8">
          <p className="text-sm font-medium text-blue-700">
            BUSINESS DEVELOPMENT MANAGER
          </p>
          <h2 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">
            Welcome, {profile?.full_name || 'BDM'}
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            Your field activity and outlet performance overview.
          </p>
        </section>

        {error && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <AlertCircle size={20} className="shrink-0" />
            <p>{error}</p>
          </div>
        )}

        <div className="mb-6 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-900">
            Today&apos;s overview
          </h3>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/visits/history')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <CalendarClock size={18} />
              Visit History
            </button>
            <button
              type="button"
              onClick={() => navigate('/visits/beat')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <CalendarClock size={18} />
              Plan Beat
            </button>
            <button
              type="button"
              onClick={() => navigate('/visits/new')}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <MapPin size={18} />
              Start Visit
            </button>
            <button
              onClick={() => window.location.reload()}
              disabled={loading}
              className="flex items-center gap-2 text-sm font-medium text-blue-700 hover:text-blue-900 disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>
        </div>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            title="Assigned outlets"
            value={loading ? '...' : metrics.outletCount}
            description="Active outlet assignments"
            icon={Store}
          />
          <MetricCard
            title="Visits today"
            value={loading ? '...' : metrics.visitsToday}
            description="Visits recorded today"
            icon={MapPin}
          />
          <MetricCard
            title="Pending follow-ups"
            value={loading ? '...' : metrics.pendingFollowUps}
            description="Pending or in progress"
            icon={CalendarClock}
          />
          <MetricCard
            title="Latest billing"
            value={loading ? '...' : formatCurrency(metrics.billingValue)}
            description={formatMonth(metrics.billingMonth)}
            icon={IndianRupee}
          />
        </section>

        <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-blue-50 p-2 text-blue-700">
                <TrendingUp size={20} />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">
                  Billing performance
                </h3>
                <p className="text-xs text-slate-500">
                  Latest available billing period
                </p>
              </div>
            </div>

            <p className="mt-6 text-2xl font-bold text-slate-900">
              {loading ? '...' : formatCurrency(metrics.billingValue)}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {loading
                ? 'Loading...'
                : `${metrics.billingUnits.toLocaleString('en-IN')} units billed`}
            </p>
            <p className="mt-4 text-xs text-slate-400">
              {formatMonth(metrics.billingMonth)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-slate-900">
                  Priority recommendations
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Based on outlet status, billing trends and follow-ups
                </p>
              </div>

              <TrendingUp className="text-blue-600" size={22} />
            </div>

            {priorityLoading ? (
              <p className="mt-5 text-sm text-slate-500">
                Loading recommendations...
              </p>
            ) : priorityError ? (
              <p className="mt-5 text-sm text-red-600">{priorityError}</p>
            ) : priorities.filter((item) => item.priority !== 'EXCLUDED').length === 0 ? (
              <p className="mt-5 text-sm text-slate-500">
                No priority recommendations currently available.
              </p>
            ) : (
              <div className="mt-5 space-y-3">
                {priorities
                  .filter((item) => item.priority !== 'EXCLUDED')
                  .slice(0, 5)
                  .map((outlet) => (
                    <button
                      key={outlet.outlet_code}
                      type="button"
                      onClick={() =>
                        navigate(
                          `/outlets/${encodeURIComponent(outlet.outlet_code)}`,
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 p-4 text-left hover:border-blue-300 hover:bg-blue-50"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900">
                            {outlet.outlet_name || 'Unnamed outlet'}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {outlet.outlet_code} · {outlet.town || 'Town unavailable'}
                          </p>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                            outlet.priority === 'HIGH'
                              ? 'bg-red-100 text-red-700'
                              : outlet.priority === 'MEDIUM'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {outlet.priority}
                        </span>
                      </div>

                      <p className="mt-3 text-sm text-slate-600">
                        {outlet.reasons.join(' · ')}
                      </p>

                      <p className="mt-2 text-xs font-medium text-blue-700">
                        Recommended: {outlet.recommendedAction}
                      </p>
                    </button>
                  ))}
              </div>
            )}
          </div>
        </section>

        <footer className="mt-10 border-t border-slate-200 pt-5 text-xs text-slate-400">
          BDM Code: {bdmCode || 'Not linked'} · Intersect Field Companion
        </footer>
      </div>
    </main>
  )
}
