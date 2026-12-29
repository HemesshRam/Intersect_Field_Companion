import { supabase } from '../lib/supabase'
import { getAssignedBillingHistory } from './billingService'
import { getPendingFollowUps } from './visitService'

function normalizeStatus(status) {
  return String(status || '').trim().toUpperCase()
}

function calculateTrend(records) {
  const sorted = [...records].sort(
    (a, b) =>
      new Date(a.billing_month) - new Date(b.billing_month)
  )

  if (sorted.length < 2) return 'INSUFFICIENT_DATA'

  const previous = Number(sorted[sorted.length - 2].billing_value)
  const latest = Number(sorted[sorted.length - 1].billing_value)

  if (!Number.isFinite(previous) || !Number.isFinite(latest)) {
    return 'INSUFFICIENT_DATA'
  }

  if (previous === 0) {
    return latest > 0 ? 'INCREASED' : 'STABLE'
  }

  const change = ((latest - previous) / previous) * 100

  if (change < -5) return 'DECLINING'
  if (change > 5) return 'INCREASED'

  return 'STABLE'
}

export async function getOutletPriorities(bdmCode) {
  if (!bdmCode) {
    throw new Error('BDM code is required')
  }

  // Fetch all active assignments.
  const { data: assignments, error: assignmentError } = await supabase
    .from('outlet_assignments')
    .select('outlet_code')
    .eq('bdm_code', bdmCode)
    .eq('is_active', true)

  if (assignmentError) throw new Error(assignmentError.message)

  const codes = (assignments || []).map((item) => item.outlet_code)

  if (!codes.length) return []

  // Fetch outlet information in batches.
  const outlets = []

  for (let i = 0; i < codes.length; i += 100) {
    const { data, error } = await supabase
      .from('outlets')
      .select(`
        outlet_code,
        outlet_name,
        town,
        owner_name,
        phone,
        status
      `)
      .in('outlet_code', codes.slice(i, i + 100))

    if (error) throw new Error(error.message)

    outlets.push(...(data || []))
  }

  const [billing, followUps] = await Promise.all([
    getAssignedBillingHistory(bdmCode),
    getPendingFollowUps(bdmCode),
  ])

  const billingByOutlet = new Map()

  for (const record of billing) {
    const current = billingByOutlet.get(record.outlet_code) || []
    current.push(record)
    billingByOutlet.set(record.outlet_code, current)
  }

  const followUpsByOutlet = new Map()

  for (const followUp of followUps) {
    const current = followUpsByOutlet.get(followUp.outlet_code) || []
    current.push(followUp)
    followUpsByOutlet.set(followUp.outlet_code, current)
  }

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  return outlets.map((outlet) => {
    const status = normalizeStatus(outlet.status)
    const records = billingByOutlet.get(outlet.outlet_code) || []
    const outletFollowUps =
      followUpsByOutlet.get(outlet.outlet_code) || []

    const overdueFollowUps = outletFollowUps.filter((item) => {
      if (!item.due_date) return false

      const dueDate = new Date(`${item.due_date}T00:00:00`)
      return dueDate < today
    })

    const trend = calculateTrend(records)

    let score = 0
    const reasons = []

    // Hold and inactive outlets are not routine visit targets.
    if (status === 'HOLD' || status === 'INACTIVE') {
      return {
        ...outlet,
        priority: 'EXCLUDED',
        score: 0,
        trend,
        billingRecords: records.length,
        reasons: [
          `Outlet status is ${status.toLowerCase()}`,
        ],
        recommendedAction: 'Review outlet status before scheduling',
      }
    }

    if (status === 'DORMANT' && records.length > 0) {
      score += 50
      reasons.push('Dormant outlet has historical billing')
    }

    if (status === 'DORMANT' && records.length === 0) {
      score += 25
      reasons.push('Dormant outlet has no billing history')
    }

    if (status === 'ACTIVE' && trend === 'DECLINING') {
      score += 40
      reasons.push('Billing is declining')
    }

    if (overdueFollowUps.length > 0) {
      score += 50
      reasons.push(`${overdueFollowUps.length} overdue follow-up(s)`)
    }

    if (status === 'ACTIVE' && trend === 'STABLE') {
      reasons.push('Billing is stable')
    }

    if (records.length === 0) {
      reasons.push('No billing records available')
    }

    const priority =
      score >= 50 ? 'HIGH' :
      score >= 25 ? 'MEDIUM' :
      'NORMAL'

    let recommendedAction = 'Continue routine outlet engagement'

    if (overdueFollowUps.length > 0) {
      recommendedAction = 'Complete overdue follow-up'
    } else if (status === 'DORMANT' && records.length > 0) {
      recommendedAction = 'Plan outlet reactivation discussion'
    } else if (status === 'DORMANT') {
      recommendedAction = 'Verify outlet status and reactivation potential'
    } else if (trend === 'DECLINING') {
      recommendedAction = 'Discuss declining billing and sales support'
    } else if (records.length === 0) {
      recommendedAction = 'Collect current business and billing information'
    }

    return {
      ...outlet,
      priority,
      score,
      trend,
      billingRecords: records.length,
      overdueFollowUps: overdueFollowUps.length,
      reasons,
      recommendedAction,
    }
  }).sort((a, b) => b.score - a.score)
}
