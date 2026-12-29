import { useEffect, useRef, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapPin, Clock, CheckCircle, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/useAuth'
import {
  evaluateOutletProximity,
  getCurrentLocation,
} from '../services/locationService'
import { createVisit } from '../services/visitService'
import { syncLocalVisit } from '../services/visitSyncService'
import {
  cacheAssignedOutlets,
  getCachedOutlets,
  saveLocalVisit,
  getLocalVisit,
  getLocalVisits,
  updateLocalVisit,
} from '../services/offlineDatabase'

const CHECKLISTS_BY_OUTLET_TYPE = {
  'Premium Reseller': [
    'Reviewed sales performance and premium model mix',
    'Checked premium model stock and display readiness',
    'Discussed upcoming product requirements',
    'Reviewed outstanding payments',
    'Agreed a sales or business support action',
  ],
  'General Trade': [
    'Reviewed current sales performance',
    'Checked core product stock availability',
    'Discussed replenishment requirements',
    'Reviewed outstanding payments',
    'Agreed a next order or support action',
  ],
  'Mobile Specialist': [
    'Reviewed sales and model performance',
    'Checked model-wise stock availability',
    'Discussed product knowledge or demo needs',
    'Reviewed outstanding payments',
    'Agreed a sales support action',
  ],
  'Multi-Yard': [
    'Reviewed sales across the outlet locations',
    'Checked stock availability by location',
    'Discussed replenishment and transfer needs',
    'Reviewed outstanding payments',
    'Agreed an operational or business support action',
  ],
}

const DEFAULT_CHECKLIST = [
  'Reviewed current sales performance',
  'Checked stock availability',
  'Discussed upcoming product requirements',
  'Reviewed outstanding payments',
  'Agreed a business support action',
]

function getChecklist(outletType) {
  return CHECKLISTS_BY_OUTLET_TYPE[outletType] || DEFAULT_CHECKLIST
}

const PURPOSES = [
  'Sales Review',
  'Stock Review',
  'Payment Follow-up',
  'Relationship Management',
  'New Business Opportunity',
  'Other',
]

export default function VisitExecution() {
  const { bdmCode, profile } = useAuth()
  const navigate = useNavigate()

  const [outlets, setOutlets] = useState([])
  const [outletCode, setOutletCode] = useState('')
  const [purpose, setPurpose] = useState('')
  const [remarks, setRemarks] = useState('')
  const [responses, setResponses] = useState(
    DEFAULT_CHECKLIST.map((question) => ({ question, response: '' }))
  )
  const [action, setAction] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [visit, setVisit] = useState(null)
  const [location, setLocation] = useState(null)
  const [loading, setLoading] = useState(false)
  const [outletLoading, setOutletLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const syncInProgress = useRef(false)

  useEffect(() => {
    let active = true

    async function loadOutlets() {
      if (!bdmCode) {
        setError('Your BDM account is not linked correctly.')
        setOutletLoading(false)
        return
      }

      try {
      if (!navigator.onLine) {
        throw new Error('OFFLINE')
      }

        const { data: assignments, error: assignmentError } =
          await supabase
            .from('outlet_assignments')
            .select('outlet_code')
            .eq('bdm_code', bdmCode)
            .eq('is_active', true)

        if (assignmentError) throw assignmentError

        const codes = (assignments || []).map(
          (item) => item.outlet_code
        )

        const records = []

        for (let i = 0; i < codes.length; i += 100) {
          const { data, error: outletError } = await supabase
            .from('outlets')
            .select('outlet_code, outlet_name, outlet_type, town, status, latitude, longitude')
            .in('outlet_code', codes.slice(i, i + 100))
            .order('outlet_name')

          if (outletError) throw outletError
          records.push(...(data || []))
        }

        await cacheAssignedOutlets(records)

        if (active) {
          setOutlets(records)
          setError('')
        }
      } catch {
        const cachedOutlets = await getCachedOutlets()

        if (!active) return

        if (cachedOutlets.length > 0) {
          setOutlets(cachedOutlets)
          setMessage('Offline mode: displaying previously cached outlets.')
          setError('')
        } else {
          setError(
            'Unable to load outlets. Connect to the internet once to cache your assigned outlets.'
          )
        }
      } finally {
        if (active) setOutletLoading(false)
      }
    }

    loadOutlets()

    return () => {
      active = false
    }
  }, [bdmCode])

  const syncOneVisit = useCallback(async (localVisit) => {
    if (!navigator.onLine || syncInProgress.current) return

    syncInProgress.current = true

    try {
      await updateLocalVisit(localVisit.visit_id, {
        sync_status: 'SYNCING',
      })

      await syncLocalVisit(localVisit)

      await updateLocalVisit(localVisit.visit_id, {
        sync_status: 'SYNCED',
      })

      setVisit((current) =>
        current?.visit_id === localVisit.visit_id
          ? { ...current, sync_status: 'SYNCED' }
          : current
      )

      setMessage('Visit, checklist and follow-up synchronized successfully.')
      setError('')
    } catch (err) {
      await updateLocalVisit(localVisit.visit_id, {
        sync_status: 'FAILED',
      })

      setMessage('Visit saved locally. Synchronization can be retried.')
      setError(`Synchronization failed: ${err.message}`)
    } finally {
      syncInProgress.current = false
    }
  }, [])

  const syncPendingVisits = useCallback(async () => {
    if (!navigator.onLine || syncInProgress.current || !bdmCode) return

    try {
      const localVisits = await getLocalVisits(bdmCode)

      const completedPendingVisits = localVisits.filter(
        (item) => item.checkout_time && item.sync_status !== 'SYNCED'
      )

      for (const pendingVisit of completedPendingVisits) {
        if (!navigator.onLine) break
        await syncOneVisit(pendingVisit)
      }
    } catch (err) {
      setError(`Unable to process pending visits: ${err.message}`)
    }
  }, [bdmCode, syncOneVisit])

  useEffect(() => {
    function handleOnline() {
      syncPendingVisits()
    }

    window.addEventListener('online', handleOnline)

    const timer = navigator.onLine
      ? setTimeout(() => syncPendingVisits(), 0)
      : null

    return () => {
      window.removeEventListener('online', handleOnline)
      if (timer !== null) clearTimeout(timer)
    }
  }, [syncPendingVisits])

  useEffect(() => {
    let active = true

    async function restoreVisit() {
      if (!bdmCode) return

      try {
        const localVisits = await getLocalVisits(bdmCode)

        const pendingVisit = localVisits.find(
          (item) => item.sync_status !== 'SYNCED' && item.checkout_time
        ) || localVisits.find(
          (item) => item.sync_status !== 'SYNCED' && !item.checkout_time
        )

        if (!pendingVisit || !active) return

        setVisit(pendingVisit)
        setOutletCode(pendingVisit.outlet_code)
        setPurpose(pendingVisit.purpose || '')
        setRemarks(pendingVisit.remarks || '')
        setResponses(
          pendingVisit.responses?.length
            ? pendingVisit.responses
            : getChecklist(pendingVisit.checklist_type).map((question) => ({
                question,
                response: '',
              }))
        )
        setAction(pendingVisit.action || '')
        setDueDate(pendingVisit.due_date || '')

        if (
          Number.isFinite(pendingVisit.latitude) &&
          Number.isFinite(pendingVisit.longitude) &&
          Number.isFinite(pendingVisit.gps_accuracy)
        ) {
          setLocation({
            latitude: pendingVisit.latitude,
            longitude: pendingVisit.longitude,
            accuracy: pendingVisit.gps_accuracy,
          })
        }

        setMessage(
          'Previous visit restored from local storage. Sync status: ' +
          pendingVisit.sync_status
        )
      } catch (err) {
        if (active) {
          setError(`Unable to restore local visit: ${err.message}`)
        }
      }
    }

    restoreVisit()

    return () => {
      active = false
    }
  }, [bdmCode])

  async function handleCheckIn() {
    setError('')
    setMessage('')

    if (!outletCode || !purpose) {
      setError('Select an outlet and visit purpose first.')
      return
    }

    setLoading(true)

    try {
      // Capture GPS before creating the local visit.
      const gps = await getCurrentLocation()
      const proximity = evaluateOutletProximity(gps, selectedOutlet, outlets)
      const now = new Date()
      const visitId = crypto.randomUUID()

      const newVisit = {
        visit_id: visitId,
        bdm_code: bdmCode,
        outlet_code: outletCode,
        visit_date: now.toLocaleDateString('en-CA'),
        check_in: now.toTimeString().slice(0, 8),
        checkin_time: now.toISOString(),
        checkout_time: null,
        duration_minutes: null,
        purpose,
        remarks: remarks.trim() || null,
        latitude: gps.latitude,
        longitude: gps.longitude,
        gps_accuracy: gps.accuracy,
        outlet_distance_m: proximity.distanceMeters,
        nearest_outlet_code: proximity.nearestOutletCode,
        nearest_outlet_margin_m: proximity.nearestOutletMarginMeters,
        location_check_status: proximity.status,
        source: 'APPLICATION',
        verification_status: 'NOT_VERIFIED',
        location: gps,
        checklist_type: selectedOutlet?.outlet_type || 'DEFAULT',
        responses: getChecklist(selectedOutlet?.outlet_type).map((item) => ({
          question: item,
          response: '',
        })),
        action: '',
        due_date: '',
        sync_status: 'PENDING',
      }

      await saveLocalVisit(newVisit)

      const savedVisit = await getLocalVisit(visitId)

      if (!savedVisit) {
        throw new Error('Unable to save the visit locally.')
      }

      setLocation(gps)
      setVisit(savedVisit)

      if (navigator.onLine) {
        try {
          await createVisit(newVisit)

          await updateLocalVisit(visitId, {
            sync_status: 'CHECKIN_SYNCED',
          })

          setVisit((current) => ({
            ...current,
            sync_status: 'CHECKIN_SYNCED',
          }))

          setMessage('GPS check-in recorded and synchronized successfully.')
        } catch (syncError) {
          setMessage(
            'Visit saved locally. Synchronization is pending: ' +
            syncError.message
          )
        }
      } else {
        setMessage(
          'Offline mode: visit saved locally. Synchronization is pending.'
        )
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function updateResponse(index, value) {
    const updatedResponses = responses.map((item, i) =>
      i === index ? { ...item, response: value } : item
    )

    setResponses(updatedResponses)

    if (!visit?.visit_id) return

    try {
      await updateLocalVisit(visit.visit_id, {
        responses: updatedResponses,
        sync_status:
          visit.sync_status === 'CHECKIN_SYNCED'
            ? 'CHECKIN_SYNCED'
            : 'PENDING',
      })
    } catch (err) {
      setError(`Unable to save checklist locally: ${err.message}`)
    }
  }

  async function handleActionChange(value) {
    setAction(value)

    if (!visit?.visit_id) return

    try {
      await updateLocalVisit(visit.visit_id, {
        action: value,
      })
    } catch (err) {
      setError(`Unable to save agreed action: ${err.message}`)
    }
  }

  async function handleDueDateChange(value) {
    setDueDate(value)

    if (!visit?.visit_id) return

    try {
      await updateLocalVisit(visit.visit_id, {
        due_date: value,
      })
    } catch (err) {
      setError(`Unable to save follow-up date: ${err.message}`)
    }
  }

  async function handleCheckOut() {
    setError('')
    setMessage('')

    if (!visit) return

    if (responses.some((item) => !item.response)) {
      setError('Please complete all five checklist responses.')
      return
    }

    if (action.trim() && !dueDate) {
      setError('Select a follow-up date for the agreed action.')
      return
    }

    setLoading(true)

    try {
      const checkoutTime = new Date()
      const checkinTime = new Date(visit.checkin_time)

      const durationMinutes =
        (checkoutTime.getTime() - checkinTime.getTime()) / 60000

      if (!Number.isFinite(durationMinutes) || durationMinutes < 0) {
        throw new Error('Invalid visit duration.')
      }

      const completedVisit = {
        ...visit,
        checkout_time: checkoutTime.toISOString(),
        duration_minutes: Math.round(durationMinutes * 100) / 100,
        responses,
        action: action.trim(),
        due_date: dueDate || null,
        sync_status: 'CHECKOUT_PENDING',
        verification_status: 'NOT_VERIFIED',
      }

      await updateLocalVisit(visit.visit_id, completedVisit)

      setVisit(completedVisit)

      if (navigator.onLine) {
        await syncOneVisit(completedVisit)
      } else {
        setMessage(
          'Offline checkout saved successfully. Synchronization is pending.'
        )
      }
    } catch (err) {
      setError(`Unable to save checkout: ${err.message}`)
    } finally {
      setLoading(false)
    }
  }

  const selectedOutlet = outlets.find(
    (item) => item.outlet_code === outletCode
  )

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <header>
          <button
            onClick={() => navigate('/dashboard')}
            className="mb-3 text-sm font-medium text-blue-600"
          >
            ← Back to Dashboard
          </button>

          <h1 className="text-2xl font-bold text-slate-900">
            Visit Execution
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Welcome, {profile?.full_name || 'BDM'}
          </p>
        </header>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {message && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            {message}
          </div>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 font-semibold text-slate-900">
            1. Outlet Information
          </h2>

          {outletLoading ? (
            <p className="text-sm text-slate-500">Loading outlets...</p>
          ) : (
            <select
              value={outletCode}
              onChange={(e) => {
                const nextOutletCode = e.target.value
                const nextOutlet = outlets.find(
                  (item) => item.outlet_code === nextOutletCode
                )
                setOutletCode(nextOutletCode)
                setResponses(
                  getChecklist(nextOutlet?.outlet_type).map((question) => ({
                    question,
                    response: '',
                  }))
                )
              }}
              disabled={!!visit}
              className="w-full rounded-lg border border-slate-300 p-3 text-sm"
            >
              <option value="">Select assigned outlet</option>
              {outlets.map((outlet) => (
                <option
                  key={outlet.outlet_code}
                  value={outlet.outlet_code}
                >
                  {outlet.outlet_name || outlet.outlet_code} — {outlet.town}
                </option>
              ))}
            </select>
          )}

          {selectedOutlet && (
            <p className="mt-2 text-sm text-slate-500">
              {selectedOutlet.outlet_code} · {selectedOutlet.status}
            </p>
          )}

          <label className="mt-4 block text-sm font-medium text-slate-700">
            Visit purpose
          </label>

          <select
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            disabled={!!visit}
            className="mt-2 w-full rounded-lg border border-slate-300 p-3 text-sm"
          >
            <option value="">Select purpose</option>
            {PURPOSES.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>

          <label className="mt-4 block text-sm font-medium text-slate-700">
            Initial notes
          </label>

          <textarea
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            disabled={!!visit}
            rows={3}
            placeholder="Enter visit observations..."
            className="mt-2 w-full rounded-lg border border-slate-300 p-3 text-sm"
          />
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 font-semibold text-slate-900">
            2. GPS Check-in
          </h2>

          {!visit ? (
            <button
              onClick={handleCheckIn}
              disabled={loading || outletLoading || outlets.length === 0}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-medium text-white disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="animate-spin" size={18} />
              ) : (
                <MapPin size={18} />
              )}
              Capture GPS & Check In
            </button>
          ) : (
            <div className="space-y-2 text-sm">
              <p className="flex items-center gap-2 font-medium text-green-700">
                <CheckCircle size={18} />
                Check-in recorded
              </p>
              <p>Latitude: {location?.latitude}</p>
              <p>Longitude: {location?.longitude}</p>
              <p>GPS accuracy: {location?.accuracy.toFixed(1)} metres</p>
              <p>Outlet proximity: {visit.location_check_status?.replaceAll('_', ' ') || 'Not evaluated'}</p>
              {Number.isFinite(visit.outlet_distance_m) && (
                <p>Distance from outlet pin: {visit.outlet_distance_m} metres</p>
              )}
              {visit.location_check_status === 'AMBIGUOUS_NEARBY_OUTLET' && (
                <p className="text-amber-700">
                  Nearby outlet GPS pins overlap the reported accuracy; location does not distinguish the counter.
                </p>
              )}
              <p className="text-slate-500">
                Verification: NOT_VERIFIED
              </p>
            </div>
          )}
        </section>

        {visit && !visit.checkout_time && (
          <>
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 font-semibold text-slate-900">
                3. Visit Checklist
              </h2>

              <div className="space-y-5">
                {responses.map((item, index) => (
                  <div key={item.question}>
                    <p className="mb-2 text-sm font-medium text-slate-700">
                      {index + 1}. {item.question}
                    </p>

                    <select
                      value={item.response}
                      onChange={(e) =>
                        updateResponse(index, e.target.value)
                      }
                      className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                    >
                      <option value="">Select response</option>
                      <option value="YES">Yes</option>
                      <option value="NO">No</option>
                      <option value="NOT_APPLICABLE">Not applicable</option>
                    </select>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 font-semibold text-slate-900">
                4. Agreed Action & Follow-up
              </h2>

              <label className="block text-sm font-medium text-slate-700">
                Agreed action
              </label>

              <textarea
                value={action}
                onChange={(e) => handleActionChange(e.target.value)}
                rows={3}
                placeholder="What action was agreed with the outlet?"
                className="mt-2 w-full rounded-lg border border-slate-300 p-3 text-sm"
              />

              <label className="mt-4 block text-sm font-medium text-slate-700">
                Follow-up due date (required if action is entered)
              </label>

              <input
                type="date"
                value={dueDate}
                min={new Date().toLocaleDateString('en-CA')}
                onChange={(e) => handleDueDateChange(e.target.value)}
                className="mt-2 w-full rounded-lg border border-slate-300 p-3 text-sm"
              />
            </section>

            <button
              onClick={handleCheckOut}
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-3 font-semibold text-white disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="animate-spin" size={18} />
              ) : (
                <Clock size={18} />
              )}
              Complete Visit & Check Out
            </button>
          </>
        )}

        {visit?.checkout_time && (
          <section className="rounded-xl border border-green-200 bg-green-50 p-5">
            <h2 className="font-semibold text-green-800">
              Visit completed
            </h2>
            <p className="mt-2 text-sm text-green-700">
              Duration: {visit.duration_minutes} minutes
            </p>
            <p className="mt-1 text-sm text-green-700">
              Verification status: {visit.verification_status}
            </p>
            <button
              onClick={() => navigate('/dashboard')}
              className="mt-4 rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white"
            >
              Return to Dashboard
            </button>
          </section>
        )}
      </div>
    </main>
  )
}
