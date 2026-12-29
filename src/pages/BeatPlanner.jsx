import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, CalendarDays, MapPin, Plus, X } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { getAssignedOutlets } from '../services/outletService'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function getMonday(value = new Date()) {
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  const day = date.getDay()
  date.setDate(date.getDate() - (day === 0 ? 6 : day - 1))
  return date.toLocaleDateString('en-CA')
}

function readPlan(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}')
  } catch {
    return {}
  }
}

export default function BeatPlanner() {
  const { bdmCode } = useAuth()
  const navigate = useNavigate()
  const [weekStart, setWeekStart] = useState(getMonday())
  const [outlets, setOutlets] = useState([])
  const [, setPlanVersion] = useState(0)
  const [selected, setSelected] = useState('')
  const [day, setDay] = useState(DAYS[0])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const storageKey = `intersect-beat-plan:${bdmCode}:${weekStart}`
  const plan = readPlan(storageKey)

  useEffect(() => {
    let active = true

    async function loadOutlets() {
      if (!bdmCode) {
        setError('Your BDM account is not linked correctly.')
        setLoading(false)
        return
      }

      try {
        const firstPage = await getAssignedOutlets({ bdmCode, page: 1 })
        const allOutlets = [...firstPage.outlets]

        for (let page = 2; page <= firstPage.totalPages; page += 1) {
          const result = await getAssignedOutlets({ bdmCode, page })
          allOutlets.push(...result.outlets)
        }

        if (active) {
          setOutlets(allOutlets)
          setError('')
        }
      } catch (err) {
        if (active) setError(err.message || 'Unable to load assigned outlets.')
      } finally {
        if (active) setLoading(false)
      }
    }

    loadOutlets()
    return () => {
      active = false
    }
  }, [bdmCode])

  function addOutlet(event) {
    event.preventDefault()
    if (!selected) return

    const updated = {
      ...plan,
      [day]: [...(plan[day] || []), selected],
    }
    localStorage.setItem(storageKey, JSON.stringify(updated))
    setPlanVersion((version) => version + 1)
    setSelected('')
  }

  function removeOutlet(dayName, index) {
    const updated = {
      ...plan,
      [dayName]: plan[dayName].filter((_, itemIndex) => itemIndex !== index),
    }
    localStorage.setItem(storageKey, JSON.stringify(updated))
    setPlanVersion((version) => version + 1)
  }

  const outletByCode = new Map(outlets.map((outlet) => [outlet.outlet_code, outlet]))
  const plannedCodes = new Set(Object.values(plan).flat())

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <header>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="mb-3 flex items-center gap-2 text-sm font-medium text-blue-700"
          >
            <ArrowLeft size={16} /> Dashboard
          </button>
          <h1 className="text-2xl font-bold text-slate-900">Weekly beat plan</h1>
          <p className="mt-1 text-sm text-slate-500">
            Plan assigned outlet stops by day. The plan is saved in this browser.
          </p>
        </header>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <label className="block text-sm font-medium text-slate-700">
            Week starting Monday
          </label>
          <input
            type="date"
            value={weekStart}
            onChange={(event) => setWeekStart(getMonday(`${event.target.value}T00:00:00`))}
            className="mt-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <form onSubmit={addOutlet} className="mt-5 flex flex-col gap-3 sm:flex-row">
            <select value={day} onChange={(event) => setDay(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              {DAYS.map((item) => <option key={item}>{item}</option>)}
            </select>
            <select value={selected} onChange={(event) => setSelected(event.target.value)} disabled={loading} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Select an assigned outlet</option>
              {outlets.filter((outlet) => !plannedCodes.has(outlet.outlet_code)).map((outlet) => (
                <option key={outlet.outlet_code} value={outlet.outlet_code}>
                  {outlet.outlet_name} · {outlet.town}
                </option>
              ))}
            </select>
            <button type="submit" disabled={!selected} className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              <Plus size={16} /> Add stop
            </button>
          </form>
          {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
          {loading && <p className="mt-3 text-sm text-slate-500">Loading assigned outlets...</p>}
        </section>

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {DAYS.map((dayName) => (
            <article key={dayName} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                <CalendarDays size={18} className="text-blue-600" /> {dayName}
              </h2>
              {(plan[dayName] || []).length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">No stops planned.</p>
              ) : (
                <ol className="mt-4 space-y-2">
                  {plan[dayName].map((code, index) => {
                    const outlet = outletByCode.get(code)
                    return (
                      <li key={`${code}-${index}`} className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 p-3">
                        <span className="min-w-0 text-sm">
                          <span className="block truncate font-medium text-slate-900">{index + 1}. {outlet?.outlet_name || code}</span>
                          <span className="mt-1 flex items-center gap-1 text-xs text-slate-500"><MapPin size={12} /> {outlet?.town || 'Town unavailable'}</span>
                        </span>
                        <button type="button" aria-label={`Remove ${outlet?.outlet_name || code} from ${dayName}`} onClick={() => removeOutlet(dayName, index)} className="rounded p-1 text-slate-500 hover:bg-white hover:text-red-600">
                          <X size={16} />
                        </button>
                      </li>
                    )
                  })}
                </ol>
              )}
            </article>
          ))}
        </section>
        <p className="text-xs text-slate-500">Stops are ordered as added. This planner does not optimize travel routes.</p>
      </div>
    </main>
  )
}
