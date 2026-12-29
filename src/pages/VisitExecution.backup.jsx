
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapPin, Clock, CheckCircle, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/useAuth'
import { getCurrentLocation } from '../services/locationService'
import {
  createVisit,
  checkOutVisit,
  saveChecklistResponses,
  createFollowUp,
} from '../services/visitService'

const CHECKLIST = [
  'Discussed current sales performance',
  'Checked stock availability',
  'Discussed upcoming product requirements',
  'Discussed outstanding payments',
  'Identified business support requirements',
]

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
    CHECKLIST.map((question) => ({ question, response: '' }))
  )
  const [action, setAction] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [visit, setVisit] = useState(null)
  const [location, setLocation] = useState(null)
  const [loading, setLoading] = useState(false)
  const [outletLoading, setOutletLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true

    async function loadOutlets() {
      if (!bdmCode) {
        setError('Your BDM account is not linked correctly.')
        setOutletLoading(false)
        return
      }

      try {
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

        if (codes.length === 0) {
          if (active) setOutlets([])
          return
        }

        const records = []

        for (let i = 0; i < codes.length; i += 100) {
          const { data, error: outletError } = await supabase
            .from('outlets')
            .select('outlet_code, outlet_name, town, status')
            .in('outlet_code', codes.slice(i, i + 100))
            .order('outlet_name')

          if (outletError) throw outletError
          records.push(...(data || []))
        }

        if (active) setOutlets(records)
      } catch (err) {
        if (active) setError(err.message)
      } finally {
        if (active) setOutletLoading(false)
      }
    }

    loadOutlets()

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
      const gps = await getCurrentLocation()

      const newVisit = await createVisit({
        visit_id: crypto.randomUUID(),
        bdm_code: bdmCode,
        outlet_code: outletCode,
        purpose,
        remarks: remarks.trim() || null,
        location: gps,
      })

      setLocation(gps)
      setVisit(newVisit)
      setMessage('GPS check-in recorded successfully.')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function updateResponse(index, value) {
    setResponses((current) =>
      current.map((item, i) =>
        i === index ? { ...item, response: value } : item
      )
    )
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
      await saveChecklistResponses(visit.visit_id, responses)

      if (action.trim()) {
        await createFollowUp({
          visitId: visit.visit_id,
          outletCode: visit.outlet_code,
          bdmCode,
          actionDescription: action.trim(),
          dueDate,
        })
      }

      const completedVisit = await checkOutVisit(visit.visit_id)

      setVisit(completedVisit)
      setMessage('Visit completed and check-out recorded.')
    } catch (err) {
      setError(err.message)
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
              onChange={(e) => setOutletCode(e.target.value)}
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
                onChange={(e) => setAction(e.target.value)}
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
                onChange={(e) => setDueDate(e.target.value)}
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
