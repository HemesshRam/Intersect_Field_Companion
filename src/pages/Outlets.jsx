import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Search,
  RefreshCw,
  Store,
  MapPin,
  Phone,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
} from 'lucide-react'

import { useAuth } from '../context/useAuth'
import {
  getAssignedOutlets,
  getAssignedOutletsForMap,
  getAssignedTowns,
} from '../services/outletService'
import OutletMap from '../components/outlets/OutletMap'

const STATUS_OPTIONS = [
  'ALL',
  'ACTIVE',
  'DORMANT',
  'HOLD',
  'INACTIVE',
  'MISSING',
]

function formatStatus(status) {
  if (!status) return 'Missing'
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase()
}

function statusStyle(status) {
  const normalized = (status || '').toLowerCase()

  if (normalized === 'active') {
    return 'bg-green-50 text-green-700'
  }

  if (normalized === 'dormant') {
    return 'bg-amber-50 text-amber-700'
  }

  if (normalized === 'hold') {
    return 'bg-orange-50 text-orange-700'
  }

  if (normalized === 'inactive') {
    return 'bg-red-50 text-red-700'
  }

  return 'bg-slate-100 text-slate-600'
}

export default function Outlets() {
  const { bdmCode } = useAuth()
  const navigate = useNavigate()

  const [outlets, setOutlets] = useState([])
  const [towns, setTowns] = useState([])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('ALL')
  const [town, setTown] = useState('ALL')
  const [page, setPage] = useState(1)

  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [view, setView] = useState('list')
  const [mapOutlets, setMapOutlets] = useState([])
  const [missingCoordinates, setMissingCoordinates] = useState(0)
  const [mapLoading, setMapLoading] = useState(false)
  const [mapError, setMapError] = useState('')

  const loadOutlets = useCallback(async () => {
    if (!bdmCode) return

    setLoading(true)
    setError('')

    try {
      const result = await getAssignedOutlets({
        bdmCode,
        page,
        search,
        status,
        town,
      })

      setOutlets(result.outlets)
      setTotal(result.total)
      setTotalPages(result.totalPages)
    } catch (err) {
      setError(err.message || 'Unable to load outlets')
    } finally {
      setLoading(false)
    }
  }, [bdmCode, page, search, status, town])

  useEffect(() => {
    getAssignedTowns(bdmCode)
      .then(setTowns)
      .catch((err) => setError(err.message))
  }, [bdmCode])

  useEffect(() => {
    const timer = setTimeout(loadOutlets, 300)
    return () => clearTimeout(timer)
  }, [loadOutlets])

  const loadMapOutlets = useCallback(async () => {
    if (!bdmCode) return

    setMapLoading(true)
    setMapError('')

    try {
      const result = await getAssignedOutletsForMap(bdmCode)
      setMapOutlets(result.outlets)
      setMissingCoordinates(result.missingCoordinates)
    } catch (err) {
      setMapError(err.message || 'Unable to load outlet map')
    } finally {
      setMapLoading(false)
    }
  }, [bdmCode])

  useEffect(() => {
    if (view !== 'map') return undefined

    const timer = setTimeout(() => {
      loadMapOutlets()
    }, 0)

    return () => clearTimeout(timer)
  }, [view, loadMapOutlets])

  function updateFilter(setter, value) {
    setter(value)
    setPage(1)
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-7">
          <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
            Field management
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            Outlets
          </h1>
          <p className="mt-2 text-slate-500">
            Manage and explore your assigned retail outlets.
          </p>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">Assigned outlets</p>
              <Store className="text-blue-600" size={22} />
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              {total}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Matching your current filters
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">Available towns</p>
              <MapPin className="text-blue-600" size={22} />
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              {towns.length}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Across your territory
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row">
            <div className="relative flex-1">
              <Search
                size={19}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={search}
                onChange={(event) =>
                  updateFilter(setSearch, event.target.value)
                }
                placeholder="Search outlet, code, town or owner..."
                className="w-full rounded-lg border border-slate-200 py-3 pl-10 pr-4 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <select
              value={status}
              onChange={(event) =>
                updateFilter(setStatus, event.target.value)
              }
              className="rounded-lg border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option === 'ALL' ? 'All statuses' : formatStatus(option === 'MISSING' ? '' : option)}
                </option>
              ))}
            </select>

            <select
              value={town}
              onChange={(event) =>
                updateFilter(setTown, event.target.value)
              }
              className="rounded-lg border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"
            >
              <option value="ALL">All towns</option>
              {towns.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>

            <button
              onClick={loadOutlets}
              disabled={loading}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={17} />
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-5 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle size={18} />
            {error}
          </div>
        )}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={() => setView('list')}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              view === 'list'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            List view
          </button>

          <button
            type="button"
            onClick={() => setView('map')}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              view === 'map'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            Map view
          </button>
        </div>

        {view === 'map' && (
          <div className="mt-5">
            {mapLoading ? (
              <div className="rounded-xl border bg-white p-10 text-center text-slate-500">
                Loading outlet locations...
              </div>
            ) : mapError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
                {mapError}
                <button
                  type="button"
                  onClick={loadMapOutlets}
                  className="ml-3 font-semibold underline"
                >
                  Retry
                </button>
              </div>
            ) : (
              <OutletMap
                outlets={mapOutlets}
                missingCoordinates={missingCoordinates}
                onSelectOutlet={(code) =>
                  navigate(`/outlets/${encodeURIComponent(code)}`)
                }
              />
            )}
          </div>
        )}

        {view === 'list' && (
          <div className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-900">
              Outlet directory
            </h2>
            <span className="text-sm text-slate-500">
              {total} results
            </span>
          </div>

          {loading ? (
            <div className="p-12 text-center text-slate-500">
              Loading outlets...
            </div>
          ) : outlets.length === 0 ? (
            <div className="p-12 text-center">
              <Store className="mx-auto text-slate-300" size={36} />
              <p className="mt-3 font-medium text-slate-700">
                No outlets found
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Try changing your search or filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-4">Outlet</th>
                    <th className="px-5 py-4">Town</th>
                    <th className="px-5 py-4">Owner</th>
                    <th className="px-5 py-4">Contact</th>
                    <th className="px-5 py-4">Status</th>
                    <th className="px-5 py-4">Data quality</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {outlets.map((outlet) => {
                    const missing = []

                    if (!outlet.outlet_name) missing.push('Name')
                    if (!outlet.phone) missing.push('Phone')
                    if (!outlet.latitude || !outlet.longitude) {
                      missing.push('GPS')
                    }
                    if (!outlet.status) missing.push('Status')

                    return (
                      <tr
                        key={outlet.outlet_code}
                        onClick={() =>
                          navigate(`/outlets/${encodeURIComponent(outlet.outlet_code)}`)
                        }
                        className="cursor-pointer hover:bg-blue-50"
                      >
                        <td className="px-5 py-4">
                          <p className="font-semibold text-slate-900">
                            {outlet.outlet_name || 'Unnamed outlet'}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {outlet.outlet_code}
                          </p>
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {outlet.town || '—'}
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {outlet.owner_name || '—'}
                        </td>

                        <td className="px-5 py-4">
                          {outlet.phone ? (
                            <a
                              href={`tel:${outlet.phone}`}
                              className="flex items-center gap-2 text-blue-700 hover:underline"
                            >
                              <Phone size={15} />
                              {outlet.phone}
                            </a>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <span className={`rounded-full px-3 py-1 text-xs font-medium ${statusStyle(outlet.status)}`}>
                            {formatStatus(outlet.status)}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          {missing.length === 0 ? (
                            <span className="text-xs font-medium text-green-700">
                              Complete
                            </span>
                          ) : (
                            <span className="text-xs text-amber-700">
                              Missing: {missing.join(', ')}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-500">
              Page {page} of {Math.max(totalPages, 1)}
              {' · '}
              {total} outlets
            </p>

            <div className="flex gap-2">
              <button
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page <= 1 || loading}
                className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-40"
              >
                <ChevronLeft size={16} />
                Previous
              </button>

              <button
                onClick={() => setPage((current) => current + 1)}
                disabled={page >= totalPages || loading}
                className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-40"
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
          </div>
        )}
      </main>
    </div>
  )
}
