import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  MapPin,
  Clock,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ClipboardCheck,
  MessageSquare,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/useAuth'

function formatDate(value) {
  if (!value) return 'Not available'

  return new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatTime(value) {
  if (!value) return 'Not recorded'

  return new Date(value).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDuration(value) {
  if (value === null || value === undefined) return 'Not recorded'

  const minutes = Number(value)

  if (!Number.isFinite(minutes)) return 'Not recorded'

  if (minutes < 1) {
    return `${Math.round(minutes * 60)} seconds`
  }

  return `${minutes.toFixed(2)} minutes`
}

function StatusBadge({ status }) {
  const styles = {
    NOT_VERIFIED: 'bg-amber-100 text-amber-800',
    VERIFIED: 'bg-green-100 text-green-800',
    REJECTED: 'bg-red-100 text-red-800',
    PENDING: 'bg-amber-100 text-amber-800',
    IN_PROGRESS: 'bg-blue-100 text-blue-800',
    COMPLETED: 'bg-green-100 text-green-800',
    CANCELLED: 'bg-slate-100 text-slate-600',
  }

  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
        styles[status] || 'bg-slate-100 text-slate-700'
      }`}
    >
      {(status || 'UNKNOWN').replaceAll('_', ' ')}
    </span>
  )
}

export default function VisitHistory() {
  const { bdmCode } = useAuth()
  const navigate = useNavigate()

  const [visits, setVisits] = useState([])
  const [outlets, setOutlets] = useState({})
  const [responses, setResponses] = useState({})
  const [followUps, setFollowUps] = useState({})
  const [expanded, setExpanded] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadHistory = useCallback(async () => {
    if (!bdmCode) {
      setLoading(false)
      return
    }

    try {
      const { data: visitData, error: visitError } = await supabase
        .from('visits')
        .select(`
          visit_id,
          bdm_code,
          outlet_code,
          visit_date,
          check_in,
          duration_minutes,
          purpose,
          remarks,
          source,
          checkin_time,
          checkout_time,
          latitude,
          longitude,
          gps_accuracy,
          outlet_distance_m,
          nearest_outlet_code,
          nearest_outlet_margin_m,
          location_check_status,
          verification_status,
          created_at
        `)
        .eq('bdm_code', bdmCode)
        .order('visit_date', { ascending: false })
        .order('created_at', { ascending: false })

      if (visitError) throw visitError

      const records = visitData || []
      setVisits(records)

      if (records.length === 0) {
        setOutlets({})
        setResponses({})
        setFollowUps({})
        return
      }

      const visitIds = records.map((item) => item.visit_id)
      const outletCodes = [...new Set(records.map((item) => item.outlet_code))]

      const [responseResult, followUpResult] = await Promise.all([
        supabase
          .from('visit_checklist_responses')
          .select('response_id, visit_id, question, response, created_at')
          .in('visit_id', visitIds),

        supabase
          .from('follow_ups')
          .select(`
            follow_up_id,
            visit_id,
            outlet_code,
            action_description,
            due_date,
            status,
            created_at
          `)
          .eq('bdm_code', bdmCode)
          .in('visit_id', visitIds),
      ])

      if (responseResult.error) throw responseResult.error
      if (followUpResult.error) throw followUpResult.error

      const outletRecords = []

      for (let i = 0; i < outletCodes.length; i += 100) {
        const { data, error: outletError } = await supabase
          .from('outlets')
          .select('outlet_code, outlet_name, town')
          .in('outlet_code', outletCodes.slice(i, i + 100))

        if (outletError) throw outletError
        outletRecords.push(...(data || []))
      }

      const outletMap = Object.fromEntries(
        outletRecords.map((item) => [item.outlet_code, item])
      )

      const responseMap = {}
      for (const item of responseResult.data || []) {
        if (!responseMap[item.visit_id]) {
          responseMap[item.visit_id] = []
        }

        responseMap[item.visit_id].push(item)
      }

      const followUpMap = {}
      for (const item of followUpResult.data || []) {
        if (!followUpMap[item.visit_id]) {
          followUpMap[item.visit_id] = []
        }

        followUpMap[item.visit_id].push(item)
      }

      setOutlets(outletMap)
      setResponses(responseMap)
      setFollowUps(followUpMap)
    } catch (err) {
      setError(err.message || 'Unable to load visit history.')
    } finally {
      setLoading(false)
    }
  }, [bdmCode])

  useEffect(() => {
    const timer = setTimeout(() => {
      loadHistory()
    }, 0)

    return () => clearTimeout(timer)
  }, [loadHistory])

  function handleRefresh() {
    setLoading(true)
    setError('')
    loadHistory()
  }

  function toggleVisit(visitId) {
    setExpanded((current) => ({
      ...current,
      [visitId]: !current[visitId],
    }))
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto max-w-4xl space-y-6">

        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button
              onClick={() => navigate('/dashboard')}
              className="mb-3 flex items-center gap-2 text-sm font-medium text-blue-600"
            >
              <ArrowLeft size={16} />
              Dashboard
            </button>

            <h1 className="text-2xl font-bold text-slate-900">
              Visit History
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Your recorded outlet visits and follow-ups
            </p>
          </div>

          <button
            onClick={handleRefresh}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </header>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-slate-500">
            Loading visit history...
          </div>
        ) : visits.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
            <CalendarDays className="mx-auto mb-3 text-slate-400" size={32} />
            <h2 className="font-semibold text-slate-800">
              No visits found
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Your recorded visits will appear here.
            </p>
            <button
              onClick={() => navigate('/visits/new')}
              className="mt-5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Start a Visit
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-500">
              {visits.length} visits found
            </p>

            {visits.map((visit) => {
              const outlet = outlets[visit.outlet_code]
              const isExpanded = !!expanded[visit.visit_id]
              const checklist = responses[visit.visit_id] || []
              const actions = followUps[visit.visit_id] || []

              return (
                <article
                  key={visit.visit_id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
                >
                  <div className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="font-semibold text-slate-900">
                          {outlet?.outlet_name || visit.outlet_code}
                        </h2>

                        <p className="mt-1 text-sm text-slate-500">
                          {visit.outlet_code}
                          {outlet?.town ? ` · ${outlet.town}` : ''}
                        </p>
                      </div>

                      <StatusBadge status={visit.verification_status} />
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                      <div className="flex items-center gap-2 text-slate-600">
                        <CalendarDays size={16} />
                        {formatDate(visit.visit_date)}
                      </div>

                      <div className="flex items-center gap-2 text-slate-600">
                        <Clock size={16} />
                        Check-in: {formatTime(visit.checkin_time)}
                      </div>

                      <div className="flex items-center gap-2 text-slate-600">
                        <Clock size={16} />
                        Check-out: {formatTime(visit.checkout_time)}
                      </div>

                      <div className="flex items-center gap-2 text-slate-600">
                        <Clock size={16} />
                        Duration: {formatDuration(visit.duration_minutes)}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <StatusBadge
                        status={
                          visit.checkout_time ? 'COMPLETED' : 'IN_PROGRESS'
                        }
                      />

                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                        {visit.source === 'HISTORICAL_IMPORT'
                          ? 'Historical Import'
                          : 'Application Visit'}
                      </span>
                    </div>

                    <button
                      onClick={() => toggleVisit(visit.visit_id)}
                      className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 py-2.5 text-sm font-medium text-blue-700 hover:bg-blue-50"
                    >
                      {isExpanded ? (
                        <>
                          Hide visit details <ChevronUp size={16} />
                        </>
                      ) : (
                        <>
                          View visit details <ChevronDown size={16} />
                        </>
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="space-y-5 border-t border-slate-200 bg-slate-50 p-5">

                      <section>
                        <h3 className="mb-2 flex items-center gap-2 font-semibold text-slate-800">
                          <MessageSquare size={17} />
                          Visit Discussion
                        </h3>

                        <p className="text-sm text-slate-600">
                          Purpose: {visit.purpose || 'Not recorded'}
                        </p>

                        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
                          Notes: {visit.remarks || 'No notes recorded'}
                        </p>
                      </section>

                      <section>
                        <h3 className="mb-2 flex items-center gap-2 font-semibold text-slate-800">
                          <MapPin size={17} />
                          GPS Evidence
                        </h3>

                        {visit.latitude !== null &&
                        visit.longitude !== null ? (
                          <div className="space-y-1 text-sm text-slate-600">
                            <p>Latitude: {visit.latitude}</p>
                            <p>Longitude: {visit.longitude}</p>
                            <p>
                              Accuracy: {visit.gps_accuracy ?? 'Unknown'} metres
                            </p>
                            <p>
                              Outlet proximity: {(visit.location_check_status || 'Not evaluated').replaceAll('_', ' ')}
                            </p>
                            {visit.outlet_distance_m !== null && (
                              <p>Distance to outlet pin: {visit.outlet_distance_m} metres</p>
                            )}
                            {visit.nearest_outlet_code && (
                              <p>Nearest other assigned outlet: {visit.nearest_outlet_code} ({visit.nearest_outlet_margin_m} m distance margin)</p>
                            )}
                            <a
                              href={`https://www.openstreetmap.org/?mlat=${visit.latitude}&mlon=${visit.longitude}#map=17/${visit.latitude}/${visit.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-block pt-2 font-medium text-blue-600"
                            >
                              View GPS location
                            </a>
                          </div>
                        ) : (
                          <p className="text-sm text-slate-500">
                            GPS coordinates are not available for this visit.
                          </p>
                        )}
                      </section>

                      <section>
                        <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-800">
                          <ClipboardCheck size={17} />
                          Checklist Responses
                        </h3>

                        {checklist.length > 0 ? (
                          <div className="space-y-3">
                            {checklist.map((item) => (
                              <div
                                key={item.response_id}
                                className="rounded-lg border border-slate-200 bg-white p-3"
                              >
                                <p className="text-sm font-medium text-slate-700">
                                  {item.question}
                                </p>
                                <p className="mt-1 text-sm text-blue-700">
                                  {item.response || 'No response'}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-slate-500">
                            No checklist responses recorded.
                          </p>
                        )}
                      </section>

                      <section>
                        <h3 className="mb-3 font-semibold text-slate-800">
                          Follow-up Actions
                        </h3>

                        {actions.length > 0 ? (
                          <div className="space-y-3">
                            {actions.map((item) => (
                              <div
                                key={item.follow_up_id}
                                className="rounded-lg border border-slate-200 bg-white p-3"
                              >
                                <p className="text-sm font-medium text-slate-700">
                                  {item.action_description}
                                </p>

                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-xs text-slate-500">
                                    Due: {formatDate(item.due_date)}
                                  </span>
                                  <StatusBadge status={item.status} />
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-slate-500">
                            No follow-up actions recorded.
                          </p>
                        )}
                      </section>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>
    </main>
  )
}
