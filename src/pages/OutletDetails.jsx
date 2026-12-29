import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  MapPin,
  Phone,
  Store,
  CalendarDays,
  AlertCircle,
  RefreshCw,
} from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { useAuth } from '../context/useAuth'
import {
  getAssignedOutletByCode,
  getOutletBillingHistory,
} from '../services/outletService'

function formatCurrency(value) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value || 0)
}

function formatMonth(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString(
    'en-IN',
    { month: 'short', year: 'numeric' }
  )
}

function formatStatus(status) {
  if (!status) return 'Missing'
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase()
}

function statusStyle(status) {
  const value = (status || '').toLowerCase()

  if (value === 'active') return 'bg-green-50 text-green-700'
  if (value === 'dormant') return 'bg-amber-50 text-amber-700'
  if (value === 'hold') return 'bg-orange-50 text-orange-700'
  if (value === 'inactive') return 'bg-red-50 text-red-700'

  return 'bg-slate-100 text-slate-600'
}

export default function OutletDetails() {
  const { outletCode } = useParams()
  const navigate = useNavigate()
  const { bdmCode } = useAuth()

  const [outlet, setOutlet] = useState(null)
  const [billing, setBilling] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadDetails = useCallback(async (isActive = () => true) => {
    if (!bdmCode || !outletCode) {
      if (isActive()) {
        setError('BDM code or outlet code is missing.')
        setLoading(false)
      }
      return
    }

    setLoading(true)
    setError('')

    try {
      const [outletData, billingData] = await Promise.all([
        getAssignedOutletByCode(bdmCode, outletCode),
        getOutletBillingHistory(bdmCode, outletCode),
      ])

      if (isActive()) {
        setOutlet(outletData)
        setBilling(billingData)
      }
    } catch (err) {
      if (isActive()) {
        setError(err.message || 'Unable to load outlet details')
      }
    } finally {
      if (isActive()) setLoading(false)
    }
  }, [bdmCode, outletCode])

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      loadDetails(() => active)
    }, 0)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [loadDetails])

  const totalUnits = billing.reduce(
    (sum, item) => sum + Number(item.units || 0),
    0
  )

  const totalBilling = billing.reduce(
    (sum, item) => sum + Number(item.billing_value || 0),
    0
  )

  const latestBilling = billing.length
    ? billing[billing.length - 1]
    : null

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-10 text-center text-slate-500">
        Loading outlet details...
      </div>
    )
  }

  if (error) {
    return (
      <main className="mx-auto max-w-5xl p-6">
        <button
          onClick={() => navigate('/outlets')}
          className="mb-6 flex items-center gap-2 text-sm text-blue-700"
        >
          <ArrowLeft size={17} />
          Back to outlets
        </button>

        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-700">
          <AlertCircle className="mb-2" />
          {error}
        </div>
      </main>
    )
  }

  if (!outlet) return null

  const missing = []

  if (!outlet.outlet_name) missing.push('Outlet name')
  if (!outlet.phone) missing.push('Phone')
  if (!outlet.latitude || !outlet.longitude) missing.push('GPS')
  if (!outlet.status) missing.push('Status')

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">

        <button
          onClick={() => navigate('/outlets')}
          className="mb-6 flex items-center gap-2 text-sm font-medium text-blue-700 hover:underline"
        >
          <ArrowLeft size={17} />
          Back to outlets
        </button>

        {/* Outlet header */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col justify-between gap-4 sm:flex-row">
            <div>
              <p className="text-sm font-medium uppercase tracking-wide text-blue-700">
                Outlet profile
              </p>

              <h1 className="mt-2 text-2xl font-bold text-slate-900">
                {outlet.outlet_name || 'Unnamed outlet'}
              </h1>

              <p className="mt-1 text-sm text-slate-500">
                {outlet.outlet_code} · {outlet.town || 'Town unavailable'}
              </p>
            </div>

            <span className={`h-fit w-fit rounded-full px-4 py-2 text-sm font-medium ${statusStyle(outlet.status)}`}>
              {formatStatus(outlet.status)}
            </span>
          </div>
        </section>

        {/* Contact information */}
        <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <Store className="text-blue-600" />
            <p className="mt-3 text-xs text-slate-500">Outlet type</p>
            <p className="mt-1 font-semibold">
              {outlet.outlet_type || '—'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <Phone className="text-blue-600" />
            <p className="mt-3 text-xs text-slate-500">Owner / Contact</p>
            <p className="mt-1 font-semibold">
              {outlet.owner_name || '—'}
            </p>
            {outlet.phone && (
              <a
                href={`tel:${outlet.phone}`}
                className="mt-1 block text-sm text-blue-700"
              >
                {outlet.phone}
              </a>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <CalendarDays className="text-blue-600" />
            <p className="mt-3 text-xs text-slate-500">Onboarded date</p>
            <p className="mt-1 font-semibold">
              {outlet.onboarded_date || '—'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <MapPin className="text-blue-600" />
            <p className="mt-3 text-xs text-slate-500">GPS coordinates</p>
            <p className="mt-1 font-semibold text-sm">
              {outlet.latitude && outlet.longitude
                ? `${outlet.latitude}, ${outlet.longitude}`
                : 'Not available'}
            </p>
          </div>
        </section>

        {/* Credit terms */}
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">
            Payment information
          </h2>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs text-slate-500">Payment terms</p>
              <p className="mt-1 font-medium">
                {outlet.payment_terms || 'Not specified'}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">Credit days</p>
              <p className="mt-1 font-medium">
                {outlet.credit_days ?? 'Not specified'}
              </p>
            </div>
          </div>
        </section>

        {/* Data quality */}
        {missing.length > 0 && (
          <section className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5">
            <div className="flex items-center gap-2 font-semibold text-amber-800">
              <AlertCircle size={19} />
              Data quality attention
            </div>

            <p className="mt-2 text-sm text-amber-700">
              Missing information: {missing.join(', ')}
            </p>
          </section>
        )}

        {/* Billing metrics */}
        <section className="mt-6">
          <h2 className="mb-4 text-lg font-bold text-slate-900">
            Billing performance
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-sm text-slate-500">Total billing</p>
              <p className="mt-2 text-xl font-bold text-slate-900">
                {formatCurrency(totalBilling)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-sm text-slate-500">Total units billed</p>
              <p className="mt-2 text-xl font-bold text-slate-900">
                {totalUnits.toLocaleString('en-IN')}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-sm text-slate-500">Latest billing period</p>
              <p className="mt-2 text-xl font-bold text-slate-900">
                {latestBilling
                  ? formatMonth(latestBilling.billing_month)
                  : 'No billing data'}
              </p>
            </div>
          </div>
        </section>

        {/* Billing chart */}
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">
            Monthly billing trend
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Billing value across available historical months
          </p>

          {billing.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No billing records available for this outlet.
            </p>
          ) : (
            <div className="mt-6 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={billing}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="billing_month"
                    tickFormatter={formatMonth}
                  />
                  <YAxis
                    tickFormatter={(value) =>
                      `₹${(value / 1000).toFixed(0)}k`
                    }
                  />
                  <Tooltip
                    labelFormatter={formatMonth}
                    formatter={(value) => [
                      formatCurrency(value),
                      'Billing value',
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="billing_value"
                    stroke="#2563eb"
                    strokeWidth={3}
                    dot={{ r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <div className="mt-6 flex justify-end">
          <button
            onClick={() => loadDetails()}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={16} />
            Refresh details
          </button>
        </div>
      </div>
    </main>
  )
}
